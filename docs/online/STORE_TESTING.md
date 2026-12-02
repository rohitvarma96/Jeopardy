# Store test builds: TestFlight and Google Play internal testing

How to get Brain Brawlers onto testers' phones through TestFlight (iPhone) and a Google Play internal test
link (Android). Written 2026-12-02, after online Phase 6.

## What these builds are

- They are the real app (not Expo Go), built by EAS (Expo's build service, project `@ideaverse123/brain-brawl`)
  with the `production` profile in `eas.json`.
- They talk to the **staging** server (`brain-brawlers-api-staging…workers.dev`). There is no production
  server yet (online plan Phase 12). Testers' progress lives on staging and may be reset before launch.
- **Tester tools are on** (`EXPO_PUBLIC_TEST_TOOLS=1`): Settings → Account → **Add a test match win** grants a
  real match, rewards and a chest from staging. Practice earns nothing, and online matches arrive in Phase 7,
  so this is how testers try XP, chests and Career. Turn it off in `eas.json` for the real launch.
- Google and Apple sign-in buttons appear but are untested on these builds (see "Sign-in" at the end).
- Build numbers count up automatically (EAS keeps them; `appVersionSource: remote`). The app version is 1.0.0.

Already done: final app ID `com.ideaverse.brainbrawlers` (iOS and Android), Apple team `JWKY66N96W`, the
encryption answer for Apple (`ITSAppUsesNonExemptEncryption: false`, standard HTTPS only), Android upload key
(kept by EAS), the privacy policy page, and the upload settings in `eas.json`.

**Privacy policy URL:** https://brain-brawlers-api-staging.brain-brawlers-server.workers.dev/privacy
(the contact email shown on it is a server setting; see the end of this page).

---

## iPhone: TestFlight

### 1. Build (about 5 minutes of your time, then 20-40 minutes of waiting)
1. Open a terminal on your PC (PowerShell, or the terminal in VS Code).
2. Run `cd d:\Jeopardy`
3. Run `npx eas-cli build --platform ios --profile production`
4. Answer the prompts:
   - "Do you want to log in to your Apple account?" → **Yes**.
   - Apple ID → the email of your Apple Developer account. Password → its password.
   - A 6-digit code arrives on your iPhone or Mac → type it.
   - If asked to choose a team → pick the one with ID **JWKY66N96W**.
   - "Generate a new Apple Distribution Certificate?" → **Yes** (or reuse the existing one if offered).
   - "Generate a new Apple Provisioning Profile?" → **Yes**.
5. The build starts on Expo's servers. The terminal shows a link (`https://expo.dev/accounts/ideaverse123/...`).
   You can close the terminal; the build carries on. Wait for it to say **Finished** on that page.

### 2. Upload to App Store Connect
1. In the same terminal: `npx eas-cli submit --platform ios --latest`
2. Log in to Apple again if asked (same Apple ID and 6-digit code).
3. If the app does not exist in App Store Connect yet, EAS offers to create it → **Yes**. It asks for the app
   name: **Brain Brawlers**. App Store names are unique; if it is taken, use e.g. **Brain Brawlers: Trivia Battle**.
4. EAS uploads the build. Apple then processes it (10-30 minutes). You get an email "build has completed
   processing".

### 3. Internal testers (people on your App Store Connect team, no review, same day)
1. Go to https://appstoreconnect.apple.com → **Apps** → **Brain Brawlers** → **TestFlight** tab.
2. Under **Internal Testing**, click **+** → name the group (e.g. "Team") → Create.
3. Add testers: they must be users of your App Store Connect account. To add someone first: App Store Connect
   home → **Users and Access** → **+** → their name and Apple ID email → role **Developer** (or Marketing) →
   Invite. They accept the email invite.
4. In the group, click **+** next to Testers → tick them → Add. Then add the build to the group.
5. Each tester installs the **TestFlight** app from the App Store, opens the invite email on their iPhone, and
   taps **Install**.

### 4. Public link (anyone with the link, up to 10,000 testers, one Apple review)
1. TestFlight tab → **External Testing** → **+** → name the group (e.g. "Beta") → Create.
2. Fill in **Test Information** (left menu) once. Suggested answers:
   - **Beta App Description:** "Brain Brawlers is a trivia battle game: answer questions to make your Brawler
     strike. This beta has Practice duels against the computer, and a tester button (Settings → Account → Add a
     test match win) to try rewards and chests before online matches arrive."
   - **Feedback Email:** an email you read.
   - **Privacy Policy URL:** the URL above.
   - **Sign-In Information:** "Sign-in required" → **No** (the app makes a guest account by itself).
   - **What to Test:** "Play a Practice duel. Try Settings → Account → Add a test match win, then open the chest
     in the Vault. Report anything that looks broken."
3. Add the build to the group → **Submit for Review**. Apple's beta review usually takes about a day.
4. When approved, open the group → **Public Link** → **Enable** → copy the link and share it. Testers install
   the TestFlight app, then open your link on their iPhone.

Later builds: run steps 1 and 2 again (no more Apple prompts once credentials exist), then add the new build to
the groups. Internal testers get it at once; external testers usually without another full review.

---

## Android: Google Play internal test link

### 1. Google Play developer account (once)
1. Go to https://play.google.com/console/signup and sign in with the Google account that should own the app.
2. Choose **Yourself** (personal) or **An organization** (needs a D-U-N-S number).
3. Pay the one-time **$25** fee.
4. Complete identity verification (a photo ID, and a phone number). This can take from hours to a few days.
5. Note: new personal accounts must run a **closed test with at least 12 testers for 14 days** before
   publishing to everyone. This does not block internal testing.

### 2. Create the app (once)
1. Play Console → **Create app**.
2. App name **Brain Brawlers** · Default language **English (United States)** · **Game** · **Free**.
3. Tick the declarations → **Create app**.

### 3. Upload the first build by hand (Google requires this once)
1. Download the Android file (an `.aab`): open the build page from EAS (link below or in
   https://expo.dev/accounts/ideaverse123/projects/brain-brawl/builds) → **Download**.
2. Play Console → your app → left menu **Test and release** → **Testing** → **Internal testing**.
3. **Testers** tab → **Create email list** → name it (e.g. "Brain Brawlers testers") → add testers' Gmail
   addresses (the Google accounts on their Android phones) → **Save changes** → tick the list → **Save**.
4. **Releases** tab → **Create new release**.
5. App signing: accept **Use Google-generated key** (Play App Signing) → Continue.
6. **Upload** → choose the `.aab` file. Release name fills in by itself. Release notes: e.g. "First test build."
7. **Next** → Play lists any errors (usually the forms in step 4 below). Fix them, then **Save** →
   **Start rollout to Internal testing**.
8. Back on the Testers tab, copy the **Join on the web** link and send it to testers.
9. Each tester opens the link on their Android phone (signed in with a listed Gmail) → **Become a tester** →
   **Download it on Google Play** → Install. The first release can take up to an hour to appear.

### 4. App content forms (Dashboard → "Set up your app")
Suggested answers, based on what the app and server actually do (check them before you submit):

| Form | Answer |
|---|---|
| Privacy policy | The URL above |
| App access | **All functionality is available without special access** (a guest account is created automatically) |
| Ads | **No**, the app has no ads |
| Content rating | Fill the IARC questionnaire: category **Game**. Violence: **fantasy/cartoon** combat between characters (no blood, nothing realistic). No sexual content, language, drugs or gambling with money. Randomised rewards (chests) **cannot be bought**. No user-to-user chat or sharing of location. Expect a low age rating (around PEGI 7 / Everyone 10+). Redo it when online play (Phase 7) adds matches against other people. |
| Target audience | **13 and over** (13-15, 16-17, 18+). Not designed for children; this matches the privacy policy. |
| News app | No |
| Data safety | See below |
| Government / financial / health apps | No |

**Data safety** form:
- Does the app collect or share user data? **Yes, collects.** Shared with third parties? **No** (Cloudflare,
  Apple and Google act as service providers, which do not count as sharing).
- Is all data encrypted in transit? **Yes**. Can users request deletion? **Yes** (in-app: Settings → Account →
  Delete account).
- Data types collected:

| Type | Collected? | Required or optional | Purpose |
|---|---|---|---|
| Personal info → Email address | Yes | Optional (only with Google or Apple sign-in) | Account management |
| Personal info → Name | Yes | Optional (only if Google or Apple shares it) | Account management |
| Personal info → User IDs | Yes | Required (account ID, player name) | App functionality, Account management |
| Device or other IDs | Yes | Required (the app's own random install ID, stored as a fingerprint) | Account management |
| App activity → Other actions | Yes | Required (game progress, match results) | App functionality |
| Everything else (location, contacts, photos, financial, health, messages, audio, files, calendar, web history, crash logs, ads ID) | No | | |

### 5. Later builds without the browser
1. Run `npx eas-cli build --platform android --profile production`.
2. To upload automatically, create a Google service account once:
   - Google Cloud Console (the project behind your OAuth clients) → **IAM & Admin** → **Service accounts** →
     **Create** → name "eas-submit" → Done.
   - Open it → **Keys** → **Add key** → **JSON** → it downloads a file.
   - Save that file as `d:\Jeopardy\credentials\play-service-account.json` (git ignores this folder).
   - Play Console → **Users and permissions** → **Invite new users** → the service account's email →
     **Account permissions**: Release apps to testing tracks → Invite.
3. Then `npx eas-cli submit --platform android --latest` uploads to internal testing by itself.

---

## Sign-in on store builds (when you test sign-in)

- **Google on Android:** Play re-signs the app with its own key. Copy the **SHA-1** from Play Console → your app
  → **Test and release** → **App integrity** → **App signing** → "App signing key certificate", and add it as an
  Android OAuth client fingerprint in Google Cloud Console (APIs & Services → Credentials), for package
  `com.ideaverse.brainbrawlers`. Without it, Google sign-in fails on Play installs.
- **Apple on iPhone:** works on TestFlight builds with the existing setup (Phase 5).

## The privacy policy's contact email and developer name

The page shows a contact email and a developer name only once they are set on the server:

```
cd d:\Jeopardy\server
npx wrangler secret put PRIVACY_CONTACT --env staging      # then type the email
npx wrangler secret put PRIVACY_DEVELOPER --env staging    # then type the name (e.g. your studio)
```

(Or tell Claude the email and name and it sets them.) Both stores expect a way to contact you.
