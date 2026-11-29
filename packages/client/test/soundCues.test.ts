import { describe, expect, it } from "vitest";
import { applyAction, createGame, playerView, type GameEvent, type PlayerView, type PublicPlayer } from "@firetop/engine";
import { cardCue, gameTrack, mergeCues, soundCues, MAX_CUES } from "../src/soundCues.js";

function player(id: string, over: Partial<PublicPlayer> = {}): PublicPlayer {
  return {
    id, name: id.toUpperCase(), archetype: "warrior", skill: 10, stamina: 20, maxStamina: 20, luck: 9, keys: [],
    pos: "entrance", inMaze: false, status: "active", skipNextTurn: false, protected: false, wizardBeaten: false,
    items: [], campReached: false, ...over,
  };
}

/** A two-player view for viewer "a" (opponent "b"); only the fields soundCues reads matter. */
function view(over: Partial<PlayerView> & { events?: Partial<GameEvent>[]; self?: Partial<PublicPlayer> } = {}): PlayerView {
  const { events = [], self, ...rest } = over;
  return {
    viewerId: "a",
    currentPlayerId: "a",
    turn: 1,
    phase: "roll",
    winner: null,
    players: [player("a", self), player("b")],
    rooms: {},
    log: events.map((e) => ({ turn: 1, type: "move", text: "", ...e })),
    ...rest,
  } as unknown as PlayerView;
}

const start: Partial<GameEvent> = { turn: 1, type: "start", text: "A was drawn to go first." };

describe("sound cues", () => {
  it("are silent on the first load, whatever the log holds", () => {
    expect(soundCues(null, view({ events: [start, { type: "roll" }, { type: "combat", room: "r1" }] }))).toEqual([]);
  });

  it("give your own moves full cues", () => {
    const before = view({ events: [start] });
    const rolled = view({ events: [start, { type: "roll", playerId: "a" }], phase: "move" });
    expect(soundCues(before, rolled)).toEqual(["dice"]);

    const moved = view({
      events: [start, { type: "roll", playerId: "a" }, { type: "move", playerId: "a" }, { type: "combat", playerId: "a", room: "r1" }, { type: "treasure", playerId: "a", room: "r1" }],
      rooms: { r1: { revealed: true, cleared: true } },
      currentPlayerId: "b", turn: 2,
    });
    expect(soundCues(rolled, moved)).toEqual(["step", "door", "growl", "hit"]);
  });

  it("hear a sprung trap, a disarmed one, a lost fight and a fall", () => {
    const before = view({ events: [start], phase: "move" });
    const sprung = view({ events: [start, { type: "trap", playerId: "a", room: "r2" }], rooms: { r2: { revealed: true, cleared: false } } });
    expect(soundCues(before, sprung)).toContain("trap");
    const disarmed = view({ events: [start, { type: "trap", playerId: "a", room: "r2" }], rooms: { r2: { revealed: true, cleared: true } } });
    expect(soundCues(before, disarmed)).toContain("disarm");
    const fell = view({
      events: [start, { type: "combat", playerId: "a", room: "r3" }, { type: "defeat", playerId: "a" }],
      rooms: { r3: { revealed: true, cleared: false } },
    });
    expect(soundCues(before, fell)).toEqual(["door", "growl", "hurt", "fall"]);
  });

  it("tell potions, provisions and spent Luck apart", () => {
    const before = view({ events: [start] });
    expect(soundCues(before, view({ events: [start, { type: "item", playerId: "a", text: "A drank a Potion of Skill (+2 Skill)." }] }))).toEqual(["potion"]);
    expect(soundCues(before, view({ events: [start, { type: "item", playerId: "a", text: "A ate provisions (+4 Stamina)." }] }))).toEqual(["eat"]);
    const lucky = view({ events: [start, { type: "trap", playerId: "a", room: "r2" }], rooms: { r2: { revealed: true, cleared: true } }, self: {luck: 8 } });
    expect(soundCues(before, lucky)).toEqual(["disarm", "luck"]);
  });

  it("make at most one soft cue for other players' catch-up", () => {
    const before = view({ events: [start], currentPlayerId: "b", turn: 2 });
    const lots = Array.from({ length: 30 }, (_, i): Partial<GameEvent> => ({ turn: 2 + i, type: i % 2 ? "combat" : "roll", playerId: "b", room: "r1" }));
    const after = view({ events: [start, ...lots], currentPlayerId: "b", turn: 32, rooms: { r1: { revealed: true, cleared: true } } });
    expect(soundCues(before, after)).toEqual(["otherMove"]);
  });

  it("chime when play comes back to you, instead of the catch-up cue", () => {
    const before = view({ events: [start], currentPlayerId: "b", turn: 2 });
    const after = view({ events: [start, { turn: 2, type: "rest", playerId: "b" }], currentPlayerId: "a", turn: 3 });
    expect(soundCues(before, after)).toEqual(["yourTurn"]);
    // Not again during your own turn.
    const rolled = view({ events: [start, { turn: 2, type: "rest", playerId: "b" }, { turn: 3, type: "roll", playerId: "a" }], currentPlayerId: "a", turn: 3, phase: "move" });
    expect(soundCues(after, rolled)).toEqual(["dice"]);
    // But yes when it went round to you again (the others skipped).
    const round = view({ events: [start, { turn: 1, type: "move", playerId: "a" }, { turn: 2, type: "skip", playerId: "b" }], currentPlayerId: "a", turn: 3 });
    expect(soundCues(view({ events: [start] }), round)).toEqual(["step", "yourTurn"]);
  });

  it("play the win cue when you win and the game-over cue when someone else does", () => {
    const before = view({ events: [start] });
    const won = view({ events: [start, { type: "win", playerId: "a" }], phase: "finished", winner: "a" });
    expect(soundCues(before, won)).toEqual(["win"]);
    const other = view({ events: [start], currentPlayerId: "b", turn: 2 });
    const lost = view({ events: [start, { turn: 2, type: "win", playerId: "b" }], phase: "finished", winner: "b", currentPlayerId: "b", turn: 2 });
    expect(soundCues(other, lost)).toEqual(["gameOver"]);
  });

  it("play loss cues when you fall on someone else's turn, are removed, or the game is abandoned", () => {
    const before = view({ events: [start], currentPlayerId: "b", turn: 2 });
    const knocked = view({ events: [start, { turn: 2, type: "pvp", playerId: "b" }, { turn: 2, type: "defeat", playerId: "a" }], currentPlayerId: "b", turn: 2 });
    expect(soundCues(before, knocked)).toEqual(["fall"]);
    const removed = view({ events: [start, { turn: 2, type: "timeout", playerId: "a" }, { turn: 2, type: "removed", playerId: "a" }], currentPlayerId: "b", turn: 3, self: {status: "removed" } });
    expect(soundCues(before, removed)).toEqual(["loss"]);
    expect(soundCues(before, before, { wasAbandoned: false, abandoned: true })).toEqual(["loss"]);
    expect(soundCues(before, before, { wasAbandoned: true, abandoned: true })).toEqual([]);
  });

  it("stay quiet on no change, a viewer change (hot-seat) or an undo", () => {
    const v = view({ events: [start, { type: "roll", playerId: "a" }] });
    expect(soundCues(v, v)).toEqual([]);
    expect(soundCues(v, view({ events: [start, { type: "roll" }, { type: "move" }], viewerId: "b" }))).toEqual([]);
    expect(soundCues(v, view({ events: [start] }))).toEqual([]);
  });

  it(`never make more than ${MAX_CUES} cues, keeping the important ones`, () => {
    const before = view({ events: [start] });
    const busy = view({
      events: [start, { type: "roll", playerId: "a" }, { type: "move", playerId: "a" }, { type: "combat", playerId: "a", room: "r1" }, { type: "treasure", playerId: "a" }, { type: "win", playerId: "a" }],
      rooms: { r1: { revealed: true, cleared: true } }, phase: "finished", winner: "a",
    });
    const cues = soundCues(before, busy);
    expect(cues.length).toBe(MAX_CUES);
    expect(cues).toContain("win");
  });

  it("merge hot-seat viewers without repeats, dropping the soft cue when others play", () => {
    expect(mergeCues([["dice"], ["otherMove"]])).toEqual(["dice"]);
    expect(mergeCues([["otherMove"], ["otherMove"]])).toEqual(["otherMove"]);
    expect(mergeCues([["step", "yourTurn"], ["yourTurn"]])).toEqual(["step", "yourTurn"]);
  });

  it("pick the tenser music in the maze and the lair", () => {
    expect(gameTrack(null)).toBe("game");
    expect(gameTrack(view())).toBe("game");
    expect(gameTrack(view({ self: {inMaze: true } }))).toBe("tense");
    expect(gameTrack(view({ self: {pos: "lair" } }))).toBe("tense");
  });

  it("give hand-opened cards a sound by tone", () => {
    expect(cardCue("monster")).toBe("growl");
    expect(cardCue("trap")).toBe("card");
  });

  it("work on real engine views", () => {
    const g = createGame({ seed: 7, players: [{ id: "p1", name: "Ann", archetype: "warrior" }, { id: "p2", name: "Bo", archetype: "lucky" }] });
    const first = g.players[g.currentIndex]!.id;
    const r = applyAction(g, first, { type: "roll" });
    if (!r.ok) throw new Error(r.error);
    expect(soundCues(playerView(g, first), playerView(r.state, first))).toEqual(["dice"]);
    const other = first === "p1" ? "p2" : "p1";
    expect(soundCues(playerView(g, other), playerView(r.state, other))).toEqual(["otherMove"]);
  });
});
