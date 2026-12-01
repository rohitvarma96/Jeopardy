/** Worker bindings. Secrets (JWT_SECRET) come from `wrangler secret` or server/.dev.vars locally. */
export type Env = {
  DB: D1Database;
  /** HS256 signing key for access tokens; at least 32 random bytes. */
  JWT_SECRET: string;
  ENVIRONMENT: string;
  /** Older app builds are asked to update (GET /v1/config). */
  MIN_APP_VERSION: string;
};

export type Variables = {
  /** Set by `requireAuth` for signed-in requests. */
  userId: string;
};

export type AppEnv = { Bindings: Env; Variables: Variables };
