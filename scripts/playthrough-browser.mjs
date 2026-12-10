// Gioca partite intere nel browser cliccando i pulsanti delle azioni legali, come una persona.
// Uso: node scripts/playthrough-browser.mjs [partite] [baseUrl]
// Cerca: partite bloccate (nessuna azione per il giocatore), errori in console, partite che non finiscono.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const games = Number(process.argv[2] ?? 6);
let base = process.argv[3];
const root = path.resolve(new URL("..", import.meta.url).pathname);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
let server;
if (!base) {
  server = http.createServer((req, res) => {
    const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    if (file.endsWith(".json") && req.headers["sec-fetch-dest"] === "script") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(`export default ${fs.readFileSync(file, "utf8")};`); }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  }).listen(0);
  base = `http://localhost:${server.address().port}/`;
}

// Preferenze: prima giocare terre e creature, poi attaccare, bloccare a caso, infine passare.
const PRIORITY = [/^Gioca /, /Tocca|TAP|mana/i, /^Lancia /, /^Attacca con/, /^Conferma attaccanti/, /^Blocca /, /^Conferma bloccanti/, /^Scarta/, /^Passa/, /^Avanza fase/];
const rank = label => { const i = PRIORITY.findIndex(re => re.test(label)); return i === -1 ? PRIORITY.length : i; };

const browser = await chromium.launch();
const results = [];
for (let g = 0; g < games; g += 1) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(base);
  await page.waitForSelector("#legal-actions");
  // Sfida libera: ruota su tutti gli avversari, così si provano anche mazzi e vantaggi diversi.
  await page.check("#practice-toggle");
  const ids = await page.$$eval("#opponent-select option", o => o.map(x => x.value));
  const opponentId = ids[g % ids.length];
  await page.selectOption("#opponent-select", opponentId);
  await page.click("#restart-game");
  await page.waitForTimeout(200);
  const used = {};
  const outcome = { used, opponentId, game: g + 1, steps: 0, status: "unknown", problem: null };
  for (let step = 0; step < 1500; step += 1) {
    const status = (await page.textContent("#game-status")).trim();
    if (!/in corso|Preparazione/i.test(status)) { outcome.status = status; break; }
    const labels = await page.$$eval("#legal-actions button", b => b.map(x => x.textContent.trim()));
    if (!labels.length) {
      // Può essere il turno dell'IA: ritenta brevemente prima di dichiarare la partita bloccata.
      await page.waitForTimeout(150);
      const again = await page.$$eval("#legal-actions button", b => b.length);
      if (!again) { outcome.problem = `bloccata: nessuna azione (fase ${(await page.textContent("#phase-name")).trim()}, turno ${(await page.textContent("#turn-number")).trim()})`; break; }
      continue;
    }
    // Sceglie l'azione con priorità migliore; tra pari merito, una a caso (blocchi e bersagli variano).
    const ranked = labels.map((label, i) => ({ label, i, r: rank(label) })).sort((a, b) => a.r - b.r);
    const best = ranked.filter(x => x.r === ranked[0].r);
    const pick = best[Math.floor(Math.random() * best.length)];
    // Ogni tanto salta un'azione "opzionale" per non giocare sempre allo stesso modo.
    const buttons = await page.$$("#legal-actions button");
    const kind = pick.label.replace(/ .*/, "");
    used[kind] = (used[kind] ?? 0) + 1;
    await buttons[pick.i].click();
    outcome.steps += 1;
  }
  if (outcome.status === "unknown" && !outcome.problem) outcome.problem = "la partita non è finita in 1500 azioni";
  if (errors.length) outcome.problem = `${outcome.problem ? outcome.problem + "; " : ""}errori in console: ${errors[0]}`;
  results.push(outcome);
  console.log(`${outcome.problem ? "FAIL" : "OK  "} partita ${outcome.game} (${outcome.opponentId}): ${outcome.status} dopo ${outcome.steps} azioni [${Object.entries(used).map(([k, v]) => `${k}:${v}`).join(" ")}]${outcome.problem ? " — " + outcome.problem : ""}`);
  await page.close();
}
await browser.close(); server?.close();
process.exit(results.some(r => r.problem) ? 1 : 0);
