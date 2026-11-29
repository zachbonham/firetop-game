import type { Archetype, ArchetypeStats, GameConfig, ItemId, ItemTier, MonsterCard, TileType } from "./types.js";

/**
 * Bump whenever a change makes an old action log replay differently (rules,
 * setup randomization, board). Saved games record it and refuse to load under
 * another version.
 *   1: M1/M2 rules.
 *   2: no empty rooms, keys separate from treasure items, carried items, camp.
 *   3: balance pass: Warlock 9/12, Warrior Skill 9, Survivor and Lucky rest
 *      abilities, fleeing costs Stamina, keys lost in the lair or maze drop
 *      at the maze entrance.
 *   4: re-turning a maze tile can't cut you off from the maze entrance.
 *   5: every room is guarded (monster or trap) and holds an item, dealt by
 *      tier; keys are spread over the rooms separately; traps must be
 *      disarmed (a Luck token buys a second try); new rare items; 14 rooms
 *      (4 more, alongside the old ones); Lucky moves 1 further and gets a
 *      free Luck token in every fight.
 *   6: leaving the lair makes you protected until your next turn, so nobody can
 *      ambush you at the maze entrance.
 */
export const RULES_VERSION: number = 6;

/**
 * Tuned with `npm run sim` / `npm run diag`. Rules v5 (200 games): Warrior
 * beats Lucky about 53:47 (Warrior should edge a straight fight, not dominate
 * it) and Lucky edges Survivor about 53:47.
 *   warrior: best fighter.
 *   survivor: deep Stamina and rests heal more.
 *   lucky: rerolls lost rounds, rests win Luck back, moves 1 further, and
 *          gets a free Luck token in every fight.
 */
export const ARCHETYPES: Record<Archetype, ArchetypeStats> = {
  warrior: { skill: 9, stamina: 14, luck: 1 },
  survivor: { skill: 8, stamina: 20, luck: 2, restBonus: 2 },
  lucky: { skill: 8, stamina: 14, luck: 5, luckOnRest: 2, moveBonus: 1, fightLuck: 1 },
};

export const MONSTERS: readonly MonsterCard[] = [
  { name: "Goblin", skill: 5, stamina: 5 },
  { name: "Giant Rat", skill: 5, stamina: 4 },
  { name: "Orc", skill: 6, stamina: 6 },
  { name: "Skeleton", skill: 6, stamina: 6 },
  { name: "Zombie", skill: 6, stamina: 7 },
  { name: "Giant Spider", skill: 7, stamina: 8 },
  { name: "Ogre", skill: 8, stamina: 9 },
  { name: "Troll", skill: 8, stamina: 10 },
  { name: "Wolf", skill: 6, stamina: 5 },
  { name: "Hobgoblin", skill: 7, stamina: 6 },
];

export const ITEM_TIERS: Record<ItemTier, ItemId[]> = {
  common: ["provisions"],
  uncommon: ["amulet", "scroll", "skillPotion", "luckPotion"],
  rare: ["sword", "greatSword", "shield", "boots", "ring"],
};

/** How many of each maze tile go into the 16-tile deal. */
export const MAZE_DEAL: Record<TileType, number> = {
  cross: 2,
  tee: 5,
  straight: 3,
  corner: 4,
  dead: 2,
};

export const DEFAULT_CONFIG: GameConfig = {
  firstPlayer: "seat1",
  keyCount: 7,
  comboSize: 3,
  wizard: { name: "The Warlock", skill: 9, stamina: 12 },
  restAmount: 4,
  provisionsAmount: 4,
  trapDamage: [1, 3],
  wrongGuessDamage: 3,
  combatDamage: 2,
  maxMissedTurns: 3,
  defaultFleeBelow: 4,
  fleeDamage: 2,
  archetypes: ARCHETYPES,
  /** Guards for the 14 rooms. The keys are spread over the rooms separately. */
  roomMix: { monster: 10, trap: 4 },
  itemTiers: ITEM_TIERS,
  itemsPerGame: { common: 8, uncommon: 4, rare: 2 },
  items: { skillPotion: 1, luckPotion: 2, swordSkill: 1, greatSwordSkill: 2, shieldBlock: 1, bootsMove: 1, ringRegen: 1 },
};
