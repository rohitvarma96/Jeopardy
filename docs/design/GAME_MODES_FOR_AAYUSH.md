# Arena game modes: what changed, for Aayush

Branch `builder/game-modes`. The Arena used to say "AI duel / Or a friend" with one Duel button, and
Friend Challenge was hidden in the Game modes panel. Players now see the three ways to play straight
away. Everything is built from your parts and your cutline palette. **Layout and look are your call:
change anything.**

## What is on the Arena now
| Where | What |
|---|---|
| Footer, top row | Two of your mode chips side by side: **Play friend** ("Code or name · XP only") and **Play offline** ("Practice vs AI"). Same plate, edge and icon style as your old "AI duel" chip. |
| Footer, bottom | Your red signal `SceneAction`: **Open challenge** (matchmaking: a live rival, full rewards). |
| Offline | Open challenge and Play friend are greyed out ("Needs a connection"). Play offline always works. |
| Broken loadout | Only **Repair kit**, as before. |

The Game modes panel is gone (each chip's tagline now says what the mode is). The Brawler no longer
pauses for that panel.

## New screen: Open challenge search
`app/online/search.tsx` uses **your opponent-acquisition layout** unchanged: you on the left, the
receiver on the right, the status bar. It is now one shared component,
`src/components/battle/RivalAcquisition.tsx`, used by both the offline duel search and this screen,
so a change there shows in both. Only the labels differ: "Open challenge", "Rival", and a status line
with a timer ("Looking for a rival · 0:07").

## Small additions elsewhere
- Result card: "Open challenge · +XP · +coins".
- Result screen: the deploy sigil reads **Find a new rival** after an open challenge (Rematch stays for
  friends and practice).
- A called-off open match ("QuizWolf left the match.") offers **Search again** and Arena home.

## Your calls
- Two rows in the footer take some height from the Brawler stage on small phones. A single row, a
  mode switcher above one big button, or a mode sheet would all work: the functions behind each button
  do not change.
- Icons: Play friend uses the Brawlers icon and Play offline the Arena icon (there is no "people" or
  "offline" icon yet). New icons are welcome.
