import type { Context } from 'hono';

import type { AppEnv } from '../env';
import { ApiError, unauthorized } from '../http';
import type { VerifiedIdentity } from './providers';
import { createUser, findIdentityUser, findLiveUser, startSession, type Session, type UserRow } from './sessions';
import { verifyAccessToken } from './tokens';

/**
 * What a provider sign-in did:
 * - `created`: a new account for a new identity (no session was presented).
 * - `signed-in`: the identity's existing account.
 * - `linked`: a new identity attached to the presented account (a guest keeps its progress).
 * - `already-linked`: the identity already belonged to the presented account.
 * - `switched`: the presented account was left for the identity's account (only with mode 'switch').
 */
export type SignInOutcome = 'created' | 'signed-in' | 'linked' | 'already-linked' | 'switched';

const PROVIDER_NAMES = { google: 'Google', apple: 'Apple' } as const;

/** The account behind an optional `Authorization: Bearer` header. A header that fails is an error. */
async function presentedUser(c: Context<AppEnv>): Promise<UserRow | null> {
  const header = c.req.header('Authorization');
  if (!header) return null;
  const match = /^Bearer (.+)$/.exec(header);
  const userId = match ? await verifyAccessToken(c.env, match[1]) : null;
  if (!userId) throw unauthorized('invalid-access-token', 'Sign in to continue.');
  const user = await findLiveUser(c.env.DB, userId);
  if (!user) throw unauthorized('account-unavailable', 'This account is no longer available.');
  return user;
}

export type IdentityExtras = { displayName: string | null; providerRefreshToken: string | null };

/**
 * Signs in with a verified Google/Apple identity, linking it to the presented account when it is
 * new. An identity owned by another account is a conflict unless the client asks to switch.
 */
export async function signInWithIdentity(
  c: Context<AppEnv>, identity: VerifiedIdentity, extras: IdentityExtras, mode: 'signin' | 'switch',
): Promise<{ session: Session; outcome: SignInOutcome; status: 200 | 201 }> {
  const db = c.env.DB;
  const now = Date.now();
  const current = await presentedUser(c);
  const owner = await findIdentityUser(db, identity.provider, identity.subject);

  if (owner) {
    if (current && current.id !== owner.id && mode !== 'switch') {
      throw new ApiError(409, 'identity-in-use',
        `This ${PROVIDER_NAMES[identity.provider]} account already belongs to ${owner.username}.`,
        { existingUsername: owner.username });
    }
    if (extras.providerRefreshToken) {
      await db.prepare('UPDATE auth_identities SET provider_refresh_token = ? WHERE provider = ? AND subject = ?')
        .bind(extras.providerRefreshToken, identity.provider, identity.subject).run();
    }
    const outcome = !current ? 'signed-in' : current.id === owner.id ? 'already-linked' : 'switched';
    return { session: await startSession(c.env, owner, now), outcome, status: 200 };
  }

  if (current) {
    try {
      await db.batch([
        db.prepare(`INSERT INTO auth_identities (provider, subject, user_id, email, display_name, provider_refresh_token, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(identity.provider, identity.subject, current.id, identity.email, extras.displayName, extras.providerRefreshToken, now),
        db.prepare('UPDATE users SET is_guest = 0, updated_at = ? WHERE id = ?').bind(now, current.id),
      ]);
    } catch (error) {
      // Linked elsewhere a moment ago: report it like any other conflict.
      if (String(error).includes('auth_identities')) {
        throw new ApiError(409, 'identity-in-use', `This ${PROVIDER_NAMES[identity.provider]} account is already linked.`);
      }
      throw error;
    }
    const linked = await findLiveUser(db, current.id);
    if (!linked) throw unauthorized('account-unavailable', 'This account is no longer available.');
    return { session: await startSession(c.env, linked, now), outcome: 'linked', status: 200 };
  }

  const created = await createUser(db, {
    provider: identity.provider, subject: identity.subject, email: identity.email, displayName: extras.displayName,
  }, false, now);
  if (extras.providerRefreshToken) {
    await db.prepare('UPDATE auth_identities SET provider_refresh_token = ? WHERE provider = ? AND subject = ?')
      .bind(extras.providerRefreshToken, identity.provider, identity.subject).run();
  }
  return { session: await startSession(c.env, created, now), outcome: 'created', status: 201 };
}
