import {
  LAIR, MAZE_SIZE, MAZE_SQUARE, ROOM_IDS, candidateCombos, isMazeTile,
  type GameEvent, type PlayerView, type PublicPlayer,
} from "@firetop/engine";
import { sinceMyLastTurn } from "./Cards.js";
import { encounterLabel } from "./describe.js";

/**
 * The quest tracker (docs/ui-system.md 5.3), derived from the engine's rules:
 * - The chest needs exactly `comboSize` different keys you hold, tried from the lair
 *   with the Warlock beaten, instead of rolling.
 * - The maze has no key gate: anyone can enter it. Reaching the lair starts the duel at
 *   once; winning leaves you in the lair with `wizardBeaten`. Fleeing, falling or leaving
 *   the lair clears `wizardBeaten`, so "maze" and "warlock" have to be done again.
 * - Falling drops every key you hold (unless the Amulet saves them), so "keys" can undo.
 * Keys come first: beating the Warlock without enough keys leaves you nothing to try.
 */
export interface Objective {
  id: "keys" | "maze" | "warlock" | "chest";
  label: string;
  status: "done" | "current" | "todo";
  progress?: string;
}

function viewer(view: PlayerView): PublicPlayer | undefined {
  return view.viewerId === null ? undefined : view.players.find((p) => p.id === view.viewerId);
}

function myPos(view: PlayerView, me: PublicPlayer): string {
  return view.me?.pos ?? me.pos;
}

function wizardName(view: PlayerView): string {
  return view.config.wizard.name.replace(/^The /, "the ");
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "column 2 of 4" inside the maze grid, "at the entrance" on the maze square. */
function mazeProgress(pos: string): string | undefined {
  if (pos === LAIR) return "in the lair";
  if (pos === MAZE_SQUARE) return "at the entrance";
  if (isMazeTile(pos)) {
    const col = Number(pos.split(":")[2]);
    if (Number.isFinite(col)) return `column ${col + 1} of ${MAZE_SIZE}`;
  }
  return undefined;
}

/** Combinations still possible (given the public guesses) made only of keys you hold. */
export function combosYouCanTry(view: PlayerView): number[][] {
  const me = viewer(view);
  if (!me) return [];
  return candidateCombos(view.config.keyCount, view.config.comboSize, view.guesses)
    .filter((c) => c.every((k) => me.keys.includes(k)));
}

export function objectives(view: PlayerView): Objective[] {
  const me = viewer(view);
  if (!me) return [];
  const { comboSize } = view.config;
  const w = view.config.wizard;
  const pos = myPos(view, me);
  const won = view.winner === me.id;

  const done = {
    keys: won || me.keys.length >= comboSize,
    maze: won || pos === LAIR,
    warlock: won || (pos === LAIR && me.wizardBeaten),
    chest: won,
  };
  const order = ["keys", "maze", "warlock", "chest"] as const;
  const over = view.phase === "finished" || me.status === "removed";
  const current = over ? undefined : order.find((id) => !done[id]);
  const status = (id: Objective["id"]): Objective["status"] =>
    done[id] ? "done" : id === current ? "current" : "todo";

  const tryable = combosYouCanTry(view).length;
  const maze = mazeProgress(pos);
  return [
    { id: "keys", label: "Gather keys", status: status("keys"), progress: `${me.keys.length} of ${comboSize}` },
    { id: "maze", label: "Cross the maze to the lair", status: status("maze"), ...(maze ? { progress: maze } : {}) },
    { id: "warlock", label: `Beat ${wizardName(view)}`, status: status("warlock"), progress: `Skill ${w.skill} · Stamina ${w.stamina}` },
    {
      id: "chest", label: "Open the chest", status: status("chest"),
      progress: done.keys && !won ? `pick ${comboSize} keys · ${plural(tryable, "combination")} to try` : `pick ${comboSize} keys`,
    },
  ];
}

export function nextObjective(view: PlayerView): string {
  const me = viewer(view);
  const winner = view.winner ? view.players.find((p) => p.id === view.winner) : undefined;
  if (view.phase === "finished") {
    if (me && winner?.id === me.id) return "You opened the chest and won!";
    return winner ? `Game over: ${winner.name} won.` : "Game over.";
  }
  if (!me) return "Watching: first to beat the Warlock and open the chest wins.";
  if (me.status === "removed") return "You left the game.";
  const cur = objectives(view).find((o) => o.status === "current");
  const w = view.config.wizard;
  switch (cur?.id) {
    case "keys": {
      const need = view.config.comboSize - me.keys.length;
      return `Next: find ${plural(need, "more key")}`;
    }
    case "maze": {
      const p = mazeProgress(myPos(view, me));
      return p && p !== "in the lair" ? `Next: cross the maze (${p})` : "Next: cross the maze";
    }
    case "warlock":
      return `Next: beat ${wizardName(view)} (Skill ${w.skill}, Stamina ${w.stamina})`;
    default:
      return "Next: open the chest";
  }
}

/** What the viewer knows about one room. */
export interface RoomKnowledge {
  id: string;
  /** unknown: face down; peeked: only the viewer saw it (scroll); revealed: guard known; cleared: beaten. */
  state: "unknown" | "peeked" | "revealed" | "cleared";
  text: string;
}

export function roomKnowledge(view: PlayerView): RoomKnowledge[] {
  return ROOM_IDS.map((id) => {
    const r = view.rooms[id];
    const peek = view.me?.peeks[id];
    if (r?.revealed && r.encounter) {
      return { id, state: r.cleared ? "cleared" : "revealed", text: encounterLabel(r.encounter) };
    }
    if (peek) return { id, state: "peeked", text: encounterLabel(peek) };
    return { id, state: "unknown", text: "unexplored" };
  });
}

export type JournalFilter = "since" | "mine" | "all";
export const JOURNAL_CAP = 200;

export function journal(view: PlayerView, filter: JournalFilter): GameEvent[] {
  const events = filter === "since" ? sinceMyLastTurn(view)
    : filter === "mine" ? view.log.filter((e) => view.viewerId !== null && (e.playerId === view.viewerId || e.privateTo === view.viewerId))
    : view.log;
  return events.slice(-JOURNAL_CAP).reverse();
}

export function defaultJournalFilter(view: PlayerView): JournalFilter {
  return sinceMyLastTurn(view).length > 0 ? "since" : "all";
}
