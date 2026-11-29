import { LAIR, MAZE_SQUARE, createGame, playerView, type GameState } from "@firetop/engine";
import { describe, expect, it } from "vitest";
import { defaultJournalFilter, journal, nextObjective, objectives, roomKnowledge } from "../src/objectives.js";

function game(fn?: (s: GameState) => void): GameState {
  const s = createGame({ seed: 1, players: [{ id: "p1", name: "Zach", archetype: "warrior" }, { id: "p2", name: "Bo", archetype: "lucky" }] });
  fn?.(s);
  return s;
}
const me = (s: GameState) => s.players[0]!;
const statuses = (s: GameState) => objectives(playerView(s, "p1")).map((o) => `${o.id}:${o.status}`);

describe("quest objectives", () => {
  it("starts with keys as the current objective", () => {
    const s = game();
    expect(statuses(s)).toEqual(["keys:current", "maze:todo", "warlock:todo", "chest:todo"]);
    const keys = objectives(playerView(s, "p1"))[0]!;
    expect(keys.progress).toBe("0 of 3");
    expect(nextObjective(playerView(s, "p1"))).toBe("Next: find 3 more keys");
  });

  it("asks for keys even inside the maze (the chest needs them)", () => {
    const s = game((s) => { me(s).keys = [1]; me(s).pos = "m:1:2"; });
    const v = playerView(s, "p1");
    expect(statuses(s)[0]).toBe("keys:current");
    expect(objectives(v)[1]!.progress).toBe("column 3 of 4");
    expect(nextObjective(v)).toBe("Next: find 2 more keys");
  });

  it("moves on to the maze once you hold enough keys", () => {
    const s = game((s) => { me(s).keys = [1, 2, 3]; me(s).pos = MAZE_SQUARE; });
    expect(statuses(s)).toEqual(["keys:done", "maze:current", "warlock:todo", "chest:todo"]);
    expect(nextObjective(playerView(s, "p1"))).toBe("Next: cross the maze (at the entrance)");
  });

  it("names the Warlock's stats when the maze is crossed", () => {
    const s = game((s) => { me(s).keys = [1, 2, 3]; me(s).pos = LAIR; me(s).wizardBeaten = false; });
    expect(statuses(s)).toEqual(["keys:done", "maze:done", "warlock:current", "chest:todo"]);
    expect(nextObjective(playerView(s, "p1"))).toBe("Next: beat the Warlock (Skill 9, Stamina 12)");
  });

  it("ends at the chest, then reports the win", () => {
    const s = game((s) => { me(s).keys = [1, 2, 3]; me(s).pos = LAIR; me(s).wizardBeaten = true; });
    expect(statuses(s)).toEqual(["keys:done", "maze:done", "warlock:done", "chest:current"]);
    expect(nextObjective(playerView(s, "p1"))).toBe("Next: open the chest");
    s.winner = "p1";
    s.phase = "finished";
    expect(nextObjective(playerView(s, "p1"))).toBe("You opened the chest and won!");
    expect(nextObjective(playerView(s, "p2"))).toBe("Game over: Zach won.");
    expect(statuses(s).every((x) => x.endsWith(":done"))).toBe(true);
  });

  it("has nothing for a spectator", () => {
    const v = playerView(game(), null);
    expect(objectives(v)).toEqual([]);
    expect(nextObjective(v)).toMatch(/^Watching/);
  });
});

describe("rooms and journal", () => {
  it("lists every room, marking scroll peeks as private", () => {
    const s = game((s) => { s.rooms.r1!.revealed = true; s.rooms.r1!.cleared = true; me(s).peeks = ["r2"]; });
    const rooms = roomKnowledge(playerView(s, "p1"));
    expect(rooms).toHaveLength(14);
    expect(rooms[0]!.state).toBe("cleared");
    expect(rooms[1]!.state).toBe("peeked");
    expect(rooms[2]!.state).toBe("unknown");
    expect(roomKnowledge(playerView(s, "p2"))[1]!.state).toBe("unknown");
  });

  it("filters the journal newest first", () => {
    const s = game((s) => {
      s.turn = 3;
      s.log = [
        { turn: 1, type: "move", text: "Zach moved.", playerId: "p1" },
        { turn: 1, type: "flip", text: "secret", playerId: "p1", privateTo: "p1" },
        { turn: 2, type: "move", text: "Bo moved.", playerId: "p2" },
      ];
    });
    const v = playerView(s, "p1");
    expect(journal(v, "all").map((e) => e.turn)).toEqual([2, 1, 1]);
    expect(journal(v, "mine").map((e) => e.text)).toEqual(["secret", "Zach moved."]);
    expect(journal(playerView(s, "p2"), "mine").map((e) => e.text)).toEqual(["Bo moved."]);
    expect(journal(v, "since").map((e) => e.text)).toEqual(["Bo moved."]);
    expect(defaultJournalFilter(v)).toBe("since");
    expect(defaultJournalFilter(playerView(game(), "p1"))).toBe("all");
  });
});
