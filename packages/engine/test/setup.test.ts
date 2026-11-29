import { describe, expect, it } from "vitest";
import { ARCHETYPES, DEFAULT_CONFIG, checkInvariants, createGame, isSolvable } from "../src/index.js";
import { newGame } from "./helpers.js";

describe("createGame", () => {
  it("is deterministic per seed", () => {
    expect(newGame(5)).toEqual(newGame(5));
    expect(newGame(5)).not.toEqual(newGame(6));
  });
  it("hides all 7 keys exactly once and picks a 3-key combination", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = newGame(seed);
      expect(checkInvariants(s)).toEqual([]);
      expect(new Set(s.combination).size).toBe(3);
      expect(s.combination.every((k) => k >= 1 && k <= 7)).toBe(true);
    }
  });
  it("always deals a crossable maze", () => {
    for (let seed = 1; seed <= 200; seed++) expect(isSolvable(newGame(seed).mazeTiles)).toBe(true);
  });
  it("guards every room and puts one item in each, a fixed number per tier", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rooms = Object.values(newGame(seed).rooms).map((r) => r.encounter);
      expect(rooms).toHaveLength(14);
      expect(rooms.filter((e) => e.kind === "monster")).toHaveLength(DEFAULT_CONFIG.roomMix.monster);
      expect(rooms.filter((e) => e.kind === "trap")).toHaveLength(DEFAULT_CONFIG.roomMix.trap);
      expect(rooms.every((e) => typeof e.item === "string")).toBe(true);
      for (const tier of ["common", "uncommon", "rare"] as const) {
        const n = rooms.filter((e) => DEFAULT_CONFIG.itemTiers[tier].includes(e.item!)).length;
        expect(n).toBe(DEFAULT_CONFIG.itemsPerGame[tier]);
      }
      // Uncommon and rare items don't repeat while their tier still has others.
      const rares = rooms.filter((e) => DEFAULT_CONFIG.itemTiers.rare.includes(e.item!)).map((e) => e.item);
      expect(new Set(rares).size).toBe(rares.length);
      expect(rooms.filter((e) => e.key !== null)).toHaveLength(7);
    }
  });
  it("spreads the keys over all kinds of room", () => {
    let trapKeys = 0;
    for (let seed = 1; seed <= 50; seed++) {
      trapKeys += Object.values(newGame(seed).rooms).filter((r) => r.encounter.kind === "trap" && r.encounter.key !== null).length;
    }
    expect(trapKeys).toBeGreaterThan(0);
  });
  it("rejects bad player counts and duplicate ids", () => {
    expect(() => createGame({ seed: 1, players: [{ id: "a", name: "A", archetype: "warrior" }] })).toThrow();
    expect(() =>
      createGame({ seed: 1, players: [{ id: "a", name: "A", archetype: "warrior" }, { id: "a", name: "B", archetype: "lucky" }] }),
    ).toThrow();
  });
  it("takes archetype stats from config overrides", () => {
    const s = createGame({
      seed: 1,
      players: [{ id: "a", name: "A", archetype: "warrior" }, { id: "b", name: "B", archetype: "lucky" }],
      config: {
        archetypes: {
          warrior: { skill: 9, stamina: 16, luck: 2 },
          survivor: { skill: 8, stamina: 20, luck: 2 },
          lucky: { skill: 7, stamina: 15, luck: 5 },
        },
      },
    });
    expect(s.players.map((p) => [p.skill, p.maxStamina, p.luck])).toEqual([[9, 16, 2], [7, 15, 5]]);
  });
  it("starts everyone at the entrance with archetype stats", () => {
    const s = newGame(1, 3);
    expect(s.players.map((p) => p.pos)).toEqual(["entrance", "entrance", "entrance"]);
    expect(s.players[0]!.skill).toBe(ARCHETYPES.warrior.skill);
    expect(s.players[1]!.maxStamina).toBe(ARCHETYPES.survivor.stamina);
    expect(s.players[2]!.luck).toBe(ARCHETYPES.lucky.luck);
  });
});

describe("who goes first", () => {
  const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, archetype: "warrior" as const }));
  it("is the first seat by default (older stored games replay unchanged)", () => {
    for (let seed = 1; seed <= 20; seed++) expect(createGame({ seed, players: players(3) }).currentIndex).toBe(0);
  });
  it("is drawn at random with firstPlayer: random, and every seat can be drawn", () => {
    const firsts = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = createGame({ seed, players: players(4), config: { firstPlayer: "random" } });
      firsts.add(s.currentIndex);
      expect(s.log.some((e) => e.text === `${s.players[s.currentIndex]!.name} was drawn to go first.`)).toBe(true);
    }
    expect([...firsts].sort()).toEqual([0, 1, 2, 3]);
  });
  it("leaves the rest of the setup as it is for the seed", () => {
    const a = createGame({ seed: 9, players: players(3) });
    const b = createGame({ seed: 9, players: players(3), config: { firstPlayer: "random" } });
    expect(b.combination).toEqual(a.combination);
    expect(b.rooms).toEqual(a.rooms);
    expect(b.mazeTiles).toEqual(a.mazeTiles);
  });
});
