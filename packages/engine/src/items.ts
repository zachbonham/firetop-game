import type { Encounter, ItemId, Loot } from "./types.js";

export const ITEM_NAMES: Record<ItemId, string> = {
  provisions: "Provisions",
  skillPotion: "Potion of Skill",
  luckPotion: "Potion of Luck",
  amulet: "Amulet of Return",
  scroll: "Scroll of Seeing",
  sword: "Enchanted Sword +1",
  greatSword: "Enchanted Sword +2",
  shield: "Shield",
  boots: "Boots of Speed",
  ring: "Ring of Regeneration",
};

/** Items that take effect the moment they are found instead of being carried (none: potions are carried now). */
export const INSTANT_ITEMS: readonly ItemId[] = [];

/** Single-use items, used with the useItem action. The others work automatically. */
export const USABLE_ITEMS: readonly ItemId[] = ["provisions", "scroll", "skillPotion", "luckPotion"];

/** What a room's loot is, in words ("" for nothing). */
export function describeLoot(l: Partial<Loot>): string {
  const parts: string[] = [];
  if (l.item) parts.push(ITEM_NAMES[l.item]);
  if (l.key !== null && l.key !== undefined) parts.push(`key ${l.key}`);
  return parts.join(" and ");
}

/** Full description of a room's contents (for private scroll results and logs). */
export function describeEncounter(e: Encounter): string {
  const guard = e.kind === "monster" ? `a ${e.name} (Skill ${e.skill}, Stamina ${e.stamina})` : `a trap (-${e.damage} Stamina)`;
  const loot = describeLoot(e);
  return loot ? `${guard} guarding ${loot}` : guard;
}
