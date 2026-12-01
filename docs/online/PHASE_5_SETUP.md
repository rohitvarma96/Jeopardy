# Phase 5 setup: Google and Apple sign-in

The code for Google and Apple sign-in, account linking and in-app account deletion is finished and
tested against mocked Google and Apple keys. It can't run for real until the accounts and IDs below exist.
Until then, staging reports `signIn: { google: false, apple: false }` in `GET /v1/config`, the app
offers neither button, and guests work as before.

The app offers a provider only when all three hold: the server can verify it (its IDs are set
below), the build is a development or production build (never Expo Go, where Google's native
module is missing and Apple signs for Expo Go's own app ID), and the device supports it (Apple is
iOS only). The Welcome screen appears on a first launch only when at least one provider is offered;
otherwise the app starts a guest at once, as in Phase 4.

## Status (2026-12-01)

| Item | Value | Where |
|---|---|---|
| Expo project | `@ideaverse123/brain-brawl` | app.json `owner`, `extra.eas.projectId` |
| App ID | `com.ideaverse.brainbrawlers` | app.config.js default, eas.json |
| Apple team / key | `JWKY66N96W` / `HPBMYHB5ZJ` | staging Worker secrets (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`) |
| Apple private key (.p8) | uploaded by you (6B) | staging secret `APPLE_PRIVATE_KEY` |
| Google clients | Web `…ja6jt6uu…`, iOS `…d0pcnbvr…`, Android `…lb3c81hh…` | eas.json, `.env.local` (git-ignored), server/wrangler.jsonc `GOOGLE_CLIENT_IDS` |
| Staging | `signIn: { google: true, apple: true }` | deployed |

## 1. Decide the final app ID

Chosen on 2026-12-01: **`com.ideaverse.brainbrawlers`** for both iOS and Android (Apple team
JWKY66N96W). It is the default in `app.config.js` and is set as `APP_BUNDLE_ID` in every `eas.json`
profile. `com.brainbrawl.app` was local QA only. It can still change freely until the first store release.

## 2. Apple (iPhone)

1. Join the Apple Developer Program.
2. In Certificates, IDs & Profiles, create an App ID with the final bundle ID and enable **Sign in with Apple**.
3. Create a **Key** with Sign in with Apple enabled. Note its Key ID and download the `.p8` file once.
4. Note your Team ID.

## 3. Google

In Google Cloud Console (APIs & Services, Credentials), create three OAuth client IDs:

| Type | Needs |
|---|---|
| Web application | Nothing else. Its ID is the "web client ID" the app asks Google for. |
| iOS | The final bundle ID |
| Android | The final package and the **SHA-1** of the signing key. For EAS builds, get it with `eas credentials` (Android, then the build profile). |

## 4. Where each value goes

| Value | Where |
|---|---|
| Final bundle ID | `APP_BUNDLE_ID` in the EAS build profile `env` (eas.json) |
| iOS client ID, reversed (`com.googleusercontent.apps.<id>`) | `GOOGLE_IOS_URL_SCHEME` in the EAS build profile `env` |
| Web client ID | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in the EAS build profile `env` |
| iOS client ID | `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` in the EAS build profile `env` |
| All three Google client IDs | `GOOGLE_CLIENT_IDS` (comma-separated) in `server/wrangler.jsonc`, staging `vars` |
| Final bundle ID | `APPLE_AUDIENCES` in `server/wrangler.jsonc`, staging `vars` |
| Team ID, Key ID, `.p8` contents, bundle ID | Worker secrets, from `server/`: `wrangler secret put APPLE_TEAM_ID --env staging`, then the same for `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (paste the whole `.p8`) and `APPLE_CLIENT_ID` |

Then run `npm run deploy:staging` (from `server/`).

The Apple key is what lets the server exchange Apple's one-time code for a refresh token and revoke
that token when an account is deleted. Apple requires the revocation. Sign-in works without the key,
but deletion then reports `appleTokenRevoked: false`.

## 5. Build and check (the Phase 5 gate)

Native Google sign-in can't run in Expo Go, so this needs EAS development builds:

```
npm install -g eas-cli
eas login
eas build --profile development --platform android   # and --platform ios
npm run start:dev-client
```

Gate checks:
1. **Android, Google:** play as a guest and finish a Practice match. Then go to Settings, Account, Link Google account. Uninstall, reinstall, and continue with Google on Welcome. Expect the same username.
2. **iPhone, Google:** the same check.
3. **iPhone, Apple:** the same check, using Continue with Apple.

On the Phase 5 branch, progression still lives on the device (it moves to the server in Phase 6). So
"same progress" here means the same account: the same username in Settings, Account.

## Not built yet: Apple sign-in on Android

The plan lists Apple sign-in on Android via a web flow (`expo-auth-session` to a Worker callback) as
"later in this phase". It needs an Apple Services ID with a return URL, which in turn needs the Apple
setup above. Android currently offers Google only.

## Design handoff

The Welcome screen (`app/welcome.tsx`) and Settings, Account are functional VOLT screens. Their final
visuals are a good handoff to Aayush. The Apple button must stay Apple's native button, per Apple's guidelines.
