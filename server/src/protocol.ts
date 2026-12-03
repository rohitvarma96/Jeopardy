/**
 * Bumped when the client/server protocol changes incompatibly (Phase 12 force-update screen).
 * Kept out of src/index.ts: the Worker's entry module may export only handlers and Durable Object
 * classes, and workerd refuses to start when it also exports a plain value.
 */
export const PROTOCOL_VERSION = 1;
