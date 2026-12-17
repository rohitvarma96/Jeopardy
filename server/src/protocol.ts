/**
 * The live-match protocol version (src/features/online-match/protocol.ts), reported by GET /v1/config.
 * An app built for an older protocol shows its "please update" screen. Bump MATCH_PROTOCOL_VERSION
 * when the client/server protocol changes incompatibly. Kept out of src/index.ts: the Worker's entry
 * module may export only handlers and Durable Object classes, and workerd refuses to start when it
 * also exports a plain value.
 */
export { MATCH_PROTOCOL_VERSION as PROTOCOL_VERSION } from './match/shared';
