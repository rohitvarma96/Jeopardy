# aayush-ui2: your redesign merged with the online features

Branch `aayush-ui2` = `main` (everything built up to 3 Dec: online matches, friend challenges,
accounts, server-saved progress) + your commit "aayush testing interactions" from `aayush-ui`.

**Rule used:** your visuals and interactions win everywhere. Where your screens predate a feature,
the feature was re-attached **in your style** (cutline palette, your tabs, panels and buttons).
Nothing of yours was restyled.

## Taken exactly as you made them
Armory, Brawlers, Career, Vault, the draft, opponent search, VS, the booster dock, the question card's
look, the knockout takeover, scene tabs, scene controls, the world frame, the boot screen, RelayMotion,
the broadcast preview, and all your new images.

## Where features were re-attached (please check these look right)
| Screen | What was added, in your style |
|---|---|
| Settings | An **Account** tab between Avatar and Preferences: account name and status, Apple/Google sign-in, **Allow challenges** (your toggle style), the tester button, **Delete account** (Apple requires it) and the build line. The description now says names save to the account. Save identity shows only on Name and Avatar. |
| Arena | Player name + **GUEST · ONLINE** status line, a "Match in progress / tap to rejoin" bar, and a **Friend challenge** section in your Game modes panel ("Challenge a friend"). The mode button's second line reads "Or a friend". |
| Battle screen | Kept the engine logic (own pace, health bars dropping when a hit lands, the rival's progress pip, waiting for the result until the KO lands, online matches). Your layout: end line in the status bar, **View result** inside the dock. The card keeps a fixed 3-line prompt height and a short slide-in per question. |
| Result | Practice results (never saved), draws, decision line, and **Rematch** for friendly matches. Your archive back-navigation kept. |
| Result card | Labels for Practice ("Practice: no rewards.") and Friendly ("Friendly match · +XP"). |

## Why some of your logic was not used
Your commit sits on the app of 25 Nov. Since then the battle engine changed to **own pace** (each player
answers at their own speed; no rounds, no "reveal / continue"), and the **server** saves progress
(no `claimMatch`). Screens that relied on the old engine (rounds, reveal, "your rival has answered",
`offline-duel`) were adapted; your visuals for them were kept.

## Your calls (we changed nothing here without asking)
- **Knockout:** your KO takeover now owns the finishing moment; our finisher-name callout was removed so
  two stamps don't fire at once. Want both?
- **Wrong answers** now show red on your answer card (your design). Our version kept your own pick
  neutral and let the arena show the miss. Your choice.
- **Settings** is back on the standard frame with Back / Arena / Career at the bottom (your design).
- The level-up medallion on the result card and the stamp/seal animations on Career, draft and Armory
  were replaced by your designs.

## Testing it
- On your phone: `git checkout aayush-ui2`, `npm install`, `npm start`, scan the QR code with Expo Go.
- Tests: 670 app tests, no new failures (22 old ones remain, as on main).
