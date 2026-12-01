-- Apple's refresh token per Apple identity (from the one-time authorization code), kept so account
-- deletion can revoke it as Apple requires. It is useless without our .p8 client-secret key.
ALTER TABLE auth_identities ADD COLUMN provider_refresh_token TEXT;
