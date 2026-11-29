/**
 * Pure helpers for the Pack panel: what the viewer carries, what each item is doing and
 * whether it can be used right now. The usability rules mirror the engine's useItem
 * (packages/engine/src/reducer.ts): only on your own turn, in the roll phase, before rolling;
 * provisions not at full Stamina; a scroll needs a room that is neither revealed nor peeked.
 */
import { ITEM_NAMES, USABLE_ITEMS, type ItemId, type PlayerView, type PublicPlayer } from "@firetop/engine";

export interface PackEntry {
  item: ItemId;
  name: string;
  count: number;
  /** Single-use item, used with the useItem action. */
  consumable: boolean;
  /** Works on its own while carried (swords, shield, boots, ring, amulet). */
  passive: boolean;
  /** Can be used right now (only ever true for consumables). */
  usable: boolean;
  /** Why a consumable can't be used now. */
  reason?: string;
  /** What a passive item is doing for you, or why it isn't. */
  note?: string;
  /** Short status under the slot name: "×2", "held", "worn", "not used". */
  badge: string;
  /** Verb for the Use button ("Eat", "Drink", "Read"). */
  verb?: string;
}

const VERB: Partial<Record<ItemId, string>> = {
  provisions: "Eat",
  skillPotion: "Drink",
  luckPotion: "Drink",
  scroll: "Read",
};

export function viewer(view: PlayerView): PublicPlayer | undefined {
  return view.players.find((p) => p.id === view.viewerId);
}

/** Rooms a Scroll of Seeing can look into: not revealed and not already peeked. */
export function scrollRooms(view: PlayerView): string[] {
  const peeks = view.me?.peeks ?? {};
  return Object.entries(view.rooms).filter(([id, r]) => !r.revealed && !peeks[id]).map(([id]) => id);
}

/** What a usable item does, with this game's numbers. */
export function itemEffect(view: PlayerView, item: ItemId): string {
  const it = view.config.items;
  switch (item) {
    case "provisions": return `Regain ${view.config.provisionsAmount} Stamina (up to your maximum).`;
    case "skillPotion": return `+${it.skillPotion} Skill.`;
    case "luckPotion": return `+${it.luckPotion} Luck.`;
    case "scroll": return "See what guards one unexplored room, and its treasure. Only you see it.";
    default: return "";
  }
}

function passiveNote(view: PlayerView, item: ItemId, items: readonly ItemId[]): { note: string; badge: string } {
  const it = view.config.items;
  switch (item) {
    case "sword":
      if (items.includes("greatSword")) {
        return { note: `Not used: your ${ITEM_NAMES.greatSword} is better (swords don't stack).`, badge: "not used" };
      }
      return { note: `+${it.swordSkill} Skill in fights with monsters and the Warlock (best sword only).`, badge: "held" };
    case "greatSword":
      return { note: `+${it.greatSwordSkill} Skill in fights with monsters and the Warlock (best sword only).`, badge: "held" };
    case "shield":
      return { note: `Each round you lose costs ${it.shieldBlock} less Stamina.`, badge: "held" };
    case "boots":
      return { note: `+${it.bootsMove} to every movement roll.`, badge: "worn" };
    case "ring":
      return { note: `Heals ${it.ringRegen} Stamina at the end of each turn you don't fight.`, badge: "worn" };
    case "amulet":
      return { note: "Keeps your keys the next time you are defeated, then it is used up.", badge: "worn" };
    default:
      return { note: "", badge: "held" };
  }
}

/**
 * Why the viewer can't use a consumable now, or undefined if they can.
 * `canAct` is false when the UI won't accept an action from this viewer (e.g. a local-board
 * viewer who isn't the current player).
 */
export function useBlocker(view: PlayerView, item: ItemId, canAct = true): string | undefined {
  const me = viewer(view);
  if (!me) return "Only players carry items.";
  if (view.phase === "finished") return "The game is over.";
  if (me.status !== "active") return "You have left the game.";
  if (view.currentPlayerId !== me.id || !canAct) return "Not your turn.";
  const verb = (VERB[item] ?? "use").toLowerCase();
  if (view.phase !== "roll") return `You can ${verb} before you roll, on your next turn.`;
  if (item === "provisions" && me.stamina >= me.maxStamina) return "Already at full Stamina.";
  if (item === "scroll" && scrollRooms(view).length === 0) return "Every room is already known to you.";
  return undefined;
}

/** One entry per distinct item the viewer carries: usable now, then other consumables, then passive; by name. */
export function packEntries(view: PlayerView, canAct = true): PackEntry[] {
  const me = viewer(view);
  if (!me) return [];
  const counts = new Map<ItemId, number>();
  for (const item of me.items) counts.set(item, (counts.get(item) ?? 0) + 1);
  const out: PackEntry[] = [];
  for (const [item, count] of counts) {
    const consumable = USABLE_ITEMS.includes(item);
    const name = ITEM_NAMES[item];
    if (consumable) {
      const reason = useBlocker(view, item, canAct);
      out.push({
        item, name, count, consumable, passive: false, usable: reason === undefined,
        ...(reason !== undefined ? { reason } : {}),
        badge: count > 1 ? `×${count}` : "×1",
        verb: VERB[item] ?? "Use",
      });
    } else {
      const { note, badge } = passiveNote(view, item, me.items);
      out.push({ item, name, count, consumable, passive: true, usable: false, note, badge: count > 1 ? `${badge} ×${count}` : badge });
    }
  }
  const rank = (e: PackEntry) => (e.usable ? 0 : e.consumable ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Accessible name for a slot button, e.g. "Provisions, 2, usable now". */
export function slotLabel(e: PackEntry): string {
  const state = e.usable ? "usable now" : e.passive ? (e.badge.startsWith("not used") ? "not used" : "works on its own") : "not usable now";
  return `${e.name}, ${e.count}, ${state}`;
}

/** The key ring summary, e.g. "3 keys · the chest takes 3 of the 7". */
export function keyRingText(view: PlayerView): string {
  const keys = viewer(view)?.keys.length ?? 0;
  const { comboSize, keyCount } = view.config;
  return `${keys} ${keys === 1 ? "key" : "keys"} · the chest takes ${comboSize} of the ${keyCount}`;
}
