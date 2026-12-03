import { DurableObject } from 'cloudflare:workers';

import type { Env } from '../env';
import type { ChallengeInvite, HubMessage } from '../match/shared';

const send = (socket: WebSocket, message: HubMessage) => {
  try { socket.send(JSON.stringify(message)); } catch { /* closing */ }
};

/**
 * One per player (online plan, Phase 8). While the app is open it keeps a hibernatable WebSocket
 * here: that is the player's online status, and the way a friend's challenge reaches them at once.
 * On connecting, the app gets every challenge still waiting for it. It also keeps a small in-memory
 * rate limit for the player's searches.
 */
export class PlayerHub extends DurableObject<Env> {
  private hits: number[] = [];

  private sockets() {
    return this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN);
  }

  async fetch(request: Request) {
    const userId = request.headers.get('X-User-Id');
    if (request.headers.get('Upgrade') !== 'websocket' || !userId) return new Response('Expected a WebSocket.', { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, ['hub']);
    for (const invite of await this.pending(userId)) send(server, { type: 'invite', invite });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer) {
    try {
      const message = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)) as { type?: string; t?: number };
      if (message.type === 'ping' && typeof message.t === 'number') send(socket, { type: 'pong', t: message.t, serverNow: Date.now() });
    } catch { /* ignore */ }
  }

  async webSocketClose() { /* online status is simply the open sockets */ }

  /** Whether the player has the app open right now. */
  async isOnline() {
    return this.sockets().length > 0;
  }

  /** Delivers a challenge to every open app of this player. False when they have none open. */
  async deliver(invite: ChallengeInvite) {
    const sockets = this.sockets();
    for (const socket of sockets) send(socket, { type: 'invite', invite });
    return sockets.length > 0;
  }

  /** The challenge was answered, withdrawn or ran out: the banner goes away. */
  async revoke(challengeId: string) {
    for (const socket of this.sockets()) send(socket, { type: 'invite.closed', id: challengeId });
  }

  /** A sliding-window limit (in memory, so it resets when the hub sleeps): true while under it. */
  async allow(limit: number, windowMs: number, now = Date.now()) {
    this.hits = this.hits.filter((at) => at > now - windowMs);
    if (this.hits.length >= limit) return false;
    this.hits.push(now);
    return true;
  }

  private async pending(userId: string): Promise<ChallengeInvite[]> {
    const rows = await this.env.DB.prepare(`SELECT c.id, c.match_id, c.expires_at, u.id AS from_id, u.username, u.avatar_id, p.level
      FROM challenges c JOIN users u ON u.id = c.from_user JOIN profiles p ON p.user_id = u.id
      WHERE c.to_user = ? AND c.status = 'pending' AND c.expires_at > ? AND u.deleted_at IS NULL
      ORDER BY c.created_at`).bind(userId, Date.now())
      .all<{ id: string; match_id: string; expires_at: number; from_id: string; username: string; avatar_id: string; level: number }>();
    return rows.results.map((row) => ({
      id: row.id, matchId: row.match_id, expiresAt: row.expires_at,
      from: { userId: row.from_id, name: row.username, avatarId: row.avatar_id as ChallengeInvite['from']['avatarId'], level: row.level },
    }));
  }
}
