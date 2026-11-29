import { LAIR, type GameEvent, type PlayerView } from "@firetop/engine";

/**
 * Which sounds a change in the game should make (docs/audio.md). Pure, so it can be tested
 * without Web Audio; audio.ts turns the names into sound. Built from the same log events that
 * drive the cards (Cards.tsx cardsBetween) and the screen-reader announcer (Announcer.tsx), and
 * like them it works from PlayerViews only, so online and the local board share it.
 *
 * Every sound has a visual equivalent: the log, the cards, the banners and the top bar.
 */
export const CUES = [
  // Your own moves
  "dice", "step", "door", "growl", "hit", "hurt", "trap", "disarm", "pickup", "potion", "eat",
  "scroll", "tile", "luck", "rest", "camp", "lock", "fall",
  // Other players, turns and the end of the game
  "otherMove", "yourTurn", "win", "gameOver", "loss",
  // UI: card popups opened by hand, lobby pages, the test button
  "card", "uiClick", "uiCreate", "uiSeat", "uiStart",
] as const;
export type Cue = (typeof CUES)[number];

export type MusicTrack = "lobby" | "game" | "tense";

/** At most this many cues for one change, so a busy turn stays short. */
export const MAX_CUES = 4;

export interface CueOptions {
  /** The online game was abandoned (no humans left) before / after this change. */
  wasAbandoned?: boolean;
  abandoned?: boolean;
}

/**
 * The cues for going from `before` to `after` (the same viewer's views). Nothing on the first
 * view (page load), when the viewer changes (hot-seat) or the log shrinks (undo, new game).
 * The viewer's own turn gets full cues; everyone else's moves since then make at most one soft
 * "otherMove", except what happened to the viewer (falling, being removed).
 */
export function soundCues(before: PlayerView | null, after: PlayerView, opts: CueOptions = {}): Cue[] {
  if (!before || before.viewerId !== after.viewerId || after.viewerId === null) return [];
  if (after.log.length < before.log.length) return [];
  const me = after.viewerId;
  const fresh = after.log.slice(before.log.length);
  const wasMyTurn = before.currentPlayerId === me && before.phase !== "finished";
  const isOwn = (e: GameEvent) => wasMyTurn && e.turn === before.turn;
  const own = fresh.filter(isOwn);
  const others = fresh.filter((e) => !isOwn(e));
  const cues: Cue[] = [];
  const add = (c: Cue) => { if (!cues.includes(c)) cues.push(c); };

  ownCues(before, after, own, add);
  // A tile turned after a flip makes no log line: the orient phase just ends.
  if (wasMyTurn && before.phase === "orient" && after.phase !== "orient") add("tile");

  // What other players did to you; the rest of their moves are a single soft cue.
  const mineIn = (type: string) => others.some((e) => e.type === type && e.playerId === me);
  if (mineIn("removed")) add("loss");
  else if (mineIn("defeat")) add("fall");
  const othersMoved = others.length > 0;

  // The end of the game.
  const ended = after.phase === "finished" && before.phase !== "finished";
  if (ended && after.winner === me) add("win");
  else if (ended && after.winner) add("gameOver");
  else if ((ended && !after.winner) || (opts.abandoned && !opts.wasAbandoned)) add("loss");

  // Play comes back to you (also after others skipped and it went round to you again).
  const myTurn = after.currentPlayerId === me && after.phase !== "finished" && !opts.abandoned;
  const meNow = after.players.find((p) => p.id === me);
  if (myTurn && meNow?.status === "active" && (!wasMyTurn || after.turn !== before.turn)) add("yourTurn");

  // Other players' moves: one soft cue for the whole catch-up, and only if nothing else plays.
  if (cues.length === 0 && othersMoved) add("otherMove");
  return limit(cues);
}

const IMPORTANT = new Set<Cue>(["win", "gameOver", "loss", "fall", "yourTurn"]);

/** At most MAX_CUES, keeping the ending and turn sounds when a turn makes too many. */
function limit(cues: Cue[]): Cue[] {
  if (cues.length <= MAX_CUES) return cues;
  const important = cues.filter((c) => IMPORTANT.has(c));
  return [...cues.filter((c) => !IMPORTANT.has(c)).slice(0, MAX_CUES - important.length), ...important];
}

function ownCues(before: PlayerView, after: PlayerView, own: GameEvent[], add: (c: Cue) => void) {
  const me = after.viewerId!;
  const was = before.players.find((p) => p.id === me);
  const now = after.players.find((p) => p.id === me);
  for (const e of own) {
    // Another player's fall during your duel is your win; your own fall is "fall".
    if (e.playerId !== undefined && e.playerId !== me && e.type !== "defeat") continue;
    switch (e.type) {
      case "roll": add("dice"); break;
      case "move":
      case "leaveLair": add("step"); break;
      case "flip":
      case "rotate": add("tile"); break;
      case "rest": add("rest"); break;
      case "camp": add("camp"); break;
      case "combat":
        if (e.room && after.rooms[e.room] && !before.rooms[e.room]?.revealed) add("door");
        add("growl");
        add(e.room && after.rooms[e.room]?.cleared ? "hit" : "hurt");
        break;
      case "wizard":
        add("growl");
        add(now?.wizardBeaten ? "hit" : "hurt");
        break;
      case "pvp":
        // The loser is marked protected after a duel.
        add(now?.protected && !was?.protected ? "hurt" : "hit");
        break;
      case "trap":
        if (e.room && after.rooms[e.room]?.cleared) add("disarm");
        else add("trap");
        break;
      case "treasure":
      case "pickup": add("pickup"); break;
      case "item":
        if (/\bate\b/.test(e.text)) add("eat");
        else if (/\bdrank\b/.test(e.text)) add("potion");
        else if (/\bscroll\b/.test(e.text)) add("scroll");
        break;
      case "guess": add("lock"); break;
      case "defeat": if (e.playerId === me) add("fall"); break;
      case "removed": if (e.playerId === me) add("loss"); break;
    }
  }
  // Luck spent in a fight or on a trap (the potion of Luck adds, it doesn't spend).
  if (was && now && now.luck < was.luck && own.length > 0) add("luck");
}

/** Cues from several viewers' changes at once (the hot-seat board), without repeats. */
export function mergeCues(lists: Cue[][]): Cue[] {
  const out: Cue[] = [];
  for (const list of lists) for (const c of list) if (!out.includes(c)) out.push(c);
  // The soft cue for others' moves is only for when nothing else plays.
  const cues = out.length > 1 ? out.filter((c) => c !== "otherMove") : out;
  // Many viewers can't make a long turn noisier than one.
  return limit(cues);
}

/** The game music for a view: tenser while the viewer is in the maze or the lair. */
export function gameTrack(view: PlayerView | null | undefined): MusicTrack {
  const me = view?.players.find((p) => p.id === view.viewerId);
  return me && (me.inMaze || me.pos === LAIR) ? "tense" : "game";
}

/** A short sound for a card opened by hand (a room on the board), by the card's tone. */
export function cardCue(tone: string): Cue {
  return tone === "monster" ? "growl" : "card";
}
