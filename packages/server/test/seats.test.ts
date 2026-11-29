import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { RULES_VERSION } from "@firetop/engine";
import { afterEach, describe, expect, it } from "vitest";
import { buildServer, type Server } from "../src/app.js";
import { hashToken, type GameResponse, type PublicLogResponse } from "../src/games.js";

/**
 * Open seats: one invite link per game, good for as many people as there are open seats.
 * Each joiner picks their own name and hero and gets a seat token of their own; the
 * creator can start early.
 */

const servers: Server[] = [];
const tempDirs: string[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.app.close();
  for (const d of tempDirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function start(dbPath = ":memory:"): Server {
  const s = buildServer({ dbPath, sweepIntervalMs: 0 });
  servers.push(s);
  return s;
}
function tempDb(): string {
  const dir = mkdtempSync(join(tmpdir(), "firetop-seats-"));
  tempDirs.push(dir);
  return join(dir, "test.db");
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const HOST = { name: "Ann", archetype: "warrior" };
const OPEN = { open: true };

interface Created {
  gameId: string;
  status: string;
  seatLinks: { playerId: string; name: string; url: string }[];
  invite: { seats: number; url: string } | null;
}

async function create(s: Server, seats: unknown[]) {
  const res = await s.app.inject({ method: "POST", url: "/api/games", payload: { seed: 11, seats } });
  expect(res.statusCode).toBe(201);
  const body = res.json<Created>();
  const tokens: Record<string, string> = {};
  for (const l of body.seatLinks) tokens[l.playerId] = l.url.split("#")[1]!;
  return { ...body, tokens, inviteToken: body.invite?.url.split("#")[1] ?? "" };
}
const get = (s: Server, id: string, token: string, query = "") =>
  s.app.inject({ method: "GET", url: `/api/games/${id}${query}`, headers: auth(token) });
const joinGame = (s: Server, id: string, invite: string, name: string, archetype: string) =>
  s.app.inject({ method: "POST", url: `/api/games/${id}/join`, headers: auth(invite), payload: { name, archetype } });
/** Join and return the new seat's token and the game response. */
async function joined(s: Server, id: string, invite: string, name: string, archetype: string) {
  const r = await joinGame(s, id, invite, name, archetype);
  expect(r.statusCode).toBe(200);
  return r.json<GameResponse & { token: string }>();
}
const claim = (s: Server, id: string, token: string, name: string, archetype: string) =>
  s.app.inject({ method: "POST", url: `/api/games/${id}/claim`, headers: auth(token), payload: { name, archetype } });
const begin = (s: Server, id: string, token: string) =>
  s.app.inject({ method: "POST", url: `/api/games/${id}/start`, headers: auth(token) });

describe("open seats", () => {
  it("waits for players: no state, no clock, no actions yet", async () => {
    const s = start();
    const g = await create(s, [HOST, OPEN, { name: "Bot", archetype: "lucky", bot: true }]);
    expect(g.status).toBe("waiting");
    expect(g.seatLinks.map((l) => l.playerId)).toEqual(["p1"]);
    expect(g.invite!.seats).toBe(1);
    expect(g.invite!.url.startsWith(`/join/${g.gameId}#`)).toBe(true);

    const host = (await get(s, g.gameId, g.tokens.p1!)).json<GameResponse>();
    expect(host).toMatchObject({ status: "waiting", host: true, deadline: null, view: null, seq: 0 });
    expect(host.seats).toEqual([
      { playerId: "p1", name: "Ann", archetype: "warrior", bot: false, open: false },
      { playerId: "p2", name: "", archetype: null, bot: false, open: true },
      { playerId: "p3", name: "Bot", archetype: "lucky", bot: true, open: false },
    ]);

    // The invite token is not a seat token.
    expect((await get(s, g.gameId, g.inviteToken)).statusCode).toBe(401);

    const act = await s.app.inject({
      method: "POST", url: `/api/games/${g.gameId}/actions`, headers: auth(g.tokens.p1!), payload: { action: { type: "roll" }, expectedSeq: 0 },
    });
    expect(act.statusCode).toBe(409);
    expect(act.json().code).toBe("not_started");
  });

  it("a game with no open seats has no invite link and starts at once", async () => {
    const s = start();
    const g = await create(s, [HOST, { name: "Bot", archetype: "lucky", bot: true }]);
    expect(g.status).toBe("active");
    expect(g.invite).toBeNull();
  });

  it("one link fills every open seat in order; the last join starts the game", async () => {
    const s = start();
    const g = await create(s, [HOST, OPEN, OPEN]);
    expect(g.invite!.seats).toBe(2);
    const r0 = (await get(s, g.gameId, g.tokens.p1!)).json<GameResponse>().rev;

    // The host's waiting room long-polls on rev and wakes for a join.
    const pending = get(s, g.gameId, g.tokens.p1!, `?rev=${r0}&wait=30000`);
    const bo = await joined(s, g.gameId, g.inviteToken, "  Bo ", "survivor");
    expect(bo.playerId).toBe("p2");
    expect(bo.host).toBe(false);
    const woke = (await pending).json<GameResponse>();
    expect(woke.rev).toBeGreaterThan(r0);
    expect(woke.seats[1]).toEqual({ playerId: "p2", name: "Bo", archetype: "survivor", bot: false, open: false });
    expect(woke.status).toBe("waiting");

    // The joiner's own token is their seat from now on; they can still change their mind.
    expect((await get(s, g.gameId, bo.token)).json<GameResponse>().playerId).toBe("p2");
    expect((await claim(s, g.gameId, bo.token, "Bo", "lucky")).statusCode).toBe(200);

    const cy = await joined(s, g.gameId, g.inviteToken, "Cy", "warrior");
    expect(cy.playerId).toBe("p3");
    expect(cy.token).not.toBe(bo.token);
    expect(cy.status).toBe("active");
    expect(cy.deadline).not.toBeNull();
    expect(cy.view!.players.map((p) => [p.id, p.name, p.archetype])).toEqual([
      ["p1", "Ann", "warrior"], ["p2", "Bo", "lucky"], ["p3", "Cy", "warrior"],
    ]);

    // The link is used up: no more seats, and the game is under way.
    const late = await joinGame(s, g.gameId, g.inviteToken, "Di", "lucky");
    expect(late.statusCode).toBe(409);
    expect(late.json().code).toBe("started");
    expect((await claim(s, g.gameId, bo.token, "Bob", "lucky")).json().code).toBe("started");
  });

  it("the creator can start early; seats nobody took are dropped", async () => {
    const s = start();
    const g = await create(s, [HOST, OPEN, OPEN, OPEN]);
    expect(g.invite!.seats).toBe(3);

    // Alone, the host can't start: a game needs 2 players.
    const alone = await begin(s, g.gameId, g.tokens.p1!);
    expect(alone.statusCode).toBe(409);
    expect(alone.json().code).toBe("too_few");

    const bo = await joined(s, g.gameId, g.inviteToken, "Bo", "survivor");
    const notHost = await begin(s, g.gameId, bo.token);
    expect(notHost.statusCode).toBe(403);
    expect(notHost.json().code).toBe("not_host");

    const started = (await begin(s, g.gameId, g.tokens.p1!)).json<GameResponse>();
    expect(started.status).toBe("active");
    expect(started.seats.map((x) => x.playerId)).toEqual(["p1", "p2"]);
    expect(started.view!.players.map((p) => p.name)).toEqual(["Ann", "Bo"]);
    expect(started.view!.log[0]!.text).toContain("2 players");

    expect((await joinGame(s, g.gameId, g.inviteToken, "Cy", "lucky")).json().code).toBe("started");
    expect((await begin(s, g.gameId, g.tokens.p1!)).json().code).toBe("started");

    const log = (await s.app.inject({ method: "GET", url: `/api/games/${g.gameId}/log` })).json<PublicLogResponse>();
    expect(log.seats.map((x) => [x.playerId, x.status])).toEqual([["p1", "active"], ["p2", "active"]]);
  });

  it("bots in the game count toward starting, and move at once if they go first", async () => {
    const s = start();
    const g = await create(s, [{ name: "Bot", archetype: "lucky", bot: true }, HOST, OPEN]);
    const started = (await begin(s, g.gameId, g.tokens.p2!)).json<GameResponse>();
    expect(started.status).toBe("active");
    expect(started.view!.players.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(started.seq).toBeGreaterThan(0);
    expect(started.view!.currentPlayerId).toBe("p2");
  });

  it("a waiting game, its invite and an early-started one survive a restart", async () => {
    const path = tempDb();
    const s1 = start(path);
    const waiting = await create(s1, [HOST, OPEN, OPEN]);
    const bo = await joined(s1, waiting.gameId, waiting.inviteToken, "Bo", "lucky");
    const early = await create(s1, [HOST, OPEN, OPEN]);
    await joined(s1, early.gameId, early.inviteToken, "Cy", "lucky");
    const before = (await begin(s1, early.gameId, early.tokens.p1!)).json<GameResponse>();
    await s1.app.close();
    servers.splice(servers.indexOf(s1), 1);

    const s2 = start(path);
    const w = (await get(s2, waiting.gameId, bo.token)).json<GameResponse>();
    expect(w).toMatchObject({ status: "waiting", view: null, playerId: "p2" });
    expect((await joined(s2, waiting.gameId, waiting.inviteToken, "Di", "warrior")).status).toBe("active");
    expect((await get(s2, early.gameId, early.tokens.p1!)).json<GameResponse>()).toEqual(before);
  });

  it("rejects bad setups, invites and joins", async () => {
    const s = start();
    const firstOpen = await s.app.inject({ method: "POST", url: "/api/games", payload: { seats: [OPEN, HOST] } });
    expect(firstOpen.statusCode).toBe(400);
    const mixed = await s.app.inject({ method: "POST", url: "/api/games", payload: { seats: [HOST, { open: true, name: "x" }] } });
    expect(mixed.statusCode).toBe(400);
    const five = await s.app.inject({ method: "POST", url: "/api/games", payload: { seats: [HOST, OPEN, OPEN, OPEN, OPEN] } });
    expect(five.statusCode).toBe(400);
    const one = await s.app.inject({ method: "POST", url: "/api/games", payload: { seats: [HOST] } });
    expect(one.statusCode).toBe(400);

    const g = await create(s, [HOST, OPEN]);
    const other = await create(s, [HOST, OPEN]);
    expect((await joinGame(s, g.gameId, g.inviteToken, "Bo", "wizard")).statusCode).toBe(400);
    expect((await joinGame(s, g.gameId, g.inviteToken, "   ", "lucky")).statusCode).toBe(400);
    expect((await joinGame(s, g.gameId, "not-a-token", "Bo", "lucky")).statusCode).toBe(401);
    // Another game's invite, or a seat token, is not this game's invite.
    expect((await joinGame(s, g.gameId, other.inviteToken, "Bo", "lucky")).statusCode).toBe(401);
    expect((await joinGame(s, g.gameId, g.tokens.p1!, "Bo", "lucky")).statusCode).toBe(401);
    expect((await s.app.inject({ method: "POST", url: `/api/games/${g.gameId}/join`, payload: { name: "Bo", archetype: "lucky" } })).statusCode).toBe(401);
  });

  it("an invited seat with a token of its own (from before the shared link) can still be claimed", async () => {
    const s = start();
    const now = new Date().toISOString();
    s.db.insertGame(
      { id: "legacy", seed: 5, config: {}, rulesVersion: RULES_VERSION, status: "waiting", createdAt: now, turnSeconds: 86_400,
        deadline: null, lobbyRev: 0, updatedAt: now, inviteHash: null },
      [
        { playerId: "p1", name: "Ann", archetype: "warrior", isBot: false, tokenHash: hashToken("host-token-0123456789"), status: "claimed" },
        { playerId: "p2", name: "", archetype: "warrior", isBot: false, tokenHash: hashToken("seat-token-0123456789"), status: "open" },
      ],
    );
    expect((await joinGame(s, "legacy", "seat-token-0123456789", "Bo", "lucky")).statusCode).toBe(401);
    expect((await claim(s, "legacy", "seat-token-0123456789", "Bo", "lucky")).json<GameResponse>().status).toBe("active");
  });

  it("upgrades a database file from before open seats", async () => {
    const path = tempDb();
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE games (id TEXT PRIMARY KEY, seed INTEGER NOT NULL, config TEXT NOT NULL,
      rules_version INTEGER NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL,
      turn_seconds INTEGER NOT NULL DEFAULT 86400, deadline TEXT);
      CREATE TABLE seats (game_id TEXT NOT NULL REFERENCES games(id), seat_index INTEGER NOT NULL,
      player_id TEXT NOT NULL, name TEXT NOT NULL, archetype TEXT NOT NULL, is_bot INTEGER NOT NULL,
      token_hash TEXT UNIQUE, PRIMARY KEY (game_id, player_id));`);
    old.close();
    const s = start(path);
    const g = await create(s, [HOST, OPEN]);
    expect((await joined(s, g.gameId, g.inviteToken, "Bo", "lucky")).status).toBe("active");
  });
});
