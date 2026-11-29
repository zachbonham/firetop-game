// Debugging helper for player reports (admin routes; needs FIRETOP_ADMIN_TOKEN).
//
//   npm run reported                  list the newest reports
//   npm run reported -- <gameId>      download that game to playtests/reported/<gameId>.json
//                                     (then: npm run replay -- playtests/reported/<gameId>.json --all)
//
// Env: FIRETOP_ADMIN_TOKEN (required), FIRETOP_URL (default https://firetop-zb.fly.dev).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const token = process.env.FIRETOP_ADMIN_TOKEN;
const base = (process.env.FIRETOP_URL ?? "https://firetop-zb.fly.dev").replace(/\/+$/, "");
if (!token) {
  console.error("Set FIRETOP_ADMIN_TOKEN (the same value as the server's secret).");
  process.exit(1);
}
const headers = { authorization: `Bearer ${token}` };
const gameId = process.argv[2];

async function get(path) {
  const res = await fetch(base + path, { headers });
  if (!res.ok) {
    console.error(`${res.status} ${res.statusText}: ${await res.text()}`);
    process.exit(1);
  }
  return res.json();
}

if (!gameId) {
  const { reports } = await get("/api/admin/reports?limit=50");
  if (reports.length === 0) console.log("No reports.");
  for (const r of reports) {
    console.log(`${r.createdAt}  game ${r.gameId}  seat ${r.playerId}  at action ${r.seq}\n  ${r.note.replace(/\n/g, "\n  ")}\n  (${r.client})\n`);
  }
} else {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(gameId)) {
    console.error("That doesn't look like a game id.");
    process.exit(1);
  }
  const data = await get(`/api/admin/games/${gameId}/export`);
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const out = join(root, "playtests", "reported", `${gameId}.json`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(data, null, 2));
  console.log(`Saved ${out}: rules v${data.rulesVersion}, commit ${data.commit ?? "?"}, ${data.actions.length} actions, ${data.reports.length} report(s).`);
  for (const r of data.reports) console.log(`  report at action ${r.seq} by ${r.playerId}: ${r.note}`);
  console.log(`Replay: npm run replay -- playtests/reported/${gameId}.json --all`);
}
