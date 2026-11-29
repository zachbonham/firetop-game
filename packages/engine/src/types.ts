export type Archetype = "warrior" | "survivor" | "lucky";

/** A board square id (e.g. "r3.1", "p:r1-r3.0") or a maze tile id ("m:<row>:<col>"). */
export type NodeId = string;

export type LocationId =
  | "entrance"
  | "r1" | "r2" | "r3" | "r4" | "r5" | "r6" | "r7" | "r8" | "r9" | "r10"
  | "r11" | "r12" | "r13" | "r14"
  | "camp"
  | "maze"
  | "lair";

/**
 * Treasure items. Potions take effect when found; the rest are carried.
 * provisions and scroll are used with the useItem action; the others work
 * automatically. Items come in tiers (config.itemTiers).
 */
export type ItemId =
  | "provisions"
  | "skillPotion" | "luckPotion" | "amulet" | "scroll"
  | "sword" | "greatSword" | "shield" | "boots" | "ring";

export type ItemTier = "common" | "uncommon" | "rare";

export type TileType = "straight" | "corner" | "tee" | "cross" | "dead";

export interface MonsterCard {
  name: string;
  skill: number;
  stamina: number;
}

export interface ArchetypeStats {
  skill: number;
  stamina: number;
  luck: number;
  /** Extra Stamina each rest restores (on top of restAmount). Default 0. */
  restBonus?: number;
  /** Luck each rest restores, never above the archetype's starting Luck. Default 0. */
  luckOnRest?: number;
  /** Added to every movement roll. Default 0. */
  moveBonus?: number;
  /** Free Luck tokens for each fight, spent before your own Luck; unused ones don't carry over. Default 0. */
  fightLuck?: number;
}

export interface GameConfig {
  /**
   * Who takes the first turn: the first seat, or one drawn at random (from the game's seed,
   * after the rest of the setup); play then goes round in seat order from them. The default
   * stays "seat1" so older stored games (whose config omits it) replay unchanged; the server
   * sets "random" for every new online game.
   */
  firstPlayer: "seat1" | "random";
  keyCount: number;
  comboSize: number;
  wizard: MonsterCard;
  restAmount: number;
  provisionsAmount: number;
  trapDamage: [number, number];
  wrongGuessDamage: number;
  combatDamage: number;
  maxMissedTurns: number;
  defaultFleeBelow: number;
  /** Stamina lost when fleeing a fight (a parting blow); it can defeat you. */
  fleeDamage: number;
  /** Starting stats per archetype (defaults to ARCHETYPES). */
  archetypes: Record<Archetype, ArchetypeStats>;
/** How many rooms a monster guards and how many a trap guards (together: every room). */
  roomMix: { monster: number; trap: number };
  /** Which items belong to each tier. */
  itemTiers: Record<ItemTier, ItemId[]>;
  /**
   * How many items of each tier go into the rooms each game (together: one per
   * room). Within a tier, items are dealt from a shuffle of the tier's list.
   */
  itemsPerGame: Record<ItemTier, number>;
  items: {
    skillPotion: number;
    luckPotion: number;
    /** Extra Skill against monsters and the wizard (not players). */
    swordSkill: number;
    greatSwordSkill: number;
    /** Damage blocked per lost combat round (a lost round still costs at least 1). */
    shieldBlock: number;
    /** Added to every movement roll. */
    bootsMove: number;
    /** Stamina regained at the start of each of your turns (never above your maximum). */
    ringRegen: number;
  };
}

export interface PlayerSettings {
  /** Flee a fight once Stamina drops below this. 0 = never flee. */
  fleeBelow: number;
  /** Spend a Luck token to reroll automatically when losing a combat round. */
  autoLuck: boolean;
}

export interface Player {
  id: string;
  name: string;
  archetype: Archetype;
  skill: number;
  stamina: number;
  maxStamina: number;
  luck: number;
  keys: number[];
  pos: NodeId;
  status: "active" | "removed";
  skipNextTurn: boolean;
  /** Protected from player attacks until the start of this player's next turn. */
  protected: boolean;
  missedTurns: number;
  wizardBeaten: boolean;
  /** Carried items (public). */
  items: ItemId[];
  /** Has entered the camp: defeats wake you there instead of at the entrance. */
  campReached: boolean;
  /** PRIVATE: rooms this player has looked into with a scroll. */
  peeks: string[];
  /** This player's private view of the maze: "row:col" -> rotation (0-3). */
  maze: Record<string, number>;
  settings: PlayerSettings;
}

/** What guards a room: beat the monster or get past the trap to take the loot. */
export type Guard =
  | { kind: "monster"; name: string; skill: number; stamina: number }
  | { kind: "trap"; damage: number };

/** What a room holds once its guard is beaten. */
export interface Loot {
  item: ItemId | null;
  key: number | null;
}

/** Every room has a guard and loot. */
export type Encounter = Guard & Loot;

export interface RoomState {
  encounter: Encounter;
  revealed: boolean;
  cleared: boolean;
}

export interface ChestGuess {
  playerId: string;
  keys: number[];
  correct: number;
  turn: number;
}

export interface GameEvent {
  turn: number;
  type: string;
  text: string;
  playerId?: string;
  /** If set, only this player can see the event. */
  privateTo?: string;
  /** The room this happened in, for events from entering a room (revealed rooms are public). */
  room?: string;
}

/** roll -> move -> (orient, after flipping a maze tile) -> next player. */
export type Phase = "roll" | "move" | "orient" | "finished";

export interface PendingFlip {
  row: number;
  col: number;
  /** Side of the tile the player entered through; the chosen rotation must open here. */
  entrySide: number;
}

export interface GameState {
  version: 1;
  seed: number;
  rng: number;
  config: GameConfig;
  players: Player[];
  currentIndex: number;
  turn: number;
  phase: Phase;
  pendingRoll: number | null;
  /** Set while the current player chooses how to turn a tile they just flipped. */
  pendingFlip: PendingFlip | null;
  /** The current player has fought this turn (a monster, the wizard or a player): no Ring regeneration. */
  foughtThisTurn: boolean;
  rooms: Record<string, RoomState>;
  /** SECRET: the keys that open the chest. */
  combination: number[];
  /** SECRET: tile types in row-major order (16 tiles). */
  mazeTiles: TileType[];
  /** Keys lying on a node after a defeat. */
  dropped: Record<NodeId, number[]>;
  guesses: ChestGuess[];
  winner: string | null;
  log: GameEvent[];
}

export type Action =
  | { type: "roll" }
  | { type: "move"; to: NodeId; attack?: string; stealKey?: number }
  | { type: "orientTile"; rotation: number }
  | { type: "rest" }
  /** Attack a player on your own square, instead of rolling. */
  | { type: "attack"; target: string; stealKey?: number }
  | { type: "guessChest"; keys: number[] }
  | { type: "leaveLair" }
  /** Re-turn a maze tile you revealed: the one you stand on or one next to it. Costs your turn. */
  | { type: "rotateTile"; row: number; col: number; rotation: number }
  | { type: "setSettings"; settings: Partial<PlayerSettings> }
  /** Use a carried item (provisions, a potion, or a scroll on a room). Free: does not end your turn. */
  | { type: "useItem"; item: ItemId; room?: string }
  | { type: "timeout" };

/** Who sends an action: a player id, or the server for timeouts. */
export type Actor = string | "system";

export type ActionResult =
  | { ok: true; state: GameState }
  | { ok: false; error: string };
