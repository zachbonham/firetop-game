import { createHash, timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { RULES_VERSION, type Action, type Archetype } from "@firetop/engine";
import { Db } from "./db.js";
import { ApiError, GameStore, type NewGameInput, type StoreOptions } from "./games.js";
import { actionBody, claimBody, joinBody, createGameBody, gameParams, gameQuery, reportBody } from "./schemas.js";
import { serveClient } from "./static.js";

export interface ServerOptions extends StoreOptions {
  /** SQLite file path, or ":memory:". */
  dbPath: string;
  /** Prefix for invite links, e.g. "https://firetop.example". Default: relative links. */
  publicUrl?: string;
  /** Default long-poll wait when `since` is given without `wait` (ms). */
  defaultWaitMs?: number;
  logger?: boolean;
  /** How often to time out overdue turns (ms). Default 60 000; 0 turns the sweeper off. */
  sweepIntervalMs?: number;
  /** How often to delete games past their retention window (ms). Default 1 hour; 0 turns it off. */
  purgeIntervalMs?: number;
  /** Built client to serve at / (production). Unset in dev, where Vite serves it. */
  clientDir?: string;
  /** Build version reported by /api/health (e.g. the git commit). */
  version?: string;
  /**
   * Bearer token for the admin routes (game export, reports). Unset or shorter than
   * MIN_ADMIN_TOKEN characters: the admin routes don't exist (404).
   */
  adminToken?: string;
}

export const MIN_ADMIN_TOKEN = 24;

export interface Server {
  app: FastifyInstance;
  store: GameStore;
  db: Db;
}

/** Longest a long-poll may hold a request open. */
export const MAX_WAIT_MS = 30_000;

export function buildServer(opts: ServerOptions): Server {
  const db = new Db(opts.dbPath);
  const store = new GameStore(db, opts);
  const publicUrl = (opts.publicUrl ?? "").replace(/\/+$/, "");
  const defaultWaitMs = Math.min(opts.defaultWaitMs ?? 25_000, MAX_WAIT_MS);

  const app = Fastify({
    logger: opts.logger ?? false,
    // Keep Ajv from silently dropping unknown properties (it misbehaves with oneOf):
    // unknown properties are a 400 instead.
    ajv: { customOptions: { removeAdditional: false } },
    bodyLimit: 64 * 1024,
  });
  // The turn timer: time out overdue human turns every minute.
  const sweepMs = opts.sweepIntervalMs ?? 60_000;
  const sweep = () => {
    try {
      const n = store.sweep();
      if (n) app.log.info(`timed out ${n} turn${n === 1 ? "" : "s"}`);
    } catch (e) {
      app.log.error(e);
    }
  };
  const sweeper = sweepMs > 0 ? setInterval(sweep, sweepMs) : null;
  sweeper?.unref();
  // Also sweep right away: on Fly the machine sleeps when nobody is connected, so deadlines
  // that passed while it was stopped are applied as soon as someone wakes it.
  if (sweepMs > 0) setTimeout(sweep, 0).unref();
  // Retention: delete old finished games, stale lobbies and games under old rules every hour
  // (and at start, for the same reason as the sweep).
  const purgeMs = opts.purgeIntervalMs ?? 3_600_000;
  const purge = () => {
    try {
      const n = store.purge();
      if (n) app.log.info(`retention: deleted ${n} game${n === 1 ? "" : "s"}`);
    } catch (e) {
      app.log.error(e);
    }
  };
  const purger = purgeMs > 0 ? setInterval(purge, purgeMs) : null;
  purger?.unref();
  if (purgeMs > 0) setTimeout(purge, 0).unref();
  app.addHook("onClose", async () => {
    if (sweeper) clearInterval(sweeper);
    if (purger) clearInterval(purger);
    db.close();
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) {
      if (err.status >= 500) req.log.error(err);
      return reply.status(err.status).send({ error: err.message, code: err.code });
    }
    const e = err as { validation?: unknown; statusCode?: number; message: string };
    if (e.validation) return reply.status(400).send({ error: e.message, code: "bad_request" });
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: e.message, code: "bad_request" });
    }
    req.log.error(err);
    return reply.status(500).send({ error: "internal error", code: "internal" });
  });

  app.get("/api/health", async () => ({ ok: true, rulesVersion: RULES_VERSION, version: opts.version ?? "dev" }));
  if (opts.clientDir) serveClient(app, opts.clientDir);

  app.post<{ Body: NewGameInput }>("/api/games", { schema: { body: createGameBody } }, async (req, reply) => {
    const created = store.create(req.body);
    reply.status(201);
    return {
      gameId: created.gameId,
      status: created.status,
      rulesVersion: RULES_VERSION,
      // Tokens go in the URL fragment, which browsers never send to the server.
      // One link per named human seat (the creator's first) ...
      seatLinks: created.tokens.map((t) => ({
        playerId: t.playerId,
        name: t.name,
        url: `${publicUrl}/play/${created.gameId}#${t.token}`,
      })),
      // ... and one invite link for all the open seats.
      invite: created.invite && { seats: created.invite.seats, url: `${publicUrl}/join/${created.gameId}#${created.invite.token}` },
    };
  });

  app.get<{ Params: { id: string }; Querystring: { since?: number; rev?: number; wait?: number } }>(
    "/api/games/:id",
    { schema: { params: gameParams, querystring: gameQuery } },
    async (req, reply) => {
      const { seat } = store.authenticate(req.params.id, bearer(req));
      const { since, rev, wait } = req.query;
      const after = rev ?? since;
      if (after !== undefined) {
        const abort = new AbortController();
        const onClose = () => abort.abort();
        reply.raw.once("close", onClose);
        const ms = Math.min(wait ?? defaultWaitMs, MAX_WAIT_MS);
        await store.waitForChange(req.params.id, after, ms, abort.signal, rev !== undefined ? "rev" : "seq");
        reply.raw.off("close", onClose);
      }
      return store.response(store.load(req.params.id), seat.playerId);
    },
  );

  // Take an open seat through the invite link (the invite token is the bearer). Answers with
  // the new seat's own token, to use from then on, plus the usual game response.
  app.post<{ Params: { id: string }; Body: { name: string; archetype: Archetype } }>(
    "/api/games/:id/join",
    { schema: { params: gameParams, body: joinBody } },
    async (req) => {
      const joined = store.join(req.params.id, bearer(req), req.body.name.trim(), req.body.archetype);
      return { token: joined.token, ...store.response(joined.game, joined.seat.playerId) };
    },
  );

  // Claim your invited seat (games from before the shared invite link): pick a name and hero. Allowed again (to change them) until the game starts.
  app.post<{ Params: { id: string }; Body: { name: string; archetype: Archetype } }>(
    "/api/games/:id/claim",
    { schema: { params: gameParams, body: claimBody } },
    async (req) => {
      const { seat } = store.authenticate(req.params.id, bearer(req));
      const game = store.claim(req.params.id, seat.playerId, req.body.name.trim(), req.body.archetype);
      return store.response(game, seat.playerId);
    },
  );

  // The creator starts the game with the seats claimed so far.
  app.post<{ Params: { id: string } }>("/api/games/:id/start", { schema: { params: gameParams } }, async (req) => {
    const { seat } = store.authenticate(req.params.id, bearer(req));
    const game = store.start(req.params.id, seat.playerId);
    return store.response(game, seat.playerId);
  });

  // Public game log: anyone with the game id (no seat token). Never includes private entries.
  app.get<{ Params: { id: string } }>("/api/games/:id/log", { schema: { params: gameParams } }, async (req) =>
    store.publicLog(req.params.id));

  app.post<{ Params: { id: string }; Body: { action: Action; expectedSeq: number } }>(
    "/api/games/:id/actions",
    { schema: { params: gameParams, body: actionBody } },
    async (req) => {
      const { seat } = store.authenticate(req.params.id, bearer(req));
      const game = store.act(req.params.id, seat.playerId, req.body.action, req.body.expectedSeq);
      return store.response(game, seat.playerId);
    },
  );

  // A player reports a problem: the note is stored with the game and the point they'd reached.
  app.post<{ Params: { id: string }; Body: { note: string; seq: number; client?: string } }>(
    "/api/games/:id/reports",
    { schema: { params: gameParams, body: reportBody } },
    async (req, reply) => {
      const out = store.report(req.params.id, bearer(req), req.body);
      return reply.status(201).send(out);
    },
  );

  // Admin (debugging): only when an admin token is configured. The export holds every secret
  // (seed, all actions), so it must never be reachable with a seat token.
  const adminToken = opts.adminToken && opts.adminToken.length >= MIN_ADMIN_TOKEN ? opts.adminToken : null;
  if (adminToken) {
    const want = createHash("sha256").update(adminToken).digest();
    const isAdmin = (req: FastifyRequest) => {
      const got = bearer(req);
      return !!got && timingSafeEqual(createHash("sha256").update(got).digest(), want);
    };
    app.addHook("onRequest", async (req, reply) => {
      if (req.url.startsWith("/api/admin/") && !isAdmin(req)) {
        return reply.status(401).send({ error: "admin token required", code: "unauthorized" });
      }
    });
    app.get<{ Params: { id: string } }>("/api/admin/games/:id/export", { schema: { params: gameParams } }, async (req, reply) => {
      const out = store.exportGame(req.params.id, opts.version);
      return reply.header("content-disposition", `attachment; filename="firetop-${req.params.id}.json"`).send(out);
    });
    app.get<{ Querystring: { limit?: number } }>(
      "/api/admin/reports",
      { schema: { querystring: { type: "object", additionalProperties: false, properties: { limit: { type: "integer", minimum: 1, maximum: 1000 } } } } },
      async (req) => ({ reports: store.reports(req.query.limit ?? 100) }),
    );
  }

  return { app, store, db };
}

function bearer(req: FastifyRequest): string | undefined {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization ?? "");
  return m?.[1];
}
