import type { Env } from './env';

/** When this policy last changed. Update it with any change to what the app collects. */
export const PRIVACY_UPDATED = '2 December 2026';

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * The public privacy policy (GET /privacy), linked from the App Store and Google Play. It describes
 * what the app and this server actually keep (see migrations/ and src/). The developer name and the
 * contact email are settings (PRIVACY_DEVELOPER, PRIVACY_CONTACT), so nothing personal is hard-coded.
 */
export function privacyPolicy(env: Env) {
  const developer = escape(env.PRIVACY_DEVELOPER || 'the Brain Brawlers team');
  const contact = env.PRIVACY_CONTACT ? escape(env.PRIVACY_CONTACT) : null;
  const reach = contact ? `<a href="mailto:${contact}">${contact}</a>` : 'the contact email on the app’s store page';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Brain Brawlers privacy policy</title>
<style>
  body { margin: 0; background: #15151f; color: #f1f0e8; font: 16px/1.6 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 28px; margin: 0 0 4px; } h2 { font-size: 19px; margin: 28px 0 6px; color: #e9ff3c; }
  p, li { color: #d9d8d0; } a { color: #e9ff3c; } .muted { color: #aaaab7; font-size: 14px; }
</style></head>
<body><main>
<h1>Brain Brawlers privacy policy</h1>
<p class="muted">Last updated ${PRIVACY_UPDATED}</p>
<p>Brain Brawlers is a trivia battle game made by ${developer}. This page explains what the game keeps
about you, why, and how to delete it. Questions: ${reach}.</p>

<h2>What we keep</h2>
<ul>
  <li><strong>Your account.</strong> A random account ID, your player name (one is made up for you until you
    choose one) and your avatar. Playing as a guest, the app keeps a random secret on your device; our server
    keeps only a one-way fingerprint of it, which cannot be turned back into the secret.</li>
  <li><strong>Sign in with Apple or Google</strong> (optional). The account identifier Apple or Google gives us,
    and the email address and name they share with us (Apple can share a private relay address instead).
    For Apple we also keep a token used only to revoke the game’s access when you delete your account.</li>
  <li><strong>Your progress.</strong> Level, XP, coins, shards, the Brawlers and powers you have collected and
    equipped, your finished matches and their results, and your reward chests.</li>
  <li><strong>Sessions.</strong> Sign-in tokens are stored in your device’s secure storage. Our server keeps only
    fingerprints of them, so a stolen copy of our database cannot sign anyone in.</li>
  <li><strong>On your device only.</strong> Your sound and motion settings, and a copy of your progress so the
    game opens quickly and works offline.</li>
  <li><strong>Technical logs.</strong> Our hosting provider, Cloudflare, processes connection details such as your
    IP address and the app’s requests to run and protect the service. These logs are kept only briefly.</li>
</ul>
<p>We do not collect your location, contacts, photos or payment details. There are no ads, no ad tracking and no
in-app purchases, and we never sell your data.</p>

<h2>Why</h2>
<p>To run your account, save your progress, show your match history, keep matches fair and keep the service
secure. Nothing else.</p>

<h2>Who else handles it</h2>
<p>Cloudflare hosts the game’s server and database for us. Apple and Google check your sign-in when you use them.
No one else receives your data.</p>

<h2>Deleting your data</h2>
<p>In the game, open Settings, then Account, then <strong>Delete account</strong>. This permanently removes your
account, your Apple and Google sign-in links and your progress, and revokes the game’s Apple access. Matches you
played stay in other players’ histories, shown as “Deleted player”. You can also ask us at ${reach}.</p>

<h2>Children</h2>
<p>Brain Brawlers is not directed at children under 13, and we do not knowingly collect their data. If you believe
a child has given us data, contact us and we will delete it.</p>

<h2>Changes</h2>
<p>If what we keep changes, we will update this page and its date.</p>
</main></body></html>`;
}

/**
 * The public account-deletion page (GET /delete-account) Google Play asks for: how to delete the
 * account in the game, and how to ask for deletion without the game (by email, naming the player).
 */
export function accountDeletionPage(env: Env) {
  const developer = escape(env.PRIVACY_DEVELOPER || 'the Brain Brawlers team');
  const contact = env.PRIVACY_CONTACT ? escape(env.PRIVACY_CONTACT) : null;
  const reach = contact ? `<a href="mailto:${contact}?subject=Delete%20my%20Brain%20Brawlers%20account">${contact}</a>` : 'the contact email on the app’s store page';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Delete your Brain Brawlers account</title>
<style>
  body { margin: 0; background: #15151f; color: #f1f0e8; font: 16px/1.6 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 28px; margin: 0 0 4px; } h2 { font-size: 19px; margin: 28px 0 6px; color: #e9ff3c; }
  p, li { color: #d9d8d0; } a { color: #e9ff3c; }
</style></head>
<body><main>
<h1>Delete your Brain Brawlers account</h1>
<p>Brain Brawlers is made by ${developer}. You can delete your account and its data at any time.</p>

<h2>In the game (immediate)</h2>
<ol>
  <li>Open Brain Brawlers and tap the gear at the top right of the Arena (Settings).</li>
  <li>Open the <strong>Account</strong> tab.</li>
  <li>Tap <strong>Delete account</strong>, then <strong>Delete permanently</strong>.</li>
</ol>

<h2>Without the game</h2>
<p>Email ${reach} with the subject “Delete my Brain Brawlers account” and your player name (shown in Settings,
Account). If you signed in with Google or Apple, write from that email address so we can confirm the account
is yours. We delete it within 30 days and reply when it is done.</p>

<h2>What is deleted, and what is kept</h2>
<ul>
  <li><strong>Deleted:</strong> your account, player name and avatar, Google and Apple sign-in links, sessions,
    progress (level, XP, coins, shards, collection, equipped Brawler and powers), chests, rewards, blocks and
    open challenges.</li>
  <li><strong>Kept, without your name:</strong> matches you played stay in other players’ match histories, shown as
    “Deleted player”, with the score of that match only.</li>
</ul>
<p>More detail: <a href="/privacy">privacy policy</a>.</p>
</main></body></html>`;
}
