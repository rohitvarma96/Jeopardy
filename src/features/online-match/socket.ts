import { API_BASE_URL } from '../../services/api';
import { PING_INTERVAL_MS } from './protocol';

export type SocketStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';
export type LiveSocket<Out> = {
  /** False when not connected right now (the caller may say so and let the player retry). */
  send: (message: Out) => boolean;
  /** Reconnects at once if the connection is down (the app came back to the foreground). */
  wake: () => void;
  close: () => void;
};

/** Reconnect delays: 0.5 s, 1 s, 2 s, 4 s, then every 8 s. */
export const RECONNECT_MAX_MS = 8_000;
/** No word from the server for this long means the connection is dead even if it was never closed. */
export const SILENCE_MS = PING_INTERVAL_MS * 3;

export const liveSocketUrl = (path: string, ticket: string) =>
  `${API_BASE_URL.replace(/^http/i, 'ws')}${path}?ticket=${encodeURIComponent(ticket)}`;

type Options<In> = {
  path: string;
  /** A fresh ticket for each connection attempt (tickets last a minute). */
  ticket: () => Promise<string>;
  onMessage: (message: In) => void;
  onStatus?: (status: SocketStatus) => void;
  /** After each pong: the round trip and the server clock's offset (server time minus local time). */
  onClock?: (clock: { rtt: number; offset: number }) => void;
};

/**
 * A WebSocket to the live service that keeps itself connected: it reconnects with backoff after a
 * drop, pings every few seconds (measuring the round trip and the server's clock), and treats a
 * silent connection as dropped. Messages are JSON both ways.
 */
export function openLiveSocket<In extends { type: string }, Out>(options: Options<In>): LiveSocket<Out> {
  let socket: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  let rtt: number | undefined;
  let heardAt = 0;

  const status = (value: SocketStatus) => options.onStatus?.(value);
  const stopPing = () => {
    if (ping) clearInterval(ping);
    ping = null;
  };
  const drop = (ws: WebSocket) => {
    if (socket !== ws) return;
    socket = null;
    stopPing();
    try { ws.close(); } catch { /* already closed */ }
    schedule();
  };
  const schedule = () => {
    if (closed || retry) return;
    attempt += 1;
    status('reconnecting');
    retry = setTimeout(() => {
      retry = null;
      void connect();
    }, Math.min(RECONNECT_MAX_MS, 500 * 2 ** (attempt - 1)));
  };
  const connect = async () => {
    if (closed || socket) return;
    if (attempt === 0) status('connecting');
    let url: string;
    try {
      url = liveSocketUrl(options.path, await options.ticket());
    } catch {
      schedule();
      return;
    }
    if (closed || socket) return;
    const ws = new WebSocket(url);
    socket = ws;
    ws.onopen = () => {
      if (socket !== ws) return;
      attempt = 0;
      heardAt = Date.now();
      status('open');
      const beat = () => {
        if (socket !== ws) return;
        if (Date.now() - heardAt > SILENCE_MS) { drop(ws); return; }
        ws.send(JSON.stringify({ type: 'ping', t: Date.now(), rtt }));
      };
      beat();
      stopPing();
      ping = setInterval(beat, PING_INTERVAL_MS);
    };
    ws.onmessage = (event) => {
      if (socket !== ws) return;
      heardAt = Date.now();
      let message: In & { t?: unknown; serverNow?: unknown };
      try {
        message = JSON.parse(String(event.data)) as In & { t?: unknown; serverNow?: unknown };
      } catch {
        return;
      }
      if (message.type === 'pong' && typeof message.t === 'number' && typeof message.serverNow === 'number') {
        rtt = Math.max(0, heardAt - message.t);
        options.onClock?.({ rtt, offset: message.serverNow - (message.t + rtt / 2) });
        return;
      }
      options.onMessage(message);
    };
    ws.onclose = () => drop(ws);
    ws.onerror = () => { /* a close follows */ };
  };
  void connect();

  return {
    send: (message) => {
      if (!socket || socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    wake: () => {
      if (closed || socket) return;
      if (retry) clearTimeout(retry);
      retry = null;
      void connect();
    },
    close: () => {
      closed = true;
      if (retry) clearTimeout(retry);
      stopPing();
      const ws = socket;
      socket = null;
      try { ws?.close(1000, 'Left the match.'); } catch { /* already closed */ }
      status('closed');
    },
  };
}
