# Milestones

| # | Milestone | Status |
|---|-----------|--------|
| M0 | Rules spec | Done (planning doc) |
| M1 | Game engine: pure TS reducer, seeded RNG, player views, bots + simulation | Done |
| M2 | Local test board (hot-seat, placeholder UI) for balance tuning | Done |
| M3 | Server: Fastify + one SQLite file, invite links with seat tokens, action log | Done |
| M4 | Turn timer (deadline column, swept every minute) + public game log | Done (24h default; 1h/12h/24h/3d per game) |
| M5 | Board art (SVG map, maze tiles, card popups), phone layout | Done (art slots for hand-made art: docs/art.md) |
| M5b | Online client: lobby with invite links, play page over the server API | Done |
| M6 | Deploy to Fly.io (one machine, persistent disk, Litestream backups), playtest | Deployed: every merge to main ships (docs/deploy.md). Playtesting continues alongside M7. |
| M7 | Accessible board and phone camera | Done |
| M8 | HUD, Pack, Quest log, Settings | Done ("ask before moving" left out) |
| M9 | Onboarding: practice game and first-game tips | Skipped for now: the game should be playable without it. Revisit if playtests show people getting stuck. |
| M10 | Audio: lobby music, game sounds, win and loss stings, audio settings | Done (all sound synthesized in code: docs/audio.md) |

## M7: Accessible board and phone camera

The groundwork from docs/ui-system.md: meet WCAG 2.1 AA on the screens that exist today, and
make the phone board easy to look around.

1. **Design tokens, type scale, contrast, target sizes, focus ring.** Done (PR #27).
2. **Dialogs and announcements.** Done: cards and Help are native modal dialogs that keep focus
   inside and give it back; Enter no longer closes a card. A polite live region reads out new log
   lines and "Your turn". (While a card is open the page behind it is inert, so news that lands
   then isn't read until the next change; the card itself is read.)
3. **Keyboard and screen-reader board.** Done: move targets and rooms with a card are named
   buttons on the board, one tab stop, arrow keys move by position, Enter picks, white focus ring;
   decorations are hidden from screen readers. The action panel has a "Where to?" list (rooms and
   places first, other squares folded away when there are many) and buttons for re-turnable
   tiles; tile rotation buttons have names.
4. **Player shapes and patterned states.** Done: Okabe–Ito seat colours, a token shape per seat
   (shield, circle, diamond, triangle) also shown in the top bar, setup and as a portrait badge.
   A selected square gets a ✓, a flipping tile a dashed outline, a tile picked to re-turn a dotted
   outline and ↻. Phones show only the guard under each room so labels don't overlap.
5. **Phone camera.** Done (`camera.tsx`). Desktop and tablets keep the whole map on screen. On phones:
   - The camera moves to your token at the start of your turn, after you move, and when a card
     closes. No snap-back on a timer: it never pulls the view away while you are looking.
   - Pinch to zoom and drag to look around. The furthest zoom-out shows the whole map; the
     closest keeps squares at least 44px.
   - Double-tap or ⤢ toggles between the whole-map overview and following you.
   - A ◎ "centre on me" button appears once you've panned away; M centres and + / − / 0 zoom
     from the keyboard.
   - Other players' turns don't move the camera; their moves go to "Since your last turn".
   - With reduced motion, the camera jumps instead of sliding.
6. **Accessibility checks in CI.** Done: the CI `a11y` job (`npm run test:a11y`, packages/e2e)
   runs axe-core (WCAG 2.0/2.1 A and AA) at 375x812 and 1280x800 on the lobby, join page, online
   play (load and after Roll), and the local board (setup, after Roll, a room card, Help).

## M8: HUD, Pack, Quest log, Settings

docs/ui-system.md sections 5.1 to 5.4. Done: `Tabs.tsx` (Quest / Pack / Players on the online
page), `Pack.tsx` + `packItems.ts`, `Quest.tsx` + `objectives.ts`, `Settings.tsx` + `prefs.ts`
(saved per device). The "Where to?" list from M7 is now a setting, off by default. Not done:
"Ask before moving" (picking a square still moves at once unless there's someone to attack).

- **HUD:** whose turn and the deadline in the top bar; Stamina, Skill, Luck and the key ring
  always visible; a one-line next objective.
- **Pack:** your items as a grid with what each does and a Use button (replaces the "Items" line
  in the player list).
- **Quest log:** the goal checklist, what you know about each room, the chest guesses, and the
  journal with filters (since my turn, mine, all).
- **Settings:** gameplay (auto-luck, flee below, ask before moving), display (text size,
  high-contrast board, reduce motion), tips, keyboard shortcuts; reachable from the lobby too.

## M9: Onboarding (skipped for now)

Skipped on 2026-11-29: the game should be intuitive enough to play without an onboarding step.
The quick Help popup stays. The plan below is kept in case playtests show it's needed.

docs/ui-system.md section 6.

- A practice game against one bot on a fixed seed, with no turn timer.
- Coach marks, one at a time, the first time each rule matters (rolling, rooms, getting hurt,
  keys, the maze, traps). Also shown once per device in online games unless tips are off.
- Help split into tabs (Goal, A turn, Fights, Maze, Heroes); "Replay the first-game guide" in
  Settings.

## M10: Audio

Sound that adds atmosphere and feedback without ever being needed to play: everything a sound
tells you is also on screen (WCAG 1.3.3, Game Accessibility Guidelines).

Status: done (PR "M10: Audio"). Every sound is synthesized in code with the Web Audio API, so
there are no audio files at all; docs/audio.md lists each sound and how it's made. Left out: a
torch crackle in the lobby loop, and a separate "waking" cue (falling and reaching the camp have
their own).

1. **Audio engine.** Done: `packages/client/src/audio.ts` over the Web Audio API (no Howler,
   no files): music and effects buses into a master gain and a gentle compressor, ~1 s music
   crossfades. One AudioContext, made on the first tap or key press once sound is on. Music
   fades out while the tab is hidden (effects such as "your turn" still play). Every call is a
   no-op without Web Audio. What to play is decided in the pure `soundCues.ts`.
2. **Lobby audio.** Done: a low drone with slow filter movement and occasional echoing drips
   on the lobby, join and waiting-room pages; soft sounds when you create a game, when a seat
   is taken and when the game starts.
3. **Gameplay audio.** Done, as listed below (falling and reaching the camp stand in for
   "waking").
   - A calmer in-game ambient loop, a little tenser in the maze and the lair.
   - Effects: dice roll, footsteps per square moved, entering a room, monster growl and fight
     hits (win/lose a round), trap spring and disarm, picking up an item or key, drinking a
     potion, eating, maze tile flip and turn, Luck reroll, falling, waking at camp or the
     entrance.
   - "Your turn" chime when play comes back to you (online, also when the tab is in the
     background, if the tab is open).
   - Other players' moves are quiet or silent so a long catch-up doesn't turn into noise.
   - Card popups get a short sound matched to the card (monster, treasure, trap, wizard, duel).
     Built: the popups after your own move are already covered by the event cues (no double
     sounds); a card you open by tapping a room plays a growl (monster) or a soft card sound.
4. **Win audio.** Done: a short major arpeggio and chord when you win; a quieter falling
   "game over" bell for everyone else.
5. **Lose audio.** Done: a falling tone when you fall, and a low minor chord when you leave the
   game after missed turns, when the game ends with nobody winning, or when it's abandoned.
   (Someone else winning gets the "game over" bell.)
6. **Settings.** Done: a Sound section in Settings (Sound on/off, default **off** until the
   player turns it on; Music and Effects volume sliders, disabled while sound is off; "Play a
   test sound"), and a 🔊/🔇 button in the top bar of the play page and the local board (also
   on the lobby pages). The device's silent switch: iOS already silences Web Audio with it.
7. **Assets and licensing.** Done: no assets. All sound is generated in code, original sound
   design (docs/audio.md).
8. **Tests.** Done: `test/soundCues.test.ts` (own moves, one soft cue per catch-up, nothing on
   load, your-turn chime, win/game-over/loss), `test/audio.test.ts` (no-op without Web Audio;
   builds the graph and every cue with a fake one), prefs tests, and the local-board e2e checks
   that nothing played with sound off and that the Sound controls pass axe.
