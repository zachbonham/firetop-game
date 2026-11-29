import { applyAction, createGame, playerView, type GameState, type ItemId } from "@firetop/engine";
import { describe, expect, it } from "vitest";
import { keyRingText, packEntries, scrollRooms, slotLabel, useBlocker } from "../src/packItems.js";

function game(items: ItemId[], keys: number[] = []): GameState {
  const s = createGame({ seed: 1, players: [{ id: "p1", name: "Zach", archetype: "warrior" }, { id: "p2", name: "Bo", archetype: "lucky" }] });
  const p = s.players[0]!;
  p.items = [...items];
  p.keys = [...keys];
  p.stamina = p.maxStamina - 5;
  return s;
}

describe("pack entries", () => {
  it("is empty with no items", () => {
    expect(packEntries(playerView(game([]), "p1"))).toEqual([]);
  });

  it("groups duplicates, puts usable first, then other consumables, then passive, by name", () => {
    const s = game(["sword", "provisions", "boots", "provisions", "scroll", "luckPotion"]);
    s.players[0]!.stamina = s.players[0]!.maxStamina;
    const e = packEntries(playerView(s, "p1"));
    expect(e.map((x) => x.item)).toEqual(["luckPotion", "scroll", "provisions", "boots", "sword"]);
    const prov = e.find((x) => x.item === "provisions")!;
    expect(prov).toMatchObject({ count: 2, usable: false, reason: "Already at full Stamina." });
    expect(slotLabel(prov)).toBe("Provisions, 2, not usable now");
    expect(slotLabel(e[0]!)).toBe("Potion of Luck, 1, usable now");
  });

  it("agrees with the engine on every usable item in the roll phase", () => {
    const s = game(["provisions", "skillPotion", "luckPotion", "scroll"]);
    const view = playerView(s, "p1");
    for (const e of packEntries(view)) {
      expect(e.usable).toBe(true);
      const room = e.item === "scroll" ? scrollRooms(view)[0] : undefined;
      const r = applyAction(s, "p1", { type: "useItem", item: e.item, ...(room ? { room } : {}) });
      expect(r.ok).toBe(true);
    }
  });

  it("gives reasons: not your turn, after rolling, game over, can't act", () => {
    const s = game(["provisions"]);
    s.players[1]!.items = ["provisions"];
    expect(useBlocker(playerView(s, "p2"), "provisions")).toBe("Not your turn.");
    expect(useBlocker(playerView(s, "p1"), "provisions", false)).toBe("Not your turn.");
    s.phase = "move";
    expect(useBlocker(playerView(s, "p1"), "provisions")).toBe("You can eat before you roll, on your next turn.");
    expect(applyAction(s, "p1", { type: "useItem", item: "provisions" }).ok).toBe(false);
    s.phase = "finished";
    expect(useBlocker(playerView(s, "p1"), "provisions")).toBe("The game is over.");
    expect(useBlocker(playerView(s, null), "provisions")).toBe("Only players carry items.");
  });

  it("a scroll needs an unexplored, un-peeked room", () => {
    const s = game(["scroll"]);
    for (const r of Object.values(s.rooms)) r.revealed = true;
    const view = playerView(s, "p1");
    expect(scrollRooms(view)).toEqual([]);
    expect(packEntries(view)[0]).toMatchObject({ usable: false, reason: "Every room is already known to you." });
  });

  it("passive items say what they do; the weaker sword says it isn't used", () => {
    const e = packEntries(playerView(game(["sword", "greatSword", "shield"]), "p1"));
    expect(e.every((x) => x.passive && !x.usable)).toBe(true);
    expect(e.find((x) => x.item === "sword")!.note).toMatch(/^Not used/);
    expect(e.find((x) => x.item === "greatSword")!.note).toMatch(/\+2 Skill/);
    expect(e.find((x) => x.item === "shield")!.note).toMatch(/1 less Stamina/);
    const solo = packEntries(playerView(game(["sword"]), "p1"))[0]!;
    expect(solo.note).toMatch(/\+1 Skill/);
  });
});

describe("key ring", () => {
  it("counts keys against the chest combination", () => {
    const s = game([], [3, 5]);
    const { comboSize, keyCount } = s.config;
    expect(keyRingText(playerView(s, "p1"))).toBe(`2 keys · the chest takes ${comboSize} of the ${keyCount}`);
    expect(keyRingText(playerView(game([], [4]), "p1"))).toMatch(/^1 key ·/);
  });
});
