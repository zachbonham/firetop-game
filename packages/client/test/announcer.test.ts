import { describe, expect, it } from "vitest";
import type { PlayerView } from "@firetop/engine";
import { announcement } from "../src/Announcer.js";

function view(over: Partial<PlayerView> & { lines?: string[] }): PlayerView {
  const { lines = [], ...rest } = over;
  return {
    viewerId: "a",
    currentPlayerId: "b",
    phase: "roll",
    log: lines.map((text, i) => ({ turn: i + 1, type: "move", text })),
    ...rest,
  } as unknown as PlayerView;
}

describe("screen reader announcements", () => {
  it("says nothing for the log already there when the page opens", () => {
    expect(announcement(null, view({ lines: ["Bo moved."] }))).toBeNull();
  });
  it("reads new log lines", () => {
    const before = view({ lines: ["Game started."] });
    const after = view({ lines: ["Game started.", "Bo moved.", "Bo beat the Orc."] });
    expect(announcement(before, after)).toBe("Bo moved. Bo beat the Orc.");
  });
  it("adds 'Your turn' when play comes back to you", () => {
    const before = view({ lines: ["x"] });
    const after = view({ lines: ["x", "Bo rested."], currentPlayerId: "a" });
    expect(announcement(before, after)).toBe("Bo rested. Your turn.");
  });
  it("doesn't repeat 'Your turn' during your own turn", () => {
    const before = view({ lines: ["x"], currentPlayerId: "a" });
    const after = view({ lines: ["x", "You rolled 4."], currentPlayerId: "a", phase: "move" });
    expect(announcement(before, after)).toBe("You rolled 4.");
  });
  it("stays quiet when nothing changed or the viewer changed", () => {
    const v = view({ lines: ["x"] });
    expect(announcement(v, v)).toBeNull();
    expect(announcement(v, view({ lines: ["x", "y"], viewerId: "b" }))).toBeNull();
  });
});
