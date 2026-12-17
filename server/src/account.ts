import type { Env } from './env';
import { appleCredentials, revokeAppleToken } from './auth/apple';

/**
 * Deletes an account (Apple requires in-app deletion). The user row is soft-deleted and anonymised
 * (its username is freed), sign-in identities are removed so Google/Apple can start afresh, every
 * session is revoked, match history keeps the matches but not the person, and progression is
 * dropped. Apple's refresh token is revoked first, as Apple requires.
 */
export async function deleteAccount(env: Env, userId: string, now = Date.now()) {
  const db = env.DB;
  const apple = await db.prepare(
    "SELECT provider_refresh_token AS token FROM auth_identities WHERE user_id = ? AND provider = 'apple'",
  ).bind(userId).all<{ token: string | null }>();
  const credentials = appleCredentials(env);
  let appleTokenRevoked: boolean | null = null;
  for (const row of apple.results) {
    if (!row.token || !credentials) {
      appleTokenRevoked = false;
      console.warn('Apple identity deleted without a revocable token', { userId, configured: Boolean(credentials) });
      continue;
    }
    appleTokenRevoked = await revokeAppleToken(credentials, row.token).catch(() => false);
    if (!appleTokenRevoked) console.warn('Apple token revocation failed', { userId });
  }
  await db.batch([
    db.prepare(`UPDATE users SET deleted_at = ?, updated_at = ?, username = 'deleted-' || id, avatar_id = 'initials',
      active_match_id = NULL WHERE id = ?`).bind(now, now, userId),
    db.prepare('DELETE FROM auth_identities WHERE user_id = ?').bind(userId),
    db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, userId),
    db.prepare("UPDATE match_players SET user_id = NULL, display_name = 'Deleted player' WHERE user_id = ?").bind(userId),
    db.prepare('DELETE FROM profiles WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM inventory WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM capsules WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM reward_ledger WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM ratings WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM rating_history WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM blocks WHERE user_id = ? OR blocked_user_id = ?').bind(userId, userId),
    db.prepare('DELETE FROM question_seen WHERE user_id = ?').bind(userId),
    db.prepare('UPDATE question_reports SET user_id = NULL WHERE user_id = ?').bind(userId),
    db.prepare("UPDATE challenges SET status = 'cancelled', responded_at = ? WHERE (from_user = ? OR to_user = ?) AND status = 'pending'").bind(now, userId, userId),
  ]);
  return { appleTokenRevoked };
}
