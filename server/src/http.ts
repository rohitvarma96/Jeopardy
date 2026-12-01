import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** A failure the API reports as `{ error: { code, message } }` with an HTTP status. */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode, readonly code: string, message: string,
    /** Extra fields for the client, returned alongside code and message. */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const badRequest = (code: string, message: string) => new ApiError(400, code, message);
export const unauthorized = (code: string, message: string) => new ApiError(401, code, message);

/** Parses a JSON object body, or fails with 400. */
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw badRequest('invalid-json', 'The request body must be JSON.');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw badRequest('invalid-json', 'The request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}
