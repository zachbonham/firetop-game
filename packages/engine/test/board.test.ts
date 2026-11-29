import { describe, expect, it } from "vitest";
import { BOARD, CAMP, ENTRANCE, LAIR, MAZE_SQUARE, boardDistances, locationOf } from "../src/index.js";

describe("board", () => {
  it("has 18 locations", () => {
    const locs = new Set(Object.values(BOARD.squares).map((s) => s.location).filter(Boolean));
    expect(locs.size).toBe(18);
  });
  it("the new rooms don't lengthen the shortest walk to the maze", () => {
    // Same as the rules v4 board (10 rooms): 20 squares from the entrance to the maze square at best.
    expect(boardDistances("entrance").get("maze")).toBe(20);
  });
  it("side rooms are dead ends", () => {
    for (const room of ["r13", "r14"]) {
      const exits = Object.values(BOARD.squares).filter((sq) => sq.location === room)
        .flatMap((sq) => sq.neighbors.filter((n) => BOARD.squares[n]!.location !== room));
      expect(exits).toHaveLength(1);
    }
  });
  it("the camp joins r4 to r6 and r7", () => {
    const d = boardDistances(CAMP);
    expect(d.get("r4.1")).toBe(2);
    expect(d.get("r6.0")).toBe(2);
    expect(d.get("r7.0")).toBe(2);
  });
  it("links are symmetric", () => {
    for (const sq of Object.values(BOARD.squares)) {
      for (const n of sq.neighbors) expect(BOARD.squares[n]!.neighbors).toContain(sq.id);
    }
  });
  it("every room and the maze are reachable from the entrance", () => {
    const d = boardDistances(ENTRANCE);
    for (const room of BOARD.rooms) expect(d.has(`${room}.0`)).toBe(true);
    expect(d.has(MAZE_SQUARE)).toBe(true);
  });
  it("the lair is only reachable through the maze grid", () => {
    expect(boardDistances(ENTRANCE).has(LAIR)).toBe(false);
    expect(locationOf("m:0:0")).toBe("maze");
  });
});
