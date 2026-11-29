import { createContext } from "react";
import {
  E, N, S, W, describeLoot, isMazeTile,
  type Encounter, type NodeId, type PeekedEncounter, type PlayerView, type PublicEncounter,
} from "@firetop/engine";

/**
 * Seat colours from the Okabe–Ito set (distinct under the common colour-blindnesses), each
 * paired with a token shape so seats never depend on colour alone (WCAG 1.4.1).
 */
const COLORS = ["#e69f00", "#56b4e9", "#009e73", "#cc79a7"];
export type SeatShape = "shield" | "circle" | "diamond" | "triangle";
const SHAPES: SeatShape[] = ["shield", "circle", "diamond", "triangle"];

export function seatColor(idx: number): string {
  return COLORS[idx % COLORS.length]!;
}

export function seatShape(idx: number): SeatShape {
  return SHAPES[idx % SHAPES.length]!;
}

/**
 * Short room label: the guard, then the loot whenever the encounter carries it
 * (a cleared room, the god view, a scroll peek).
 */
export function encounterLabel(e: Encounter | PublicEncounter | PeekedEncounter): string {
  const guard = e.kind === "monster" ? `${e.name} ${e.skill}/${e.stamina}` : `Trap -${e.damage}`;
  const loot = lootLabel(e);
  return loot ? `${guard} · ${loot}` : guard;
}

/** "Shield 🔑3", "🔑3", "Shield" or "". */
export function lootLabel(e: { item?: Encounter["item"]; key?: number | null }): string {
  const item = e.item ? describeLoot({ item: e.item, key: null }) : "";
  const key = e.key !== null && e.key !== undefined ? `🔑${e.key}` : "";
  return [item, key].filter(Boolean).join(" ");
}

export function describeNode(id: NodeId): string {
  if (id === "entrance") return "Entrance";
  if (id === "camp") return "Camp";
  if (id === "maze") return "Maze square";
  if (id === "lair") return "Lair";
  if (id === "maze:hidden") return "in the maze";
  if (isMazeTile(id)) {
    const [, r, c] = id.split(":");
    return `maze tile ${r},${c}`;
  }
  if (id.startsWith("p:")) {
    const [route, i] = id.slice(2).split(".");
    return `path ${route!.replace("-", "→")} #${Number(i) + 1}`;
  }
  const [room] = id.split(".");
  return `room ${room!.toUpperCase()}`;
}

const placeName = (id: string): string =>
  id === "entrance" ? "Entrance" : id === "camp" ? "Camp" : id === "maze" ? "Maze" : id === "lair" ? "Lair" : `Room ${id.toUpperCase()}`;

/**
 * A square or tile in words, for screen readers and the "Where to?" list: where it is, what
 * the viewer knows is there, and who is standing on it. Same text on the board and the list.
 */
export function targetLabel(view: PlayerView, id: NodeId): string {
  let where: string;
  if (isMazeTile(id)) {
    const [, r, c] = id.split(":");
    const known = view.me?.maze.some((t) => `${t.row}:${t.col}` === `${r}:${c}`);
    const flip = view.me?.moveOptions.find((o) => o.to === id)?.flip;
    where = `Maze tile ${r},${c}, ${known ? "revealed" : "face down"}${flip ? " (you'll turn it over)" : ""}`;
  } else if (id.startsWith("p:")) {
    const [route, i] = id.slice(2).split(".");
    const [from, to] = route!.split("-");
    where = `Path from ${placeName(from!)} to ${placeName(to!)}, square ${Number(i) + 1}`;
  } else if (id === "maze") {
    where = "Maze entrance";
  } else if (id === "entrance" || id === "camp" || id === "lair") {
    where = placeName(id);
  } else {
    const room = id.split(".")[0]!;
    const pub = view.rooms[room];
    const peek = view.me?.peeks[room];
    const what = pub?.revealed && pub.encounter
      ? `${encounterLabel(pub.encounter)}${pub.cleared ? ", cleared" : ""}`
      : peek ? `${encounterLabel(peek)} (seen with your scroll)` : "unexplored";
    where = `${placeName(room)}: ${what}`;
  }
  const here = view.players.filter((p) => p.pos === id && p.status === "active" && p.id !== view.viewerId).map((p) => p.name);
  return here.length ? `${where}. ${here.join(" and ")} ${here.length === 1 ? "is" : "are"} here` : where;
}

/**
 * True where the maze is drawn turned a quarter (the phone's portrait board):
 * the engine's east points up the screen. Tile drawings and side names follow it.
 */
export const MazeTurned = createContext(false);

/** A tile side in words. On a turned maze the words follow the screen, not the compass. */
export function sideName(side: number, turned = false): string {
  if (turned) return side === N ? "left" : side === E ? "top" : side === S ? "right" : side === W ? "bottom" : "?";
  return side === N ? "north" : side === E ? "east" : side === S ? "south" : side === W ? "west" : "?";
}
