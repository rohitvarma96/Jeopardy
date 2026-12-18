# Notes for Aayush

Last updated 18 December 2026. Everything below is in `main`.

## Get the latest

```
git checkout main
git pull
npm install
```

No packages have been added since your redesign was merged on 3 December, so `npm install` should be quick.

## Run the app

```
npm start
```

`npm start` and `npm run start` are the same command. It starts Expo for **Expo Go**:

- **On a phone:**
  - Install Expo Go for SDK 58.
  - Join the same Wi-Fi as the computer.
  - Scan the QR code. On iPhone, use the Camera app; on Android, scan it from inside Expo Go.
  - If the phone can't reach the computer, try `npx expo start --go --lan`.
- **On an Android emulator:** press `a` in the terminal, or run `npm run android`.
- **To reload** after a code change, press `r` in the terminal.

Online play works straight away:

- The `.env` file in the repo points the app at the staging server, so you don't need to run anything in `server/`.
- On first launch the app makes a guest account for you. Settings > Account shows it.
- Google and Apple sign-in don't work in Expo Go. That's expected.

The Motion Workbench still runs on its own: `npm run motion:workbench`, then open http://127.0.0.1:8237.

## What's new since your redesign

### Arena and online play

- **Three ways to play** from the Arena:
  - **Open challenge**, the red main button.
  - **Play friend.**
  - **Play offline.**

  They replace the old "AI duel / Or a friend" chip, the single Duel button and the Game modes panel.
- **Open challenge** pairs you with a player at most 5 levels from yours.
  - If nobody is free, a bot rival arrives after 15–25 seconds, so you can try the whole online flow on your own.
  - The search screen reuses your acquisition layout, which is now the shared `RivalAcquisition` component.
- **Skill rating:** Open challenge matches now update a hidden skill rating. Nothing in the app shows it yet. It's groundwork for Ranked.

### Questions

- **10 categories.**
  - Literature and Art & Architecture are new.
  - Space and Technology have only 8 sample questions each until their full sets are written.
  - The other 8 categories have 1,500 questions each.
- **Every match goes from easy to hard:** question 1 is the easiest and question 15 the hardest. Each of the match's 5 categories gets 3 questions.
- **Fewer repeats:**
  - Online, the server skips questions you've already seen.
  - Offline practice has its own 640 questions and remembers which ones you've had, so they come up less often.
- **No giveaways:** two questions where one gives away the other's answer are never in the same match.

### Report a question

- After any match, the result screen has a **Report a question** button. It doesn't appear when you open an old match from Career.
- The button lists that match's questions. You pick a question, choose a reason, and can add a note.
- The reasons are: wrong answer, two right answers, out of date, unclear, or other.

### Animations level 1 (from `astra-branch`)

- **Battles:**
  - Each Brawler has its own footwork.
  - Punches and kicks use planted feet and joints that move separately.
  - Hits show elemental impacts.
  - Knockouts happen in stages.
- **Arena portraits:**
  - They look at the player on arrival, while idle and when tapped.
  - Neck movement and blinking are smoother.

### Behind the scenes (nothing to design)

- Limits on how many requests one player, or one network, can make per minute.
- Answers that come in impossibly fast are flagged for review.
- An "Update required" screen for old versions of the app. See the next section.

## Screens waiting for your design

These all work, but they're plain placeholders. How they look is your call.

| What | Where in the code | How to see it |
|---|---|---|
| Report a question: the button and the sheet it opens | `app/battle/result.tsx`, `src/components/battle/QuestionReport.tsx` | Finish any match |
| Update required | `src/components/UpdateRequired.tsx` | See below |
| Draft screen with 10 categories (a third row with two tiles) | Offline: `app/battle/category-draft.tsx`. Online: `src/components/online/OnlineDraft.tsx` | Start any match |
| Icons and crests for Literature and Art & Architecture | Drawn by `scripts/build-world-icons.cjs` and `scripts/build-relay-units.cjs` | The draft screen |

**To see the Update required screen:** it normally appears only when the server asks for a newer app, so fake it on your machine.

1. Open `src/features/online-match/protocol.ts`.
2. Change `MATCH_PROTOCOL_VERSION = 1` to `0` and reload. The app now thinks it's too old for the server and shows only this screen.
3. When you're done, change it back to `1`. Don't commit this change.

## Checking your changes

```
npm run typecheck
npm run lint
npm test
```

Some failures are already on `main` and aren't caused by your changes:

- `npm test` fails 22 tests in three old files: `pre-battle/journey`, `pre-battle/rules` and `profile-polish`.
- `npm run typecheck` reports errors in those same three files.

Anything else that fails is worth a look.

## Sending your work back

Same as before:

1. Make a branch from `main`, for example `aayush-ui-2`.
2. Push the branch.
3. Tell Rohit.

We'll merge it into `main`, keeping your visuals and the current functionality.

The full to-do list is in `docs/OPEN_ITEMS.md`. Your items are under "Design (Aayush)".
