import { describe, expect, it } from "vitest";
import { ARCHETYPES, DEFAULT_CONFIG, E, N, S, W, applyAction, botAction, checkInvariants, createGame, mazeHint, openings, playerView, reachable, type GameState } from "../src/index.js";
import { act, newGame, patch, removeKey } from "./helpers.js";

const inMove = (s: GameState, roll: number) => patch(s, (x) => { x.phase = "move"; x.pendingRoll = roll; });

describe("turns", () => {
  it("only the current player may act", () => {
    const s = newGame();
    expect(applyAction(s, "p2", { type: "roll" })).toMatchObject({ ok: false, error: "not your turn" });
    expect(applyAction(s, "system", { type: "roll" }).ok).toBe(false);
  });
  it("never mutates the input state", () => {
    const s = newGame();
    const before = structuredClone(s);
    act(s, "p1", { type: "roll" });
    expect(s).toEqual(before);
  });
  it("roll then move passes the turn", () => {
    let s = act(newGame(), "p1", { type: "roll" });
    expect(s.phase).toBe("move");
    const to = [...reachable(s, s.players[0]!, s.pendingRoll!).keys()][0]!;
    s = act(s, "p1", { type: "move", to });
    expect(s.players[s.currentIndex]!.id).toBe("p2");
    expect(s.phase).toBe("roll");
  });
  it("replays identically from seed + actions", () => {
    const run = () => {
      let s = newGame(9);
      for (let i = 0; i < 6; i++) {
        const id = s.players[s.currentIndex]!.id;
        s = act(s, id, { type: "roll" });
        const to = [...reachable(s, s.players[s.currentIndex]!, s.pendingRoll!).keys()][0]!;
        s = act(s, id, { type: "move", to });
      }
      return s;
    };
    expect(run()).toEqual(run());
  });
});

describe("movement", () => {
  it("entering a location ends the move", () => {
    const s = newGame();
    const p = s.players[0]!;
    const opts = reachable(s, p, 6);
    // entrance -> r1 path is 2 squares, so r1.0 is reached at 3 and r1.1 is not reachable this move.
    expect(opts.get("r1.0")?.dist).toBe(3);
    expect(opts.has("r1.1")).toBe(false);
  });
  it("moving within a room does not stop you", () => {
    const s = patch(newGame(), (x) => { x.players[0]!.pos = "r3.0"; });
    const opts = reachable(s, s.players[0]!, 3);
    expect(opts.get("r3.2")?.dist).toBe(2);
    expect(opts.has("p:r3-r6.0")).toBe(true);
  });
  it("rejects a square you can't reach", () => {
    const s = inMove(newGame(), 1);
    expect(applyAction(s, "p1", { type: "move", to: "lair" }).ok).toBe(false);
  });
});

describe("encounters", () => {
  const enterRoom = (encounter: GameState["rooms"][string]["encounter"], tweak?: (s: GameState) => void) => {
    let s = patch(newGame(), (x) => {
      tweak?.(x);
      x.rooms.r1!.encounter = encounter;
      x.players[0]!.pos = "p:entrance-r1.1";
    });
    s = inMove(s, 1);
    return act(s, "p1", { type: "move", to: "r1.0" });
  };

  const rat = { kind: "monster", name: "Rat", skill: 1, stamina: 1 } as const;
  const sure = (x: GameState) => { x.players[0]!.settings.fleeBelow = 0; };
  it("beating a room's guard gives you its item and key, and clears the room", () => {
    const s = enterRoom({ ...rat, item: "shield", key: 4 }, (x) => { removeKey(x, 4); sure(x); });
    expect(s.players[0]!.keys).toContain(4);
    expect(s.players[0]!.items).toEqual(["shield"]);
    expect(s.rooms.r1!.cleared).toBe(true);
  });
  it("loot stays hidden from everyone until the guard is beaten", () => {
    const dragon = { kind: "monster", name: "Dragon", skill: 30, stamina: 50, item: "ring", key: null } as const;
    const s = enterRoom(dragon, (x) => { x.players[0]!.settings.fleeBelow = 10; });
    expect(s.rooms.r1!.revealed).toBe(true);
    expect(s.rooms.r1!.cleared).toBe(false);
    expect(s.players[0]!.items).toEqual([]);
    for (const id of ["p1", "p2"]) expect(JSON.stringify(playerView(s, id).rooms.r1)).not.toContain("ring");
    const won = enterRoom({ ...rat, item: "ring", key: null }, sure);
    expect(playerView(won, "p2").rooms.r1!.encounter).toMatchObject({ item: "ring" });
  });
  it("potions are carried and drunk later (free)", () => {
    const s = enterRoom({ ...rat, item: "luckPotion", key: null }, sure);
    expect(s.players[0]!.items).toEqual(["luckPotion"]);
    const t = patch(s, (x) => { x.currentIndex = 0; x.phase = "roll"; });
    const drunk = act(t, "p1", { type: "useItem", item: "luckPotion" });
    expect(drunk.players[0]!.luck).toBe(t.players[0]!.luck + 2);
    expect(drunk.players[0]!.items).toEqual([]);
  });
  it("a trap you fail to disarm springs and throws you back; disarm it to get past", () => {
    let sprung = 0, disarmed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let s = patch(newGame(seed), (x) => {
        x.rooms.r1!.encounter = { kind: "trap", damage: 3, item: "provisions", key: null };
        x.players[0]!.pos = "p:entrance-r1.1";
        x.players[0]!.skill = 7;
      });
      s = act(inMove(s, 1), "p1", { type: "move", to: "r1.0" });
      const p = s.players[0]!;
      if (s.rooms.r1!.cleared) {
        disarmed++;
        expect(p.stamina).toBe(14);
        expect(p.items).toEqual(["provisions"]);
      } else {
        sprung++;
        expect(p.stamina).toBe(11);
        expect(p.pos).toBe("p:entrance-r1.1");
        expect(p.items).toEqual([]);
      }
    }
    expect(sprung).toBeGreaterThan(0);
    expect(disarmed).toBeGreaterThan(0);
  });
  it("Luck buys a second try at a trap, only when the first one fails", () => {
    const tries = (luck: number, autoLuck: boolean) => {
      let cleared = 0, spent = 0;
      for (let seed = 1; seed <= 80; seed++) {
        let s = patch(newGame(seed), (x) => {
          x.rooms.r1!.encounter = { kind: "trap", damage: 1, item: null, key: null };
          x.players[0]!.pos = "p:entrance-r1.1";
          x.players[0]!.skill = 6;
          x.players[0]!.luck = luck;
          x.players[0]!.settings.autoLuck = autoLuck;
        });
        s = act(inMove(s, 1), "p1", { type: "move", to: "r1.0" });
        if (s.rooms.r1!.cleared) cleared++;
        spent += luck - s.players[0]!.luck;
      }
      return { cleared, spent };
    };
    const none = tries(0, true), off = tries(3, false), lucky = tries(3, true);
    expect(off.spent).toBe(0);
    expect(off.cleared).toBe(none.cleared);
    expect(lucky.cleared).toBeGreaterThan(none.cleared);
    // At most one token per attempt, and only on a failed first roll.
    expect(lucky.spent).toBeLessThanOrEqual(80);
    expect(lucky.spent).toBe(80 - none.cleared);
  });
  it("fleeing costs Stamina, and can finish you off", () => {
    const dragon = { kind: "monster", name: "Dragon", skill: 30, stamina: 50, item: null, key: null } as const;
    const fled = enterRoom(dragon, (x) => { x.players[0]!.stamina = 3; x.players[0]!.settings.fleeBelow = 4; });
    expect(fled.players[0]!.stamina).toBe(3 - DEFAULT_CONFIG.fleeDamage);
    expect(fled.players[0]!.pos).toBe("p:entrance-r1.1");
    const fell = enterRoom(dragon, (x) => { x.players[0]!.stamina = DEFAULT_CONFIG.fleeDamage; x.players[0]!.settings.fleeBelow = 4; });
    expect(fell.players[0]!.pos).toBe("entrance");
    expect(fell.players[0]!.skipNextTurn).toBe(true);
  });
  it("a hopeless fight makes you flee back one square", () => {
    const s = enterRoom({ kind: "monster", name: "Dragon", skill: 30, stamina: 50, item: null, key: null }, (x) => {
      x.players[0]!.settings.fleeBelow = 10;
    });
    expect(s.players[0]!.pos).toBe("p:entrance-r1.1");
    expect(s.rooms.r1!.revealed).toBe(true);
    expect(s.rooms.r1!.cleared).toBe(false);
  });
  it("losing a fight drops your keys, sends you to the entrance and skips a turn", () => {
    const s = enterRoom({ kind: "monster", name: "Dragon", skill: 30, stamina: 50, item: null, key: null }, (x) => {
      x.players[0]!.settings.fleeBelow = 0;
      x.players[0]!.settings.autoLuck = false;
      removeKey(x, 2);
      x.players[0]!.keys = [2];
    });
    const p = s.players[0]!;
    expect(p.pos).toBe("entrance");
    expect(p.keys).toEqual([]);
    expect(s.dropped["r1.0"]).toEqual([2]);
    expect(p.skipNextTurn).toBe(true);
    expect(p.stamina).toBe(7);
  });
  it("rest restores Stamina up to the maximum", () => {
    const s = act(patch(newGame(), (x) => { x.players[0]!.stamina = 12; }), "p1", { type: "rest" });
    expect(s.players[0]!.stamina).toBe(14);
  });
  it("Survivors heal more when they rest", () => {
    const s = act(patch(newGame(), (x) => { x.currentIndex = 1; x.players[1]!.stamina = 10; }), "p2", { type: "rest" });
    expect(s.players[1]!.stamina).toBe(10 + DEFAULT_CONFIG.restAmount + ARCHETYPES.survivor.restBonus!);
  });
  it("the Lucky win Luck back when they rest, up to their starting Luck", () => {
    const rest = (luck: number) =>
      act(patch(newGame(1, 3), (x) => { x.currentIndex = 2; x.players[2]!.luck = luck; }), "p3", { type: "rest" }).players[2]!.luck;
    const start = ARCHETYPES.lucky.luck;
    expect(rest(0)).toBe(Math.min(start, ARCHETYPES.lucky.luckOnRest!));
    expect(rest(start - 1)).toBe(start);
    expect(rest(start + 2)).toBe(start + 2); // a Potion of Luck can take you above it
  });
});

describe("maze", () => {
  it("flipping a tile ends the move and asks for a rotation", () => {
    let s = patch(newGame(), (x) => { x.players[0]!.pos = "maze"; });
    s = inMove(s, 3);
    const opts = reachable(s, s.players[0]!, 3);
    expect(opts.get("m:1:0")).toMatchObject({ flip: true, entrySide: W });
    s = act(s, "p1", { type: "move", to: "m:1:0" });
    expect(s.phase).toBe("orient");
    const view = playerView(s, "p1");
    expect(view.me!.pendingFlip).toMatchObject({ row: 1, col: 0, entrySide: W });
    const type = view.me!.pendingFlip!.type;
    const bad = [0, 1, 2, 3].find((r) => !(openings(type, r) & W));
    if (bad !== undefined) expect(applyAction(s, "p1", { type: "orientTile", rotation: bad }).ok).toBe(false);
    const good = [0, 1, 2, 3].find((r) => openings(type, r) & W)!;
    s = act(s, "p1", { type: "orientTile", rotation: good });
    expect(s.players[0]!.maze["1:0"]).toBe(good);
    expect(s.players[s.currentIndex]!.id).toBe("p2");
  });
  it("views are private: other players see neither your tiles nor your position", () => {
    const s = patch(newGame(), (x) => {
      x.players[0]!.pos = "m:1:0";
      x.players[0]!.maze = { "1:0": 0 };
    });
    const v = playerView(s, "p2");
    expect(v.players[0]!.pos).toBe("maze:hidden");
    expect(v.players[0]!.inMaze).toBe(true);
    expect(v.me!.maze).toEqual([]);
    expect(playerView(s, "p1").me!.maze).toHaveLength(1);
  });
  it("you can re-turn your own tile or an adjacent revealed tile, not a far one", () => {
    const s = patch(newGame(), (x) => {
      x.mazeTiles[1 * 4 + 0] = "cross"; // open to the maze square, so the player is connected
      x.players[0]!.pos = "m:1:0";
      x.players[0]!.maze = { "1:0": 0, "1:1": 0, "3:3": 0 };
    });
    expect(applyAction(s, "p1", { type: "rotateTile", row: 1, col: 1, rotation: 2 }).ok).toBe(true);
    expect(applyAction(s, "p1", { type: "rotateTile", row: 3, col: 3, rotation: 2 }).ok).toBe(false);
    expect(applyAction(s, "p1", { type: "rotateTile", row: 0, col: 0, rotation: 2 }).ok).toBe(false);
  });
  // Zach's production game: entry (1,0) cross, (1,1) tee, (1,2) corner turned west-north, standing on (0,2), a corner.
  const zach = () => patch(newGame(), (x) => {
    for (const [r, c, t] of [[1, 0, "cross"], [1, 1, "tee"], [1, 2, "corner"], [0, 2, "corner"]] as const) x.mazeTiles[r * 4 + c] = t;
    x.players[0]!.maze = { "1:0": 0, "1:1": 3 /* W|N|E */, "1:2": 3 /* W|N */, "0:2": 2 /* S|W */ };
    x.players[0]!.pos = "m:0:2";
  });
  it("a re-turn can't cut you off from the maze entrance", () => {
    expect(openings("corner", 3)).toBe(W | N);
    // North-east opens toward the lair but closes the way back south: refused.
    const cut = applyAction(zach(), "p1", { type: "rotateTile", row: 0, col: 2, rotation: 0 });
    expect(cut).toMatchObject({ ok: false });
    expect(!cut.ok && cut.error).toContain("cut you off");
    // South-east keeps the way back and opens the way on: allowed.
    expect(openings("corner", 1)).toBe(E | S);
    expect(applyAction(zach(), "p1", { type: "rotateTile", row: 0, col: 2, rotation: 1 }).ok).toBe(true);
  });
  it("nor can re-turning a tile behind you", () => {
    // Standing on (0,2), turning (1,2) so it no longer opens north cuts the route back.
    expect(applyAction(zach(), "p1", { type: "rotateTile", row: 1, col: 2, rotation: 1 }).ok).toBe(false);
  });
  it("from the maze square the entry tile can be turned any way (you aren't inside)", () => {
    const s = patch(zach(), (x) => { x.players[0]!.pos = "maze"; });
    for (const rotation of [0, 1, 2, 3]) expect(applyAction(s, "p1", { type: "rotateTile", row: 1, col: 0, rotation }).ok).toBe(true);
  });
  it("Zach's boxed-in maze from production: a hint is offered and the bot gets out without cutting itself off", () => {
    let s = patch(newGame(), (x) => {
      x.mazeTiles = "cross,corner,corner,straight,cross,tee,corner,tee,straight,corner,dead,tee,tee,dead,tee,straight".split(",") as typeof x.mazeTiles;
      x.players[0]!.maze = { "1:0": 0, "1:1": 3, "1:2": 2, "2:2": 0, "0:1": 1, "0:2": 2, "2:0": 0, "3:0": 0, "3:1": 3, "0:0": 0 };
      x.players[0]!.pos = "m:2:0";
      x.combination = [1, 2, 3];
      for (const k of [1, 2, 3, 4, 5, 6, 7]) removeKey(x, k);
      x.players[0]!.keys = [1, 2, 3, 4, 5, 6, 7]; // so the bot wants the lair
    });
    expect(mazeHint(playerView(s, "p1"))).not.toBeNull();
    for (let i = 0; i < 400 && s.players[0]!.pos !== "lair" && s.phase !== "finished"; i++) {
      const actor = s.players[s.currentIndex]!.id;
      s = act(s, actor, botAction(playerView(s, actor)));
      expect(checkInvariants(s).filter((e) => e.includes("cut off"))).toEqual([]);
    }
    expect(s.players[0]!.pos === "lair" || s.winner === "p1").toBe(true);
  });
  it("crossing the east edge reaches the lair and starts the duel", () => {
    let s = patch(newGame(), (x) => {
      x.mazeTiles[1 * 4 + 3] = "straight";
      x.players[0]!.pos = "m:1:3";
      x.players[0]!.maze = { "1:3": 1 }; // straight turned once = E|W
      x.players[0]!.skill = 30;
    });
    expect(openings("straight", 1)).toBe(E | W);
    s = inMove(s, 1);
    s = act(s, "p1", { type: "move", to: "lair" });
    expect(s.players[0]!.pos).toBe("lair");
    expect(s.players[0]!.wizardBeaten).toBe(true);
    void N; void S;
  });
});

describe("the chest", () => {
  const atChest = (keys: number[]) =>
    patch(newGame(), (x) => {
      x.players[0]!.pos = "lair";
      x.players[0]!.wizardBeaten = true;
      x.players[0]!.keys = keys;
    });

  it("the right 3 keys win", () => {
    const base = newGame();
    const s = act(atChest([...base.combination]), "p1", { type: "guessChest", keys: [...base.combination] });
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("p1");
  });
  it("a wrong guess is public, reports the count and costs 3 Stamina", () => {
    const base = newGame();
    const wrong = [1, 2, 3, 4, 5, 6, 7].filter((k) => !base.combination.includes(k)).slice(0, 2);
    const guess = [base.combination[0]!, ...wrong];
    const s = act(atChest(guess), "p1", { type: "guessChest", keys: guess });
    expect(s.guesses).toEqual([{ playerId: "p1", keys: [...guess].sort((a, b) => a - b), correct: 1, turn: 1 }]);
    expect(s.players[0]!.stamina).toBe(11);
    expect(playerView(s, "p2").guesses).toHaveLength(1);
  });
  it("needs the wizard beaten and keys you actually hold", () => {
    const s = patch(atChest([1, 2, 3]), (x) => { x.players[0]!.wizardBeaten = false; });
    expect(applyAction(s, "p1", { type: "guessChest", keys: [1, 2, 3] }).ok).toBe(false);
    expect(applyAction(atChest([1, 2]), "p1", { type: "guessChest", keys: [1, 2, 3] }).ok).toBe(false);
  });
  it("you can't roll while in the lair", () => {
    expect(applyAction(atChest([]), "p1", { type: "roll" }).ok).toBe(false);
  });
  it("leaving the lair keeps your keys and protects you until your next turn", () => {
    const start = patch(atChest([1, 2]), (x) => { x.players[1]!.pos = "maze"; });
    let s = act(start, "p1", { type: "leaveLair" });
    expect(s.players[0]!.pos).toBe("maze");
    expect(s.players[0]!.keys).toEqual([1, 2]);
    expect(s.players[0]!.protected).toBe(true);
    // The player waiting at the maze entrance can't ambush them...
    expect(applyAction(s, "p2", { type: "attack", target: "p1" }).ok).toBe(false);
    // ...and the protection ends when their own turn comes round again.
    s = act(s, "p2", { type: "rest" });
    expect(s.players[0]!.protected).toBe(false);
  });
});

describe("player vs player", () => {
  const sharing = () =>
    patch(newGame(), (x) => {
      x.players[0]!.pos = "r1.0";
      x.players[1]!.pos = "r1.0";
      x.players[0]!.skill = 40;
      x.players[1]!.keys = [5];
      x.players[1]!.settings.fleeBelow = 0;
      removeKey(x, 5);
    });

  it("the winner takes one key and the loser is protected", () => {
    const s = act(sharing(), "p1", { type: "attack", target: "p2", stealKey: 5 });
    expect(s.players[0]!.keys).toEqual([5]);
    expect(s.players[1]!.keys).toEqual([]);
  });
  it("the winner takes the key they chose, not a random one", () => {
    for (const want of [2, 5, 7]) {
      const s0 = patch(sharing(), (x) => { x.players[1]!.keys = [2, 5, 7]; removeKey(x, 2); removeKey(x, 7); });
      const s = act(s0, "p1", { type: "attack", target: "p2", stealKey: want });
      expect(s.players[0]!.keys).toEqual([want]);
      // (a loser who falls drops the rest of their keys, so only the winner is checked)
    }
  });
  it("move & attack also takes the chosen key", () => {
    for (const want of [2, 5, 7]) {
      let s = patch(sharing(), (x) => {
        x.players[0]!.pos = "entrance";
        x.players[1]!.keys = [2, 5, 7];
        removeKey(x, 2); removeKey(x, 7);
      });
      s = patch(s, (x) => { x.phase = "move"; x.pendingRoll = 1; });
      const to = playerView(s, "p1").me!.moveOptions.find((o) => o.to !== "entrance")!.to;
      s = patch(s, (x) => { x.players[1]!.pos = to; });
      s = act(s, "p1", { type: "move", to, attack: "p2", stealKey: want });
      expect(s.players[0]!.keys).toEqual([want]);
    }
  });
  it("a protected player can't be attacked", () => {
    const s = patch(sharing(), (x) => { x.players[1]!.protected = true; });
    expect(applyAction(s, "p1", { type: "attack", target: "p2" }).ok).toBe(false);
  });
});

describe("timer", () => {
  it("a timeout skips the turn and three in a row remove the player", () => {
    let s = newGame(1, 3);
    for (let round = 0; round < 3; round++) {
      s = act(s, "system", { type: "timeout" }); // p1 times out
      s = act(s, "p2", { type: "rest" });
      s = act(s, "p3", { type: "rest" });
    }
    expect(s.players[0]!.status).toBe("removed");
  });
  it("the last player left wins", () => {
    let s = newGame(1, 2);
    s = act(s, "system", { type: "timeout" });
    s = act(s, "p2", { type: "rest" });
    s = act(s, "system", { type: "timeout" });
    s = act(s, "p2", { type: "rest" });
    s = act(s, "system", { type: "timeout" });
    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("p2");
  });
  it("a timeout during orient turns the flipped tile automatically", () => {
    let s = patch(newGame(), (x) => { x.players[0]!.pos = "maze"; });
    s = inMove(s, 1);
    s = act(s, "p1", { type: "move", to: "m:1:0" });
    s = act(s, "system", { type: "timeout" });
    expect(s.players[0]!.maze["1:0"]).toBeDefined();
    expect(s.phase).toBe("roll");
  });
  it("only the server can send a timeout", () => {
    expect(applyAction(newGame(), "p1", { type: "timeout" }).ok).toBe(false);
  });
});

describe("items", () => {
  const holding = (items: GameState["players"][number]["items"], tweak?: (s: GameState) => void) =>
    patch(newGame(), (x) => {
      x.players[0]!.items = [...items];
      tweak?.(x);
    });

  it("provisions are a free action: they heal and the turn goes on", () => {
    const s = act(holding(["provisions"], (x) => { x.players[0]!.stamina = 5; }), "p1", { type: "useItem", item: "provisions" });
    expect(s.players[0]!.stamina).toBe(9);
    expect(s.players[0]!.items).toEqual([]);
    expect(s.currentIndex).toBe(0);
    expect(s.phase).toBe("roll");
  });
  it("items can't be used after rolling, twice, or if they work automatically", () => {
    const s = holding(["provisions", "sword"], (x) => { x.players[0]!.stamina = 5; });
    expect(applyAction(s, "p1", { type: "useItem", item: "ring" }).ok).toBe(false);
    expect(applyAction(inMove(s, 3), "p1", { type: "useItem", item: "provisions" }).ok).toBe(false);
    expect(applyAction(s, "p1", { type: "useItem", item: "sword" }).ok).toBe(false);
    expect(applyAction(s, "p1", { type: "useItem", item: "scroll" }).ok).toBe(false);
    expect(applyAction(holding(["provisions"]), "p1", { type: "useItem", item: "provisions" }).ok).toBe(false);
  });
  it("a scroll shows one room's contents to the reader only", () => {
    const s = act(holding(["scroll"]), "p1", { type: "useItem", item: "scroll", room: "r5" });
    expect(s.rooms.r5!.revealed).toBe(false);
    expect(playerView(s, "p1").me!.peeks.r5).toBeDefined();
    expect(playerView(s, "p2").me!.peeks.r5).toBeUndefined();
    expect(JSON.stringify(playerView(s, "p2"))).not.toContain("The scroll shows");
    expect(applyAction(patch(s, (x) => { x.players[0]!.items = ["scroll"]; }), "p1", { type: "useItem", item: "scroll", room: "r5" }).ok).toBe(false);
  });
  it("the sword helps against monsters", () => {
    // Skill 10 + sword 1 vs an equal Skill-11 monster across many seeds: the sword should win more often.
    const wins = (items: GameState["players"][number]["items"]) => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        let s = patch(newGame(seed), (x) => {
          x.players[0]!.items = [...items];
          x.players[0]!.settings.fleeBelow = 0;
          x.players[0]!.settings.autoLuck = false;
          x.rooms.r1!.encounter = { kind: "monster", name: "Duelist", skill: 11, stamina: 14, item: null, key: null };
          x.players[0]!.pos = "p:entrance-r1.1";
        });
        s = act(inMove(s, 1), "p1", { type: "move", to: "r1.0" });
        if (s.rooms.r1!.cleared) n++;
      }
      return n;
    };
    expect(wins(["sword"])).toBeGreaterThan(wins([]));
    expect(wins(["greatSword"])).toBeGreaterThan(wins(["sword"]));
    // Swords don't stack: the +2 alone is as good as both.
    expect(wins(["sword", "greatSword"])).toBe(wins(["greatSword"]));
  });
  it("Boots of Speed add to every movement roll", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const plain = act(newGame(seed), "p1", { type: "roll" }).pendingRoll!;
      const booted = act(patch(newGame(seed), (x) => { x.players[0]!.items = ["boots"]; }), "p1", { type: "roll" }).pendingRoll!;
      expect(booted).toBe(plain + DEFAULT_CONFIG.items.bootsMove);
    }
  });
  it("the Ring heals at the end of a turn you didn't fight in", () => {
    const rested = act(holding(["ring"], (x) => { x.players[0]!.stamina = 5; }), "p1", { type: "rest" });
    expect(rested.players[0]!.stamina).toBe(5 + 4 + DEFAULT_CONFIG.items.ringRegen);
    const fought = act(
      holding(["ring"], (x) => {
        x.players[0]!.stamina = 5;
        x.players[0]!.settings.fleeBelow = 0;
        x.players[1]!.pos = "entrance";
      }),
      "p1",
      { type: "attack", target: "p2" },
    );
    expect(fought.foughtThisTurn).toBe(false);
    const a = fought.players[0]!;
    // No ring bonus after a fight: Stamina only went down (or the player fell and woke at half).
    expect(a.stamina === Math.ceil(a.maxStamina / 2) || a.stamina <= 5).toBe(true);
  });
  it("the amulet keeps your keys once", () => {
    const s = patch(newGame(), (x) => {
      removeKey(x, 3);
      x.players[0]!.keys = [3];
      x.players[0]!.items = ["amulet"];
      x.players[0]!.settings.fleeBelow = 0;
      x.players[0]!.settings.autoLuck = false;
      x.rooms.r1!.encounter = { kind: "monster", name: "Dragon", skill: 30, stamina: 50, item: null, key: null };
      x.players[0]!.pos = "p:entrance-r1.1";
    });
    const after = act(inMove(s, 1), "p1", { type: "move", to: "r1.0" });
    expect(after.players[0]!.keys).toEqual([3]);
    expect(after.players[0]!.items).toEqual([]);
    expect(after.dropped).toEqual({});
  });
});

describe("lair", () => {
  it("keys lost in the lair turn up at the maze entrance", () => {
    let s = patch(newGame(), (x) => {
      x.combination = [1, 2, 3];
      for (const k of [4, 5, 6]) removeKey(x, k);
      x.players[0]!.keys = [4, 5, 6];
      x.players[0]!.pos = "lair";
      x.players[0]!.wizardBeaten = true;
      x.players[0]!.stamina = 1;
    });
    s = act(s, "p1", { type: "guessChest", keys: [4, 5, 6] });
    expect(s.players[0]!.keys).toEqual([]);
    expect(s.dropped).toEqual({ maze: [4, 5, 6] });
  });
});

describe("camp", () => {
  it("entering the camp marks it, and later defeats wake you there", () => {
    let s = patch(newGame(), (x) => { x.players[0]!.pos = "p:r4-camp.0"; });
    s = act(inMove(s, 1), "p1", { type: "move", to: "camp" });
    expect(s.players[0]!.campReached).toBe(true);
    s = patch(s, (x) => {
      x.currentIndex = 0;
      x.players[0]!.settings.fleeBelow = 0;
      x.players[0]!.settings.autoLuck = false;
      x.rooms.r6!.encounter = { kind: "monster", name: "Dragon", skill: 30, stamina: 50, item: null, key: null };
      x.players[0]!.pos = "p:camp-r6.0";
    });
    s = act(inMove(s, 1), "p1", { type: "move", to: "r6.0" });
    expect(s.players[0]!.pos).toBe("camp");
    expect(s.players[0]!.skipNextTurn).toBe(true);
  });
});

describe("heroes", () => {
  const luckyGame = (seed: number, lucky: Partial<GameState["config"]["archetypes"]["lucky"]> = {}) =>
    createGame({
      seed,
      players: [{ id: "p1", name: "L", archetype: "lucky" }, { id: "p2", name: "W", archetype: "warrior" }],
      config: { archetypes: { ...DEFAULT_CONFIG.archetypes, lucky: { ...DEFAULT_CONFIG.archetypes.lucky, ...lucky } } },
    });

  it("the Lucky move 1 further", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const plain = act(luckyGame(seed, { moveBonus: 0 }), "p1", { type: "roll" }).pendingRoll!;
      expect(act(luckyGame(seed), "p1", { type: "roll" }).pendingRoll).toBe(plain + 1);
    }
  });

  it("the Lucky spend a free Luck token in each fight before their own", () => {
    // One lost round, then they flee: count fights that leave their own single token untouched.
    const kept = (fightLuck: number) => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        let s = patch(luckyGame(seed, { fightLuck }), (x) => {
          x.players[0]!.luck = 1;
          x.players[0]!.stamina = 11;
          x.players[0]!.settings.fleeBelow = 10;
          x.rooms.r1!.encounter = { kind: "monster", name: "Brute", skill: 12, stamina: 20, item: null, key: null };
          x.players[0]!.pos = "p:entrance-r1.1";
        });
        s = act(inMove(s, 1), "p1", { type: "move", to: "r1.0" });
        expect(s.players[0]!.luck).toBeLessThanOrEqual(1);
        if (s.players[0]!.luck === 1) n++;
      }
      return n;
    };
    expect(kept(1)).toBeGreaterThan(kept(0));
  });
});
