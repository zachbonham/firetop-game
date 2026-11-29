# Rules summary (as implemented in the engine)

Numbers live in `packages/engine/src/config.ts` and `board.ts`; items marked *(assumed)* are draft
values to confirm in playtesting. This describes **rules version 5** (`RULES_VERSION`).

## Goal
Beat the wizard, then open his chest with the 3 correct keys out of 7. First to do it wins.
If everyone else leaves the game (3 missed turns in a row), the last player wins.

## Setup (randomized from the game seed)
- Combination: 3 of keys 1–7.
- 14 rooms, every one guarded: 10 by a monster, 4 by a trap *(assumed)*. What a room holds is
  yours only once its guard is beaten.
- Every room holds one item, dealt by tier: a fixed number per game from each tier (default 8
  common, 4 uncommon, 2 rare; `itemsPerGame`). A tier deals from a shuffle of its items, so an
  uncommon or rare item only repeats once all the others in its tier are out.
- The 7 keys are spread over 7 of the 14 rooms separately from the items, so a room can hold an
  item and a key.
- R11–R14 sit alongside the first ten rooms rather than further on, so the shortest walk to the
  maze is unchanged. R13 (off R3) and R14 (off R8) are dead-end side rooms.
- Maze: 16 tiles (2 cross, 5 T, 3 straight, 4 corner, 2 dead end) dealt into a 4×4 grid; the deal
  is checked to be crossable.
- Who goes first: drawn at random in online games (`firstPlayer: "random"`, drawn after the rest
  of the setup), then turns go round in seat order from that player. The engine default is the
  first seat (`"seat1"`), which older stored games rely on; the local test board offers both.

## Characters
Starting stats (defaults; per-game overrides via `config.archetypes`):

| Archetype | Skill | Stamina | Luck | Resting | Also |
|---|---|---|---|---|---|
| Warrior | 9 | 14 | 1 | +4 Stamina | |
| Survivor | 8 | 20 | 2 | +6 Stamina (`restBonus` 2) | |
| Lucky | 8 | 14 | 5 | +4 Stamina and +2 Luck, never above starting Luck (`luckOnRest` 2) | +1 to every movement roll (`moveBonus` 1); one free Luck token in every fight, spent before their own and not kept (`fightLuck` 1) |

Luck is spent in combat and on traps (see below), so the Lucky earn it back by resting. A Potion
of Luck can still take anyone above their starting Luck. Rules v5 tuned these with `npm run sim`
so the Warrior edges the Lucky in a straight match-up (about 53:47) without dominating it.

## A turn
Before rolling you may **use items** (free, any number). Then, instead of rolling you may
**rest** (+4 Stamina, plus your archetype's rest bonus), **attack** a player on your square, or (in the maze)
**re-turn** a tile.

1. **Roll** 1d6 (server-side).
2. **Move** up to that many squares. Entering a new location ends the move.
3. **Resolve** what's there: a room's guard (until it is beaten), the wizard (lair), dropped
   keys, and optionally attack a player on the square you moved to.

## Rooms
- **Monster:** fight it (see Combat). Win and you take the room's item and key. Flee and it keeps
  its wounds; the next visitor fights what is left of it.
- **Trap:** roll 2d6. At or under your Skill, you disarm it and take the loot. With auto-luck on, a
  failed roll is tried once more for a Luck token. Still over, it springs:
  you lose its damage (1–3) and are thrown back to the square you came from. It stays armed.
- A room's loot is secret until its guard is beaten (a Scroll of Seeing shows it to the reader).

## Items
Items you hold are public, like keys. They are not dropped when you are defeated.

Single-use items are used before rolling, for free (your turn goes on).

| Tier | Item | Effect |
|---|---|---|
| Common | Provisions | Single use: +4 Stamina. |
| Uncommon | Potion of Skill | Single use: +1 Skill. |
| Uncommon | Potion of Luck | Single use: +2 Luck (can go above your starting Luck). |
| Uncommon | Scroll of Seeing | Single use, on an unrevealed room: you alone see its guard and loot. |
| Uncommon | Amulet of Return | The next time you are defeated holding keys, you keep them; the amulet crumbles. |
| Rare | Enchanted Sword +1 | +1 Skill against monsters and the wizard (not players). |
| Rare | Enchanted Sword +2 | +2 Skill against monsters and the wizard. Swords don't stack: only your best counts. |
| Rare | Shield | Each lost combat round costs 1 less Stamina (minimum 1), in every fight. |
| Rare | Boots of Speed | +1 to every movement roll. |
| Rare | Ring of Regeneration | +1 Stamina at the end of each of your turns in which you didn't fight. |

Gold is planned for when a vendor exists; until then it isn't dealt.

## Camp
A camp sits between R4 and R6/R7 (R4 → camp → R6 or R7). It has no encounter; entering it ends
your move like any location. Once you have entered it, defeats wake you at the camp instead of
the Entrance.

## Combat
One action resolves the whole fight. Each round both sides roll 2d6 + Skill; the lower loses
2 Stamina (less a shield's block). You flee automatically once below your flee threshold (default 4). With auto-luck on,
a Luck token rerolls a round you were losing. Fleeing a monster puts you back one square.
Fleeing costs 2 Stamina as you go (`fleeDamage`); if that takes you to 0 you are defeated instead.

## Player vs player
Winner takes 1 key (attacker chooses which; a winning defender takes one at random). The loser
is protected from attacks until their next turn. Keys held are public. A player who has just left
the lair is protected the same way.

## Defeat (0 Stamina)
Drop all keys where you fell (unless your Amulet of Return saves them; keys lost in the lair
or the maze land on the maze square instead, so they stay reachable), wake at the Entrance — or
the camp, once you have reached it — with half Stamina, and miss your next turn.

## Maze
- Enter from the maze square into row 1, column 0 (west side); exit from any column-3 tile that
  opens east, into the lair.
- Stepping onto a face-down tile ends your move. You **see the tile, then choose its rotation**;
  it must open toward the side you came from.
- Your tiles and rotations are private; others only see that you're in the maze.
- **Re-turn a tile** instead of rolling: the tile you're on or a revealed tile next to it (from
  the maze square: the entry tile). *Added in M1: without it, a badly turned tile could strand a
  player.*
- **You can never cut yourself off** (rules v4). While you're inside the maze, a re-turn must
  leave you a way back to the maze entrance through your own tiles. That covers the tile you
  stand on and the tiles around it. Together with the flip rule (a new tile must open toward
  where you came from), it means you can always walk back the way you came, and after fleeing
  or a defeat you can walk your own route back to where you were. From the maze square, outside
  the maze, the entry tile can still be turned any way.
- **Boxed in?** If no open path from your revealed tiles leads anywhere new, the game says so
  and suggests a tile to re-turn, or where to walk first. It uses the same planner as the bots.

## Wizard and chest
- Entering the lair starts a duel with the wizard (Skill 9, Stamina 12, tuned in rules v3), at full
  Stamina every time. Flee: back to the maze square. Lose: normal defeat.
- While in the lair you can't roll: guess the chest, rest, or leave (back to the maze square,
  wizard must be beaten again). Leaving makes you protected from attacks until your next turn
  (rules v6), so nobody can ambush you on the maze square as you come out.
- Guess: choose 3 keys you hold. Right: you win. Wrong: everyone sees the keys and how many were
  correct; you lose 3 Stamina.

## Timer
Each game has a turn length, picked when it is created: 1 hour, 12 hours, 24 hours (default) or 3
days. The clock starts when your turn starts and keeps running through every step of the turn
(rolling, moving, turning a tile); finishing early hands the turn straight to the next player.
When it runs out, the server times the turn out. A timeout appears in the public log, and a
player who flipped a maze tile gets it turned automatically. 3 missed turns in a row removes the
player and drops their keys. Bots never time out.

If no human players are left, the game is over: it ends as **abandoned**, with no winner, even
if a bot is the last player standing.
