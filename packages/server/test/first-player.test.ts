import { afterEach, describe, expect, it } from "vitest";
import type { PlayerView } from "@firetop/engine";
import { buildServer, type Server } from "../src/app.js";

/** New online games draw who goes first, so the creator doesn't always start. */

const servers: Server[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.app.close();
});

function start(): Server {
  const s = buildServer({ dbPath: ":memory:", sweepIntervalMs: 0, purgeIntervalMs: 0 });
  servers.push(s);
  return s;
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

async function newGame(s: Server, seed: number, seats: unknown[], config?: unknown) {
  const res = await s.app.inject({ method: "POST", url: "/api/games", payload: { seed, seats, ...(config ? { config } : {}) } });
  expect(res.statusCode).toBe(201);
  const body = res.json<{ gameId: string; seatLinks: { url: string }[] }>();
  const token = body.seatLinks[0]!.url.split("#")[1]!;
  const game = (await s.app.inject({ method: "GET", url: `/api/games/${body.gameId}`, headers: auth(token) })).json<{
    seq: number; deadline: string | null; view: PlayerView;
  }>();
  return { gameId: body.gameId, game };
}

const TWO_HUMANS = [{ name: "Ann", archetype: "warrior" }, { name: "Bo", archetype: "lucky" }];
const HUMAN_AND_BOT = [{ name: "Ann", archetype: "warrior" }, { name: "Cy", archetype: "survivor", bot: true }];

describe("who goes first", () => {
  it("is drawn for each new game, and stored with it", async () => {
    const s = start();
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const { gameId, game } = await newGame(s, seed, TWO_HUMANS);
      firsts.add(game.view.log.find((e) => e.text.endsWith("was drawn to go first."))!.text);
      expect(s.db.getGame(gameId)!.config).toEqual({ firstPlayer: "random" });
    }
    expect([...firsts].sort()).toEqual(["Ann was drawn to go first.", "Bo was drawn to go first."]);
  });
  it("can still be the first seat when the creator asks for it", async () => {
    const s = start();
    for (let seed = 1; seed <= 6; seed++) {
      const { game } = await newGame(s, seed, TWO_HUMANS, { firstPlayer: "seat1" });
      expect(game.view.currentPlayerId).toBe("p1");
    }
    const bad = await s.app.inject({ method: "POST", url: "/api/games", payload: { seats: TWO_HUMANS, config: { firstPlayer: "last" } } });
    expect(bad.statusCode).toBe(400);
  });
  it("when a bot is drawn first it plays at once and the human's turn starts with a deadline", async () => {
    const s = start();
    let botFirst = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { game } = await newGame(s, seed, HUMAN_AND_BOT);
      if (game.view.log.some((e) => e.text === "Cy was drawn to go first.")) {
        botFirst++;
        expect(game.seq).toBeGreaterThan(0);
      }
      expect(game.view.currentPlayerId).toBe("p1");
      expect(game.deadline).not.toBeNull();
    }
    expect(botFirst).toBeGreaterThan(0);
  });
});
