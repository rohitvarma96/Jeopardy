import { jest } from '@jest/globals';

/**
 * A stand-in for the WebSocket the app opens to the live service. Tests open it, push server
 * messages into it, read what the app sent, and drop it to simulate a lost connection.
 */
export class FakeSocket {
  static instances: FakeSocket[] = [];
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState = FakeSocket.CONNECTING;
  sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close() {
    if (this.readyState === FakeSocket.CLOSED) return;
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.();
  }

  /** The server accepts the connection. */
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  /** The server sends a message. */
  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  /** Messages the app sent, without pings. */
  actions() {
    return this.sent.filter((message) => message.type !== 'ping');
  }

  static latest() {
    return FakeSocket.instances[FakeSocket.instances.length - 1];
  }

  static install() {
    FakeSocket.instances = [];
    const original = globalThis.WebSocket;
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
    return () => { globalThis.WebSocket = original; };
  }
}

/** Lets pending promises (ticket requests, socket setup) run. */
export const settle = () => new Promise<void>((resolve) => jest.requireActual<{ setImmediate: (callback: () => void) => void }>('timers').setImmediate(resolve));

/** Waits (a few turns of the event loop) until the app has opened socket number `count`. */
export async function socketOpened(count = FakeSocket.instances.length + 1) {
  for (let turn = 0; turn < 50 && FakeSocket.instances.length < count; turn++) await settle();
  if (FakeSocket.instances.length < count) throw new Error('The app did not open a socket.');
  return FakeSocket.latest();
}
