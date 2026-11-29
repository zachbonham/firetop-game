import { createContext } from "react";
import {
  E, N, S, W, describeLoot, isMazeTile,
  type Encounter, type NodeId, type PeekedEncounter, type PublicEncounter,
} from "@firetop/engine";

const COLORS = ["#e4572e", "#2e9fd6", "#6bb33f", "#e9a81c"];

export function seatColor(idx: number): string {
  return COLORS[idx % COLORS.length]!;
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
