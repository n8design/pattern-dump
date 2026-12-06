// DIAGNOSTIC (#313, never merged): pd dev on test-bench with PD_DEBUG=1, rename saves of
// src/styles/design.tokens.json with other saves between them, each waiting for its tokens-changed.
// usage: node scripts/diag/repro-313.mjs <repo> <saves>   writes <repo>/.repro313.log and .repro313.json
import { spawn } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
const W = process.argv[2]; const N = Number(process.argv[3] ?? 100);
const require = createRequire(join(W, "packages/dev-server/package.json"));
const WebSocket = require("ws");
const TB = join(W, "test-bench"); const FILE = join(TB, "src/styles/design.tokens.json");
const HBS = join(TB, "src/patterns/atoms/button/button.hbs");
const STAGE = join(W, "node_modules/.cache/pd-save"); await mkdir(STAGE, { recursive: true });
let k = 0;
async function save(path, text) { const t = join(STAGE, `s${process.pid}-${k++}`); await writeFile(t, text); await rename(t, path); }
const PORT = 4300;
const dev = spawn("npm", ["run", "dev"], { cwd: W, env: { ...process.env, PD_PORT: String(PORT), PD_DEBUG: "1" }, stdio: ["ignore", "pipe", "pipe"], detached: true });
const log = []; const t0 = Date.now();
const keep = d => { for (const l of String(d).split("\n")) if (l) log.push(`${Date.now() - t0} ${l}`); };
dev.stdout.on("data", keep); dev.stderr.on("data", keep);
for (let i = 0; i < 120; i++) { try { await fetch(`http://localhost:${PORT}/api/version`); break; } catch { await new Promise(r => setTimeout(r, 1000)); } }
const ws = new WebSocket(`ws://localhost:${PORT + 1}`);
let told = 0; ws.on("message", m => { try { if (JSON.parse(String(m)).type === "tokens-changed") told++; } catch {} });
await new Promise(r => ws.once("open", r));
const original = await readFile(FILE, "utf8"); const hbs = await readFile(HBS, "utf8");
const misses = [];
for (let i = 0; i < N; i++) {
  if (i % 3 === 0) await save(HBS, hbs + `\n<!-- ${i} -->\n`);
  const before = told;
  const at = Date.now() - t0;
  await save(FILE, JSON.stringify({ d: { $description: `Save ${i}.` } }));
  const end = Date.now() + 10_000;
  while (told === before && Date.now() < end) await new Promise(r => setTimeout(r, 25));
  if (told === before) { misses.push({ i, at }); keep(`### MISS save ${i}`); }
  await new Promise(r => setTimeout(r, 100 + Math.random() * 500));
}
await save(FILE, original); await save(HBS, hbs);
await new Promise(r => setTimeout(r, 1500));
const result = JSON.stringify({ saves: N, misses });
console.log(result);
await writeFile(join(W, ".repro313.json"), result);
await writeFile(join(W, ".repro313.log"), log.join("\n"));
ws.close(); try { process.kill(-dev.pid, "SIGTERM"); } catch {} setTimeout(() => process.exit(0), 2000);
