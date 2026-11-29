import { afterEach, describe, expect, it } from "vitest";
import { RULES_VERSION, applyAction, createGame, type GameState } from "@firetop/engine";
import { buildServer, type Server, type ServerOptions } from "../src/app.js";
import type { GameExport } from "../src/games.js";

/** "Report a problem" and the admin export used to replay a reported game. */

const servers: Server[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.app.close();
});

const ADMIN = "a".repeat(32);
const DAY = 86_400_000;
const T0 = Date.parse("2026-11-15T12:00:00.000Z");

function start(opts: Partial<ServerOptions> = {}) {
  const clock = { t: T0 };
  const s = buildServer({
    dbPath: ":memory:", sweepIntervalMs: 0, purgeIntervalMs: 0, version: "abc1234",
    now: () => new Date(clock.t).toISOString(), ...opts,
  });
  servers.push(s);
  return { s, clock };
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

async function newGame(s: Server) {
  const res = await s.app.inject({
    method: "POST", url: "/api/games",
    payload: { seed: 11, config: { firstPlayer: "seat1" }, seats: [{ name: "Ann", archetype: "warrior" }, { name: "Bo", archetype: "lucky", bot: true }] },
  });
  expect(res.statusCode).toBe(201);
  const body = res.json<{ gameId: string; seatLinks: { url: string }[] }>();
  return { gameId: body.gameId, token: body.seatLinks[0]!.url.split("#")[1]! };
}

async function report(s: Server, gameId: string, token: string, note = "I picked key 7 but got key 2", seq = 0) {
  return s.app.inject({ method: "POST", url: `/api/games/${gameId}/reports`, headers: auth(token), payload: { note, seq, client: "test" } });
}

describe("reports", () => {
  it("a seat can report a problem; others can't", async () => {
    const { s } = start();
    const { gameId, token } = await newGame(s);
    expect((await report(s, gameId, token)).statusCode).toBe(201);
    expect((await report(s, gameId, "x".repeat(43))).statusCode).toBe(401);
    expect((await s.app.inject({ method: "POST", url: `/api/games/${gameId}/reports`, payload: { note: "hi", seq: 0 } })).statusCode).toBe(401);
    expect((await report(s, "nope", token)).statusCode).toBe(404);
  });
  it("rejects empty or huge notes", async () => {
    const { s } = start();
    const { gameId, token } = await newGame(s);
    expect((await report(s, gameId, token, "")).statusCode).toBe(400);
    expect((await report(s, gameId, token, "x".repeat(2001))).statusCode).toBe(400);
  });
  it("works for a game stored under other rules (checked without replaying it)", async () => {
    const { s } = start();
    const { gameId, token } = await newGame(s);
    s.db.setRulesVersion(gameId, RULES_VERSION - 1);
    expect((await report(s, gameId, token)).statusCode).toBe(201);
  });
  it("caps reports per seat", async () => {
    const { s } = start();
    const { gameId, token } = await newGame(s);
    for (let i = 0; i < 20; i++) expect((await report(s, gameId, token)).statusCode).toBe(201);
    expect((await report(s, gameId, token)).statusCode).toBe(429);
  });
  it("a reported game outlives the usual retention window", async () => {
    const { s, clock } = start();
    const { gameId, token } = await newGame(s);
    s.db.setRulesVersion(gameId, RULES_VERSION - 1); // would normally go 30 days after its last change
    clock.t += 20 * DAY;
    await report(s, gameId, token);
    clock.t += 20 * DAY; // 40 days after the last change, 20 after the report
    s.store.purge();
    expect(s.db.getGame(gameId)).toBeDefined();
    clock.t += 11 * DAY; // 31 days after the report
    s.store.purge();
    expect(s.db.getGame(gameId)).toBeUndefined();
  });
});

describe("admin export", () => {
  it("doesn't exist without an admin token, or with a short one", async () => {
    for (const adminToken of [undefined, "short"]) {
      const { s } = start(adminToken ? { adminToken } : {});
      const { gameId } = await newGame(s);
      const res = await s.app.inject({ method: "GET", url: `/api/admin/games/${gameId}/export`, headers: auth(adminToken ?? ADMIN) });
      expect(res.statusCode).toBe(404);
    }
  });
  it("needs the admin token, not a seat token", async () => {
    const { s } = start({ adminToken: ADMIN });
    const { gameId, token } = await newGame(s);
    for (const headers of [{}, auth(token), auth(ADMIN + "x")]) {
      expect((await s.app.inject({ method: "GET", url: `/api/admin/games/${gameId}/export`, headers })).statusCode).toBe(401);
      expect((await s.app.inject({ method: "GET", url: "/api/admin/reports", headers })).statusCode).toBe(401);
    }
  });
  it("exports a replayable save with the reports", async () => {
    const { s } = start({ adminToken: ADMIN });
    const { gameId, token } = await newGame(s);
    const view = (await s.app.inject({ method: "GET", url: `/api/games/${gameId}`, headers: auth(token) })).json<{ seq: number }>();
    await s.app.inject({ method: "POST", url: `/api/games/${gameId}/actions`, headers: auth(token), payload: { action: { type: "rest" }, expectedSeq: view.seq } });
    await report(s, gameId, token, "something odd", 1);

    const res = await s.app.inject({ method: "GET", url: `/api/admin/games/${gameId}/export`, headers: auth(ADMIN) });
    expect(res.statusCode).toBe(200);
    const out = res.json<GameExport>();
    expect(out.format).toBe("firetop-local/1");
    expect(out.rulesVersion).toBe(RULES_VERSION);
    expect(out.commit).toBe("abc1234");
    expect(out.setup.seats.map((x) => [x.name, x.bot])).toEqual([["Ann", false], ["Bo", true]]);
    expect(out.actions[0]).toEqual({ actor: "p1", action: { type: "rest" } });
    expect(out.reports.map((r) => [r.note, r.seq])).toEqual([["something odd", 1]]);

    // Replaying the export reproduces the server's game.
    let st: GameState = createGame({ seed: out.setup.seed, config: out.setup.config, players: out.setup.seats.map(({ id, name, archetype }) => ({ id, name, archetype })) });
    for (const a of out.actions) {
      const r = applyAction(st, a.actor, a.action);
      expect(r.ok).toBe(true);
      if (r.ok) st = r.state;
    }
    const live = (await s.app.inject({ method: "GET", url: `/api/games/${gameId}`, headers: auth(token) })).json<{ seq: number; view: { turn: number } }>();
    expect(out.actions.length).toBe(live.seq);
    expect(st.turn).toBe(live.view.turn);

    const list = (await s.app.inject({ method: "GET", url: "/api/admin/reports", headers: auth(ADMIN) })).json<{ reports: { gameId: string }[] }>();
    expect(list.reports.map((r) => r.gameId)).toEqual([gameId]);
  });
});
