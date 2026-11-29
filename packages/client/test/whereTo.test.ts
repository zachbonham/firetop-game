import { boardDistances, createGame, playerView, type GameState } from "@firetop/engine";
import { describe, expect, it } from "vitest";
import { WHERE_TO_FLAT_LIMIT, isPlace, whereToOptions } from "../src/whereTo.js";

function moving(roll: number): GameState {
  const s = createGame({ seed: 1, players: [{ id: "p1", name: "Zach", archetype: "warrior" }, { id: "p2", name: "Bo", archetype: "lucky" }] });
  s.phase = "move";
  s.pendingRoll = roll;
  return s;
}

describe("where-to list", () => {
  it("offers every move option exactly once, with distinct labels", () => {
    for (const roll of [1, 3, 6, 12]) {
      const view = playerView(moving(roll), "p1");
      const { places, more } = whereToOptions(view);
      const all = [...places, ...more];
      expect(all.map((o) => o.to).sort()).toEqual(view.me!.moveOptions.map((o) => o.to).sort());
      expect(new Set(all.map((o) => o.label)).size).toBe(all.length);
    }
  });

  it("folds path squares away only when the list is long, and keeps places first", () => {
    const view = playerView(moving(12), "p1");
    const { places, more } = whereToOptions(view);
    const total = places.length + more.length;
    expect(total).toBeGreaterThan(WHERE_TO_FLAT_LIMIT);
    expect(places.every((o) => isPlace(o.to))).toBe(true);
    expect(more.every((o) => !isPlace(o.to))).toBe(true);
    const dist = boardDistances(view.me!.pos);
    const d = places.map((o) => dist.get(o.to)!);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it("shows a short list flat", () => {
    const view = playerView(moving(1), "p1");
    const { places, more } = whereToOptions(view);
    expect(more).toEqual([]);
    expect(places.length).toBe(view.me!.moveOptions.length);
  });

  it("says who is standing on a square", () => {
    const s = moving(1);
    const view0 = playerView(s, "p1");
    const to = view0.me!.moveOptions[0]!.to;
    s.players[1]!.pos = to;
    const { places } = whereToOptions(playerView(s, "p1"));
    expect(places.find((o) => o.to === to)!.label).toMatch(/Bo is here$/);
  });
});
