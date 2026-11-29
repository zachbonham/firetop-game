import { boardDistances, isMazeTile, type NodeId, type PlayerView } from "@firetop/engine";
import { targetLabel } from "./describe.js";

export interface WhereToOption {
  to: NodeId;
  label: string;
}

/** Up to this many options are shown in one list; past it, the plain squares fold away. */
export const WHERE_TO_FLAT_LIMIT = 8;

/** Rooms and the single-square places (entrance, camp, maze entrance, lair). */
export function isPlace(id: NodeId): boolean {
  return !id.startsWith("p:") && !isMazeTile(id);
}

/**
 * The move phase's "Where to?" list, built from `view.me.moveOptions`. `places` are rooms and the
 * big places, `more` the path squares and maze tiles. Each group is ordered by distance along the
 * board from where the viewer stands (maze tiles by row, then column). When there are only a
 * few options, or no places at all (e.g. inside the maze), everything goes in `places`.
 * A room with more than one reachable square gets "square n" so the labels stay distinct.
 */
export function whereToOptions(view: PlayerView): { places: WhereToOption[]; more: WhereToOption[] } {
  const me = view.me;
  if (!me) return { places: [], more: [] };
  const dist = boardDistances(me.pos);
  const tileKey = (id: NodeId) => {
    const [, r, c] = id.split(":").map(Number) as [number, number, number];
    return r * 100 + c;
  };
  const order = (a: NodeId, b: NodeId) => {
    const ma = isMazeTile(a), mb = isMazeTile(b);
    if (ma !== mb) return ma ? 1 : -1;
    if (ma) return tileKey(a) - tileKey(b);
    const d = (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity);
    return d !== 0 && !Number.isNaN(d) ? d : a.localeCompare(b);
  };
  const ids = me.moveOptions.map((o) => o.to).sort(order);
  const roomOf = (id: NodeId) => (isPlace(id) && id.includes(".") ? id.split(".")[0]! : null);
  const perRoom = new Map<string, number>();
  for (const id of ids) {
    const room = roomOf(id);
    if (room) perRoom.set(room, (perRoom.get(room) ?? 0) + 1);
  }
  const opt = (to: NodeId): WhereToOption => {
    const room = roomOf(to);
    const label = targetLabel(view, to);
    if (!room || (perRoom.get(room) ?? 0) < 2) return { to, label };
    const sq = Number(to.split(".")[1]) + 1;
    // Put the square number after the room name, before "Bo is here".
    const dot = label.indexOf(". ");
    return { to, label: dot < 0 ? `${label}, square ${sq}` : `${label.slice(0, dot)}, square ${sq}${label.slice(dot)}` };
  };
  const all = ids.map(opt);
  const places = all.filter((o) => isPlace(o.to));
  if (all.length <= WHERE_TO_FLAT_LIMIT || places.length === 0) return { places: all, more: [] };
  return { places, more: all.filter((o) => !isPlace(o.to)) };
}
