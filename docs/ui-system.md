# UI system

A design system for the Firetop client: what to change in today's UI, the design tokens, the
screens (HUD, pack, quest log, settings, onboarding) with wireframes, and the tech stack.
Target: WCAG 2.1 AA on phone and desktop. Nothing here is built yet; section 9 orders the work.

## 1. Review of the current client

What works and should stay:

- The portrait board with a bottom sheet on phones and the landscape board with a side panel on
  desktop. The always-visible Vitals strip. Cards only for your own actions, with others' moves in
  "Since your last turn". Card frames coloured by kind. `prefers-reduced-motion` is respected.
- Body text contrast is good: `--text` on `--panel` is 12.3:1 and `--muted` is 5.6:1.

Problems, worst first (WCAG criterion in brackets):

| # | Problem | Where | Fix |
|---|---|---|---|
| 1 | The board can't be played from the keyboard or a screen reader. Squares, tiles and rooms are SVG `<g onClick>` with no focus or name, and the whole board is one `role="img"` labelled "Game board". [2.1.1, 4.1.2] | `Board.tsx` | Focusable targets with roving tabindex and labels, plus a "Where to?" list in the action bar (section 4.1) |
| 2 | Nothing is announced. Rolls, fight results and other players' moves change silently. [4.1.3] | `Game.tsx`, `Play.tsx` | One polite live region fed by the same events as the cards and the feed |
| 3 | Dialogs don't trap focus or return it, and Enter closes a card, so a held Enter can skip a result. [2.4.3] | `Cards.tsx`, `Help.tsx` | An accessible dialog primitive (section 8); close on Escape or the button only |
| 4 | Small text: base 14px, hints and log 12px, flags 11px, room plaques 10px in SVG units, which render near 8px on a phone. [1.4.4] | `styles.css` | 16px base, 12px floor, text-size setting (section 5.4) |
| 5 | Board graphics are below 3:1: corridors 1.8:1 and maze exits 2.3:1 against the floor; input and panel borders are 1.4:1. [1.4.11] | `styles.css` | Board and border tokens in section 3 |
| 6 | Colour carries meaning on its own. Targets are gold, flipping tiles blue, selected tiles pink; players are told apart by red, blue, green and amber, and red and green look alike to many colour-blind players. [1.4.1] | `Board.tsx`, `describe.ts` | Pattern or outline plus colour for each state; a shape per player (section 3.3) |
| 7 | Touch targets: desktop buttons are about 28px tall and coarse pointers get 40px. AA (2.5.8 in WCAG 2.2) needs 24px; aim for 44px. | `styles.css` | `--target-min: 44px` on touch |
| 8 | Your items are a line of text inside the Players list ("Items: ..."), with no way to see what each does or use it from there. | `Play.tsx`, `Game.tsx` | A **Pack** panel (section 5.2) |
| 9 | Settings (auto-luck, flee below) sit inside the player list, with no display or accessibility options. | `Players` | A Settings screen (section 5.4) |
| 10 | No onboarding beyond the Help popup, which is a wall of text read before playing. | `Help.tsx` | First-game coaching (section 6) |
| 11 | No stated goal on screen. A new player can't see what is left to do. | — | Quest tracker in the HUD (section 5.3) |

## 2. Principles

1. **Your turn first.** The action bar always shows the one thing to do now, with one primary
   button. Everything else is a glance (HUD) or a tap away (sheet).
2. **Always visible:** whose turn it is and the deadline, your Stamina, Skill and Luck, your keys,
   and the next objective.
3. **Never colour alone.** Every state also has an icon, a pattern, an outline style or text.
4. **Feedback within 100 ms.** A press shows pressed at once; dice and card animations follow
   and can be skipped.
5. **The board is a view; the action bar is the control.** Anything you can tap on the board you
   can also choose from a list, so keyboard, switch and screen-reader players can play.
6. **One meaning per colour:** gold is "you can act here", red is harm, green is healing or
   cleared, blue is the maze, violet is secret (only you can see it).

## 3. Design tokens

Tokens live as CSS custom properties in `src/theme/tokens.css` and are mirrored in
`src/theme/tokens.ts` for the SVG board. Three layers: primitives (raw values), semantic tokens
(what components use), and component tokens where a component needs its own knob. Components
never use primitives directly.

### 3.1 Colour palette: "torchlight on stone"

Warm dark stone with torch gold. Contrast ratios are measured against the surface named.

| Semantic token | Value | On | Ratio | Use |
|---|---|---|---|---|
| `--color-bg` | `#14110f` | | | Page, behind the board |
| `--color-surface` | `#211d1a` | | | Panels, sheet, cards |
| `--color-surface-raised` | `#2a241f` | | | Buttons, inputs, menus |
| `--color-border-subtle` | `#3a332c` | surface | 1.4 | Decorative dividers only |
| `--color-border` | `#7d6f5c` | surface | 3.4 | Input, button and focusable outlines (1.4.11) |
| `--color-text` | `#efe6d4` | surface | 13.5 | Body text |
| `--color-text-muted` | `#b1adbc` | surface | 7.6 | Secondary text, hints |
| `--color-text-disabled` | `#8e8496` | surface | 4.7 | Disabled (also add a reason) |
| `--color-accent` | `#f2c14e` | surface | 10.0 | "You can act": primary button, targets, focus ring |
| `--color-on-accent` | `#16120e` | accent | 11.1 | Text on gold |
| `--color-danger` | `#ef7a5f` | surface | 6.1 | Damage, traps, wrong guess |
| `--color-success` | `#7cc96a` | bg | 9.3 | Healing, cleared rooms |
| `--color-maze` | `#6cb7f0` | bg | 8.7 | Maze tiles, flips |
| `--color-secret` | `#b896f0` | surface | 6.9 | Things only you can see (scroll, your log lines) |
| `--color-focus` | `#f2c14e` | | | 2px ring plus 2px `--color-bg` gap, so it shows on gold too |

Board tokens (graphics must reach 3:1 against the floor `#1a1612`):

| Token | Value | Ratio | Was |
|---|---|---|---|
| `--board-corridor` | `#86755b` | 4.0 | `#4e4234`, 1.8 |
| `--board-exit` | `#8a74b8` | 4.5 | `#5b4a7a`, 2.3 |
| `--board-target` | accent, 3px outline plus a dashed inner ring | 10+ | gold fill alone |
| `--board-selected` | accent fill plus a check glyph | | gold fill |
| `--board-flipping` | maze blue, double outline | | blue outline |

Card frames keep today's tones (monster green, treasure gold, trap rust, wizard violet) but always
pair them with the kind's icon and the word in the subtitle, which they mostly do already.

A **high-contrast board** setting swaps the stone textures for flat fills (floor `#000`, squares
`#3a3a3a`, corridors `#d0c8b8`) and thickens outlines to 4px.

### 3.2 Typography

| Token | Value | Use |
|---|---|---|
| `--font-display` | "Cinzel", Georgia, serif (self-hosted, 600 and 700) | Titles, card names, the turn banner. Short text only: it's capitals. |
| `--font-body` | "Alegreya Sans", system-ui, sans-serif (400, 500, 700) | Everything else |
| `--font-mono` | ui-monospace, monospace | Invite links, numbers in tables |
| `--text-xs` | 12px / 16px | Floor. Badges, timestamps. Never essential alone. |
| `--text-sm` | 14px / 20px | Log, hints, stats lines |
| `--text-md` | 16px / 24px | Body, buttons, inputs (16px also stops iOS zooming on focus) |
| `--text-lg` | 18px / 26px | Panel titles, the action bar heading |
| `--text-xl` | 24px / 32px | Card titles, dialog titles |
| `--text-2xl` | 32px / 40px | Turn banner, victory |
| `--font-numeric` | `font-variant-numeric: tabular-nums` | Stats, dice, timers |

Sizes are in `rem` so the browser text size and the in-game text-size setting (100%, 125%, 150%)
both scale them. Board labels scale with the board, so the board label size is set so that it
renders at 12px or more on a 375px-wide phone; past that the room name moves into the tap card.

### 3.3 Players

Each seat gets a colour **and** a token shape and its initial, so seats never rely on colour.
Colours come from the Okabe–Ito set, which stays distinct under the common colour-blindnesses.

| Seat | Colour | Shape |
|---|---|---|
| 1 | `#e69f00` orange | Shield |
| 2 | `#56b4e9` sky blue | Circle |
| 3 | `#009e73` bluish green | Diamond |
| 4 | `#cc79a7` reddish purple | Triangle |

### 3.4 Space, shape, elevation, motion

| Group | Tokens |
|---|---|
| Space (4px grid) | `--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 24, `-6` 32, `-7` 48 |
| Radius | `--radius-sm` 4 (inputs), `-md` 8 (buttons, chips), `-lg` 12 (panels, cards), `-sheet` 16 (sheet top) |
| Elevation | `--shadow-1` `0 1px 2px #0008` (raised), `-2` `0 6px 18px #000a` (sheet, menus), `-3` `0 12px 32px #000c` (dialogs, cards) |
| Layers | `--z-board` 0, `--z-hud` 10, `--z-sheet` 20, `--z-toast` 40, `--z-dialog` 50, `--z-coach` 60 |
| Targets | `--target-min` 44px on coarse pointers, 32px on fine pointers (never under 24px) |
| Motion | `--dur-instant` 80ms (press), `-fast` 150ms (hover, toggles), `-base` 240ms (sheet, cards), `-slow` 400ms (token moves, bars); `--ease-out` `cubic-bezier(.2,.8,.2,1)` |

Under `prefers-reduced-motion` or the Reduce motion setting, every duration becomes 0 except
opacity fades of up to 150ms, and token moves jump instead of sliding. Nothing flashes more than
three times a second (2.3.1).

## 4. Layout rules

| Breakpoint | Layout |
|---|---|
| < 600px (phone portrait) | Top bar, portrait board filling the space, bottom sheet. Sheet peek shows HUD plus action bar. |
| 600 to 1023px (phone landscape, small tablet) | Landscape board left, a 320px rail right with HUD and action bar on top and tabs below. |
| 1024px and up (desktop) | Landscape board, 360 to 400px rail. The board never shrinks below 640px wide; the rail scrolls. |

Rules:

- The board keeps its aspect ratio and is the only thing that pans or zooms. Desktop and tablets
  show the whole map. On phones the board is a camera: it moves to your token at the start of
  your turn, after you move and when a card closes, but never on a timer, so it doesn't pull the
  view away while you're looking. Pinch and drag look around (zoomed out as far as the whole
  map, in as far as 44px squares); double-tap or ⤢ toggles the overview; a ◎ button and M
  centre on you; other players' turns don't move it. Details in docs/milestones.md (M7).
- The action bar is always on screen during your turn: pinned to the top of the sheet on phones,
  first in the rail on desktop. It holds at most one primary button.
- Respect `env(safe-area-inset-*)` on all four edges.
- At 320px wide and 200% text size, nothing is cut off and nothing scrolls sideways except the
  board (1.4.10).
- Reading and focus order match the visual order: top bar, HUD, action bar, board, sheet tabs.
- Dialogs: cards and confirmations only. Everything else is a toast, the feed, or the sheet.

### 4.1 Keyboard and screen readers on the board

- The board becomes `role="application"` with a label, and each legal target (square, tile,
  room) is a focusable `role="button"` with a name, for example "Square 4 towards Room 3, 4 moves
  away" or "Maze tile, face down, row 2 column 3". Arrow keys move between targets (roving
  tabindex); Enter or Space picks one.
- Non-target squares aren't focusable, so Tab doesn't wander through 60 squares.
- The action bar repeats the choice as a list: "Where to? Room 3 (Orc, 4 moves) · Square 12 ·
  Maze entrance". Choosing from either place does the same thing.
- Shortcuts, shown in Help and remappable in Settings: R roll, E eat, M centre on me, L open log,
  ? help. Single-key shortcuts can be turned off (2.1.4).

## 5. Screens

Numbers in the wireframes are examples, not live values.

### 5.1 HUD

Always visible during a game. Phone peek height is about 168px.

```
Phone, your turn
┌──────────────────────────────────────┐
│ ⌂  Firetop · Game 7     ⏱ 23h  ☰     │  top bar: home, game, your deadline, menu
├──────────────────────────────────────┤
│              ▲ LAIR                  │
│     [r9]──·──·──[r10]                │
│         \      /                     │  board (portrait; pans, pinch to zoom)
│   [r5]──·─(◆B)─·──[r6]               │
│          ...                         │  ◆B = Bo's token (shape + initial)
│        ·──(🛡A)──·    ⊕ −  ◎         │  zoom and centre-on-me buttons
│             ▼ ENTRANCE               │
├────────────── ═══ ───────────────────┤  sheet handle
│ 🛡 Ann  ♥ ████████░░ 14/18  ⚔9 ☘7    │  vitals: stamina bar with number, skill, luck
│ 🗝 3 · 5 · —   Next: find 1 more key │  key ring + current objective
├──────────────────────────────────────┤
│ YOUR TURN                            │  action bar
│ [ 🎲 Roll to move ]   Eat (+4) ·Pack │  one primary, then secondary actions
└──────────────────────────────────────┘
```

```
Phone, someone else's turn
├──────────────────────────────────────┤
│ 🛡 Ann  ♥ ████████░░ 14/18  ⚔9 ☘7    │
│ ◆ Bo is playing · due in 20h         │  whose turn; no action buttons
│ Since your turn: Bo beat the Orc (r3)│  latest feed line, tap for all
└──────────────────────────────────────┘
```

```
Desktop (1280px)
┌─────────────────────────────────────────────────────────┬───────────────────────────┐
│ ⌂ Firetop · Game 7                  ⏱ Your turn · 23h   │ ? Help  ⚙ Settings        │
├─────────────────────────────────────────────────────────┼───────────────────────────┤
│                                                         │ 🛡 Ann  ♥ ████████░░ 14/18 │
│                                                         │ ⚔ Skill 9   ☘ Luck 7      │
│            landscape board                              │ 🗝 3 · 5 · —              │
│      (entrance left, maze centre, lair right)           ├───────────────────────────┤
│                                                         │ YOUR TURN                 │
│                                                         │ [ 🎲 Roll to move ]  (R)   │
│                                                         │ Eat Provisions (+4)  (E)  │
│                                                         ├───────────────────────────┤
│                                                         │ Quest │ Pack │ Players │Log│  tabs
│                                                         │ ...tab content...         │
│                                            ⊕ − ◎        │                           │
└─────────────────────────────────────────────────────────┴───────────────────────────┘
```

Rules for the HUD:

- The Stamina bar shows the number as well as the fill, and changes pattern as well as colour
  when low (≤ 40%: amber with stripes) and in danger (≤ 20%: red with a ⚠ icon).
- A change pulses the value once (or just updates, with reduced motion) and is announced:
  "Stamina 14 of 18, down 4".
- The deadline reads in words ("23h left", "overdue") and turns amber under 2 hours.
- Action bar states, in order: roll, move (choose where), room result, tile turn, fight, lair
  (fight the Warlock, then guess the keys), waiting. Each has one heading that says what to do.

### 5.2 Pack (inventory)

Replaces the "Items" line in the Players list. A sheet tab on phones, a rail tab on desktop. The
existing "Chest" panel (guesses at the Warlock's chest) moves into the Quest tab next to step 4.

```
┌ Pack ──────────────────────────────────────┐
│ Keys   [ 3 ] [ 5 ] [ — ]       3 of 7 seen  │  key ring: fixed slots, the chest needs 3
│ ───────────────────────────────────────────│
│ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐        │
│ │ 🍖   │ │ ⚗    │ │ 🗡+1 │ │ 👢   │        │  44px+ slots, icon + name
│ │Provis│ │Skill │ │Sword │ │Boots │        │
│ │  ×2  │ │ pot. │ │ held │ │ worn │        │  count, or "held" / "worn" for passive items
│ └──────┘ └──────┘ └──────┘ └──────┘        │
│ ───────────────────────────────────────────│
│ 🍖 Provisions ×2                            │  details for the focused slot
│ Eat before rolling to regain 4 Stamina.     │
│ [ Eat now ]                                 │  or disabled with a reason:
│                                             │  "You can eat before you roll."
└─────────────────────────────────────────────┘
```

- Order: usable now, then passive (swords, shield, boots, ring, amulet), then spent.
- A slot is a `button` with a name like "Provisions, 2 left, usable now". Arrow keys move
  between slots (grid pattern).
- Passive items say what they're doing: "Sword +1: +1 Skill in fights (best sword only)". A
  second sword says "not used: your Sword +2 is better" rather than looking useful.
- The newest item gets a "New" badge until you look at it, and the Pack tab shows a count badge.

### 5.3 Quest log

Two parts: the **tracker** (the goal, always one line in the HUD) and the **journal** (a tab).

```
┌ Quest ─────────────────────────────────────┐
│ Defeat the Warlock and open his chest      │
│ ✓ 1. Gather keys            3 of 3 needed  │  checklist; ✓ / ▶ / ○ plus text
│ ▶ 2. Cross the maze         3 of 5 rows    │
│ ○ 3. Beat the Warlock       Skill 9 · ♥12  │
│ ○ 4. Open the chest         pick 3 keys    │
│ ───────────────────────────────────────────│
│ Rooms                                      │
│ r1 Goblin ✓  r2 Trap ✓  r3 Orc · key?      │  what you know about each room
│ r7 👁 Wolf, holds key 5 (only you know)     │  violet + eye icon for scroll peeks
│ ───────────────────────────────────────────│
│ Journal   [Since my turn] [Mine] [All]     │  filter chips
│ T23 ◆Bo moved to r3                        │
│ T23 ◆Bo beat the Orc and took a key        │
│ T22 🛡You disarmed the trap in r2 (rolled 7)│
└─────────────────────────────────────────────┘
```

- The tracker line in the HUD is objective ▶ plus its progress, for example "Next: cross the
  maze (3 of 5)".
- The journal is today's log plus "Since your last turn", with filters. Rows start with the
  player's shape so they don't rely on colour. It's an `ol` with headings per turn, not a live
  region; only the newest event goes to the live region.

### 5.4 Settings

One screen, opened from ☰ on phones and ⚙ on desktop. Changes apply at once, are saved per
device, and the gameplay ones are also sent to the server as today.

```
┌ Settings ──────────────────────────────────┐
│ Gameplay                                   │
│  Use Luck automatically in fights   [on ]  │  autoLuck
│  Flee when Stamina is below        [ 4 ]−+ │  fleeBelow, stepper not free text
│  Ask before moving                  [off]  │  confirm step before committing a move
│ Display                                    │
│  Text size          (•)100% ( )125% ( )150%│
│  High-contrast board                [off]  │
│  Reduce motion        (•)System ( )On ( )Off│
│  Show player shapes on tokens       [on ]  │  locked on in high contrast
│ Help                                       │
│  Show tips                          [on ]  │
│  Replay the first-game guide       [Start] │
│  Keyboard shortcuts                 [on ]  │
│ Sound (when there is sound)                │
│  Effects  ───●──   Music  ─●────   [Mute]  │
│ Notifications                              │
│  Tell me when it's my turn          [off]  │  needs push (later)
└─────────────────────────────────────────────┘
```

- Every control is a native input with a visible label; toggles are `role="switch"`.
- Settings is reachable from the lobby too, before your first game.

## 6. Onboarding

Goal: a new player takes a sensible first turn within a minute, and learns each rule when it
first matters. At most three new things at a time; a reason before the detail; no penalty while
learning.

```
Lobby (first visit)                 Hero picker
┌────────────────────────────┐      ┌──────────────────────────────┐
│ FIRETOP                    │      │ Choose your hero             │
│ Race your friends through  │      │ ( ) Warrior  Best fighter    │
│ the mountain. Beat the     │      │                              │
│ Warlock. Open his chest.   │      │ (•) Survivor Deep Stamina,   │
│                            │      │     rests heal more          │
│ [ Learn with a practice    │      │ ( ) Lucky    Moves further,  │
│   game ]                   │      │     free Luck each fight     │
│ [ Start a game with        │      │ Skill ⚔ 8  Stamina ♥ 20  ... │
│   friends ]                │      │ [ Begin ]                    │
│ How to play                │      └──────────────────────────────┘
└────────────────────────────┘
```

**Practice game.** A local game against one bot on a fixed seed, so the first rooms always give
a fight you can win, a trap and a key. It never times out. Coach marks:

| When | Coach mark (one at a time, pointing at the thing) |
|---|---|
| First turn | "Collect keys, cross the maze, beat the Warlock." Then "Roll to move." |
| After the roll | "Gold squares are where you can go. Rooms hold monsters and keys." |
| First room | The card, plus "Beat the guard and the treasure is yours." |
| First hurt | "Your Stamina. At 0 you fall back and lose your keys. Eat to heal." |
| First key | "Keys: three of the seven open the chest. Only the Warlock knows which." |
| First maze tile | "Flip a tile, turn it to link the path. The maze is yours alone." |
| First trap | "Roll your Skill or less to disarm. Luck can reroll." |

Online games show the same tips just in time, once each per device, unless tips are off. Each
tip has "Got it" and "Don't show tips"; Help and "Replay the first-game guide" bring them back.
Coach marks are non-modal dialogs: focus moves to them, Escape dismisses, and the thing they
point at stays usable.

The Help popup stays as the reference, split into tabs (Goal, A turn, Fights, Maze, Heroes) with
the turn diagram first.

## 7. Accessibility checklist (WCAG 2.1 AA)

| Criterion | How we meet it |
|---|---|
| 1.1.1 Non-text content | Icons have names; decorative art is `aria-hidden`; the board has a text equivalent (the target list and Rooms in the quest log). |
| 1.3.1 Info and relationships | Panels are sections with headings; the journal is a list; stats are a description list. |
| 1.4.1 Use of colour | Every state has an icon, outline or pattern; players have shapes. |
| 1.4.3 Contrast (text) | Section 3.1 pairs are all 4.5:1 or more. CI checks token pairs. |
| 1.4.4 Resize text / 1.4.10 Reflow | `rem` everywhere, text-size setting, no sideways scroll at 320px except the board. |
| 1.4.11 Non-text contrast | Borders, focus ring and board graphics are 3:1 or more. |
| 1.4.13 Content on hover or focus | Tooltips can be dismissed with Escape and stay while hovered. |
| 2.1.1 Keyboard | Board targets, the pack grid and all dialogs work from the keyboard. |
| 2.1.4 Character key shortcuts | Single-key shortcuts can be turned off or remapped. |
| 2.2.1 Timing adjustable | Turn deadlines are per game and set by the creator (24h default); the practice game has none. Animations can be skipped. |
| 2.3.1 Three flashes | No flashing effects. |
| 2.4.3 Focus order / 2.4.7 Focus visible | Dialogs trap and return focus; a 2px gold ring with a dark gap on everything focusable. |
| 2.5.3 Label in name | Visible button text starts the accessible name. |
| 2.5.5 / 2.5.8 Target size | 44px on touch (above the AA minimum of 24px in WCAG 2.2). |
| 3.2 Predictable | Picking a square only selects it; Move commits. Optional "Ask before moving". |
| 3.3.1 / 3.3.3 Errors | Disabled actions say why; the chest guess warns of the Stamina cost first. |
| 4.1.2 Name, role, value | Native elements first; ARIA only on the board and custom widgets. |
| 4.1.3 Status messages | One polite live region for results and other players' moves; assertive only for "Your turn" and defeat. |

## 8. Technology stack

Keep the current stack: **React 19, Vite, TypeScript and the hand-drawn SVG board.** This is a
turn-based board with under 100 interactive shapes and no real-time animation. SVG lives in the
DOM, so it gets focus, ARIA labels, CSS theming and crisp scaling for free, which a canvas or
WebGL engine would take away.

| Need | Recommendation | Why |
|---|---|---|
| Design tokens | Plain CSS custom properties (`tokens.css`) plus a TS mirror for the SVG; optional Style Dictionary later if a native app appears | No build step; themes (high contrast, text size) are a class on `<html>` |
| Accessible widgets | **React Aria Components** (Adobe) for dialog, tabs, switch, radio group, grid list, toast, tooltip | Best-tested focus management and keyboard patterns; unstyled, so it fits our tokens. Radix UI is a fine second choice. |
| Styling | CSS Modules or keep the single stylesheet, organised by component; no Tailwind needed | The UI is small; tokens give consistency |
| Animation | CSS transitions for UI; **Motion** (`motion/react`) for token moves, card flips and the sheet drag | Respects reduced motion with `useReducedMotion`; layout animations for tokens |
| Dice and card juice | CSS 3D transforms first. Add **PixiJS** only if you later want particle effects, as a layer behind the SVG with `aria-hidden` | Keeps the board accessible |
| Sound (later) | **Howler.js** with separate effect and music buses | Mobile unlock handling, sprites |
| Fonts | `@fontsource/cinzel` and `@fontsource/alegreya-sans`, self-hosted, `font-display: swap` | No third-party requests |
| Testing | Vitest + Testing Library for components; **axe-core** in Playwright for each screen; Playwright screenshots at 375 and 1280px | Catches contrast, labels and focus regressions in CI |
| Component workshop | **Ladle** (Vite-native Storybook alternative) | View every action-bar and card state without playing to it |
| Offline and install (later) | `vite-plugin-pwa` | Home-screen install; push for "your turn" |

Not recommended: Phaser, Unity WebGL or a canvas-only renderer. They suit real-time games and
would mean rebuilding the board, the keyboard and the screen-reader support from scratch.

## 9. Suggested order of work

Scheduled in docs/milestones.md as M7 (steps 1 to 4, the phone camera and CI checks), M8 (HUD,
Pack, Quest log, Settings) and M9 (onboarding).

1. Done. Tokens and type scale (`tokens.css`), new border and board colours, 16px base, touch
   target sizes, focus ring. Fixes problems 4, 5 and 7.
2. Dialog, tabs and switch from React Aria; the live region. Fixes 2 and 3.
3. Keyboard board and the "Where to?" list. Fixes 1.
4. Player shapes and patterned target states. Fixes 6.
5. HUD tracker line, Quest tab, Pack grid (fixes 8).
6. Settings screen.
7. Practice game and coach marks.
8. axe and screenshot tests in CI from step 1 on.
