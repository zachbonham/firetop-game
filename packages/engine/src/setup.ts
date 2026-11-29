import { DEFAULT_CONFIG, MONSTERS } from "./config.js";
import { BOARD, ENTRANCE } from "./board.js";
import { dealMaze } from "./maze.js";
import { Rng } from "./rng.js";
import type { Archetype, Encounter, GameConfig, GameState, ItemId, ItemTier, Player, RoomState } from "./types.js";

export interface NewPlayer {
  id: string;
  name: string;
  archetype: Archetype;
}

export interface NewGameOptions {
  seed: number;
  players: NewPlayer[];
  config?: Partial<GameConfig>;
}

type RoomKind = "monster" | "trap";

/**
 * Create a game: randomize the chest combination, each room's guard, where
 * the 7 keys are hidden, the items (dealt by tier), and the maze deal.
 * Everything is driven by `seed`.
 */
export function createGame(opts: NewGameOptions): GameState {
  if (opts.players.length < 2 || opts.players.length > 4) throw new Error("2-4 players required");
  const ids = new Set(opts.players.map((p) => p.id));
  if (ids.size !== opts.players.length) throw new Error("player ids must be unique");

  const config: GameConfig = structuredClone({ ...DEFAULT_CONFIG, ...opts.config });
  const rng = new Rng(opts.seed);

  const keys = Array.from({ length: config.keyCount }, (_, i) => i + 1);
  const combination = rng.shuffle(keys).slice(0, config.comboSize).sort((a, b) => a - b);

  const mix = config.roomMix;
  const kinds: RoomKind[] = [
    ...Array<RoomKind>(mix.monster).fill("monster"),
    ...Array<RoomKind>(mix.trap).fill("trap"),
  ];
  if (kinds.length !== BOARD.rooms.length) throw new Error(`room mix must cover all ${BOARD.rooms.length} rooms`);
  if (mix.monster > MONSTERS.length) throw new Error(`only ${MONSTERS.length} monsters to place`);
  const roomKinds = rng.shuffle(kinds);

  // Keys go to rooms of either kind, at most one per room.
  if (BOARD.rooms.length < config.keyCount) throw new Error("not enough rooms for the keys");
  const keyRoomOrder = rng.shuffle(BOARD.rooms).slice(0, config.keyCount);
  const keyByRoom = new Map<string, number>();
  rng.shuffle(keys).forEach((k, i) => keyByRoom.set(keyRoomOrder[i]!, k));

  const items = rng.shuffle(dealItems(config, rng));

  const monsters = rng.shuffle(MONSTERS);
  const rooms: Record<string, RoomState> = {};
  BOARD.rooms.forEach((room, i) => {
    const key = keyByRoom.get(room) ?? null;
    const item = items[i] ?? null;
    let encounter: Encounter;
    if (roomKinds[i] === "monster") {
      const m = monsters.pop()!;
      encounter = { kind: "monster", name: m.name, skill: m.skill, stamina: m.stamina, item, key };
    } else {
      const [lo, hi] = config.trapDamage;
      encounter = { kind: "trap", damage: lo + rng.int(hi - lo + 1), item, key };
    }
    rooms[room] = { encounter, revealed: false, cleared: false };
  });

  const mazeTiles = dealMaze(rng);

  const players: Player[] = opts.players.map((np) => {
    const stats = config.archetypes[np.archetype];
    return {
      id: np.id,
      name: np.name,
      archetype: np.archetype,
      skill: stats.skill,
      stamina: stats.stamina,
      maxStamina: stats.stamina,
      luck: stats.luck,
      keys: [],
      pos: ENTRANCE,
      status: "active",
      skipNextTurn: false,
      protected: false,
      missedTurns: 0,
      wizardBeaten: false,
      items: [],
      campReached: false,
      peeks: [],
      maze: {},
      settings: { fleeBelow: config.defaultFleeBelow, autoLuck: true },
    };
  });

  // Drawn last, so the rest of the setup is the same for a seed whoever starts.
  const first = config.firstPlayer === "random" ? rng.int(players.length) : 0;
  const startLog = [{ turn: 1, type: "start", text: `Game started with ${players.length} players.` }];
  if (config.firstPlayer === "random") {
    startLog.push({ turn: 1, type: "start", text: `${players[first]!.name} was drawn to go first.` });
  }

  return {
    version: 1,
    seed: opts.seed,
    rng: rng.state,
    config,
    players,
    currentIndex: first,
    turn: 1,
    phase: "roll",
    pendingRoll: null,
    pendingFlip: null,
    foughtThisTurn: false,
    rooms,
    combination,
    mazeTiles,
    dropped: {},
    guesses: [],
    winner: null,
    log: startLog,
  };
}

/**
 * The game's items: a fixed number from each tier (config.itemsPerGame). Each
 * tier deals from a shuffle of its list, going round again if it runs out, so
 * a tier repeats an item only once all of its items are out.
 */
export function dealItems(config: GameConfig, rng: Rng): ItemId[] {
  const out: ItemId[] = [];
  for (const tier of ["common", "uncommon", "rare"] as ItemTier[]) {
    const n = config.itemsPerGame[tier];
    const pool = config.itemTiers[tier];
    if (n > 0 && pool.length === 0) throw new Error(`no ${tier} items to deal`);
    const order = rng.shuffle(pool);
    for (let i = 0; i < n; i++) out.push(order[i % order.length]!);
  }
  if (out.length > BOARD.rooms.length) throw new Error(`${out.length} items for ${BOARD.rooms.length} rooms`);
  return out;
}
