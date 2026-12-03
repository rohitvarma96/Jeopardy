import type { Env } from '../env';

/**
 * Short-lived, signed tickets for opening a WebSocket. Browsers and phones cannot send an
 * Authorization header with a WebSocket, and an access token in a URL would end up in logs, so the
 * app first asks for a ticket (an authenticated POST) and connects with that. A ticket names one
 * user and one room ('match:<id>' or 'hub') and expires after a minute.
 */
export const TICKET_TTL_MS = 60_000;

const encoder = new TextEncoder();
const base64url = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

async function key(env: Pick<Env, 'JWT_SECRET'>) {
  return crypto.subtle.importKey('raw', encoder.encode(`ws-ticket-v1|${env.JWT_SECRET}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function issueTicket(env: Pick<Env, 'JWT_SECRET'>, userId: string, room: string, now = Date.now()) {
  const payload = base64url(encoder.encode(JSON.stringify({ u: userId, r: room, e: now + TICKET_TTL_MS })));
  const mac = await crypto.subtle.sign('HMAC', await key(env), encoder.encode(payload));
  return { ticket: `${payload}.${base64url(mac)}`, expiresAt: now + TICKET_TTL_MS };
}

/** The user a ticket was issued to, if it is genuine, unexpired and for this room. */
export async function verifyTicket(env: Pick<Env, 'JWT_SECRET'>, ticket: string, room: string, now = Date.now()): Promise<string | null> {
  const [payload, mac] = ticket.split('.');
  if (!payload || !mac) return null;
  try {
    if (!await crypto.subtle.verify('HMAC', await key(env), fromBase64url(mac), encoder.encode(payload))) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromBase64url(payload))) as { u?: unknown; r?: unknown; e?: unknown };
    return typeof claims.u === 'string' && claims.r === room && typeof claims.e === 'number' && claims.e > now ? claims.u : null;
  } catch {
    return null;
  }
}
