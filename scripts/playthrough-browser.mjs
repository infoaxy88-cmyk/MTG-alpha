// Gioca partite intere nel browser cliccando come una persona.
// Uso: node scripts/playthrough-browser.mjs [partite] [baseUrl] [--random-decks] [--seed=N]
//   --random-decks  ogni partita usa un mazzo casuale di 40 carte (1-2 colori, tutte le magie del catalogo),
//                   così si provano istantanei, incantesimi, abilità e terre speciali.
// Il «giocatore» usa regole semplici ma sensate: gioca terre e creature, attacca solo quando è ragionevolmente
// sicuro, blocca quando conviene (o per non morire), usa le abilità. Metà delle azioni di attacco, blocco e mana
// si fanno cliccando le carte invece dei pulsanti, per provare anche la selezione con un clic.
// Cerca: partite bloccate, errori in console, clic senza effetto, partite che non finiscono.
// Ogni partita ha un seme (stampato): con lo stesso --seed la partita si ripete uguale.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isBannedCard } from "../src/cards/BannedCards.js";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const args = process.argv.slice(2);
const flags = args.filter(a => a.startsWith("--"));
const positional = args.filter(a => !a.startsWith("--"));
const games = Number(positional[0] ?? 6);
let base = positional[1];
const randomDecks = flags.includes("--random-decks");
const baseSeed = Number((flags.find(f => f.startsWith("--seed=")) ?? "").slice(7)) || (Date.now() % 100000);
const root = path.resolve(new URL("..", import.meta.url).pathname);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
let server;
if (!base) {
  server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html");
    // Come Vite: i file della cartella public/ si servono dalla radice (manifest, icone, service worker).
    let file = path.join(root, rel);
    if (!fs.existsSync(file)) file = path.join(root, "public", rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    if (file.endsWith(".json") && (req.headers["sec-fetch-dest"] === "script" || rel.startsWith("/src/"))) { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(`export default ${fs.readFileSync(file, "utf8")};`); }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  }).listen(0);
  base = `http://localhost:${server.address().port}/`;
}

const cardsFile = JSON.parse(fs.readFileSync(path.join(root, "src/data/cards-alpha.json"), "utf8"));
const allCards = Array.isArray(cardsFile) ? cardsFile : cardsFile.cards;
const byName = new Map(allCards.map(c => [c.name, c]));
const stat = value => { const n = Number.parseInt(value, 10); return Number.isFinite(n) ? n : 0; };

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pickOne = (list, rng) => list[Math.floor(rng() * list.length)];
const shuffled = (list, rng) => { const a = [...list]; for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Mazzo casuale di 40 carte: 17 terre base nei colori scelti e 23 magie (al massimo 4 copie). */
function randomDeck(rng) {
  const colors = shuffled(["W", "U", "B", "R", "G"], rng).slice(0, rng() < 0.5 ? 1 : 2);
  const spells = allCards.filter(c => !isBannedCard(c) && !/\bLand\b/.test(c.type) && (c.color ?? []).every(x => colors.includes(x)));
  const names = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };
  const lands = colors.flatMap(color => allCards.filter(c => c.name === names[color] && /Basic Land/.test(c.type)));
  const deck = [];
  for (const card of shuffled(spells, rng)) {
    if (deck.length >= 23) break;
    const copies = Math.min(23 - deck.length, 1 + Math.floor(rng() * 4));
    for (let i = 0; i < copies; i += 1) deck.push(card.id);
  }
  for (let i = 0; deck.length < 40; i += 1) deck.push(lands[i % lands.length].id);
  return { deck, colors };
}

const PHASES_WITH_ADVANCE = /^Avanza fase/;
const KNOWN = /^(Gioca|Lancia|Attacca|Conferma|Blocca|Scarta|Passa|Avanza|TAP|Tocca)/;

const browser = await chromium.launch();
const results = [];
for (let g = 0; g < games; g += 1) {
  const seed = baseSeed + g;
  const rng = mulberry32(seed);
  const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  // Il gioco usa Math.random per mischiare e per l'IA: con il seme la partita si può ripetere.
  await page.addInitScript(s => { let a = s >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, seed);
  let deckInfo = "mazzo iniziale";
  if (randomDecks) {
    const { deck, colors } = randomDeck(rng);
    const inventory = {};
    for (const id of deck) inventory[id] = (inventory[id] ?? 0) + 1;
    deckInfo = `mazzo casuale ${colors.join("")}`;
    await page.addInitScript(({ inventory, deck }) => {
      if (localStorage.getItem("magic-alpha-playthrough-seeded")) return;
      localStorage.setItem("magic-alpha-shop-v1", JSON.stringify({ version: 1, inventory, offers: [], nextOfferId: 1, starterInventoryInitialized: true, refreshedAtMatch: null }));
      localStorage.setItem("magic-alpha-deck-v1", JSON.stringify({ version: 1, cards: deck }));
      localStorage.setItem("magic-alpha-playthrough-seeded", "1");
    }, { inventory, deck });
  }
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
  const outcome = { used, opponentId, game: g + 1, seed, deckInfo, steps: 0, status: "unknown", problem: null, clicks: 0 };
  const abilityUses = new Map();
  const blockedAttackers = new Set();
  let lastTurnKey = "", clickFailures = 0;
  for (let step = 0; step < 2500; step += 1) {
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
    const board = await page.evaluate(() => {
      const read = sel => [...document.querySelectorAll(`${sel} .game-card`)].map(c => ({ name: c.querySelector(".card-name")?.textContent ?? "", tapped: c.classList.contains("tapped"), number: c.querySelector(".card-number")?.textContent ?? "" }));
      return { life: Number(document.getElementById("human-life").textContent), turn: document.getElementById("turn-number").textContent, phase: document.getElementById("phase-name").textContent, opp: read("#ai-battlefield"), mine: read("#human-battlefield") };
    });
    if (process.env.PT_DEBUG) console.log(`T${board.turn} ${board.phase} v${board.life} mine=[${board.mine.map(c => c.name).join(",")}] opp=[${board.opp.map(c => c.name).join(",")}] :: ${labels.join(" | ")}`);
    const turnKey = `${board.turn}`;
    if (turnKey !== lastTurnKey) { lastTurnKey = turnKey; abilityUses.clear(); blockedAttackers.clear(); }
    const oppCreatures = board.opp.map(c => byName.get(c.name)).filter(c => c && /Creature/.test(c.type));
    const oppUntapped = board.opp.filter(c => !c.tapped).map(c => byName.get(c.name)).filter(c => c && /Creature/.test(c.type));
    const maxOppPower = Math.max(0, ...oppUntapped.map(c => stat(c.power)));

    const cands = labels.map((label, i) => ({ label, i }));
    const some = re => cands.filter(c => re.test(c.label));
    let pick = null;
    // Il mana svanisce a ogni cambio di fase: si tocca solo nella fase principale (e se ancora serve).
    const mainPhase = board.phase.trim() === "Fase principale";
    const first = [some(/^Gioca /), some(/^Lancia /), mainPhase ? some(/^(TAP|Tocca)|aggiungi \{/i) : []];
    for (const group of first) if (group.length) { pick = pickOne(group, rng); break; }
    if (!pick) {
      // Abilità attivabili (non incluse nei gruppi noti), al massimo due volte per turno e per abilità.
      const abilities = cands.filter(c => !KNOWN.test(c.label) && !/aggiungi \{/.test(c.label) && (abilityUses.get(c.label) ?? 0) < 2);
      if (abilities.length && rng() < 0.5) { pick = pickOne(abilities, rng); abilityUses.set(pick.label, (abilityUses.get(pick.label) ?? 0) + 1); }
    }
    if (!pick) {
      const attacks = some(/^Attacca con /).filter(c => {
        const card = byName.get(c.label.replace(/^Attacca con /, ""));
        if (!card) return true;
        return oppUntapped.length === 0 || stat(card.toughness) > maxOppPower || stat(card.power) >= 5 || /Flying|Trample/.test((card.abilities ?? []).join(" ")) || rng() < 0.3;
      });
      if (attacks.length) pick = pickOne(attacks, rng);
    }
    if (!pick) {
      const blocks = some(/^Blocca /).filter(c => {
        const m = c.label.match(/^Blocca (.+) #(\d+) con (.+) #(\d+)$/);
        if (!m || blockedAttackers.has(m[2])) return false;
        const attacker = byName.get(m[1]), blocker = byName.get(m[3]);
        if (!attacker || !blocker) return rng() < 0.5;
        const survives = stat(blocker.toughness) > stat(attacker.power);
        const kills = stat(blocker.power) >= stat(attacker.toughness);
        return survives || kills || board.life <= stat(attacker.power) * 2 || rng() < 0.25;
      });
      if (blocks.length) pick = pickOne(blocks, rng);
    }
    if (!pick) {
      for (const re of [/^Conferma attaccanti/, /^Conferma bloccanti/, /^Scarta/, /^Passa/, PHASES_WITH_ADVANCE]) { const g2 = some(re); if (g2.length) { pick = g2[0]; break; } }
    }
    pick ??= pickOne(cands, rng);

    // Metà delle volte attacchi, blocchi e terre si fanno cliccando le carte.
    let clicked = false;
    const kind = pick.label.replace(/ .*/, "");
    if (rng() < 0.5) {
      if (/^Attacca con /.test(pick.label)) {
        const name = pick.label.replace(/^Attacca con /, "");
        const target = await page.evaluateHandle(n => [...document.querySelectorAll("#human-battlefield .game-card.can-attack")].find(c => c.querySelector(".card-name")?.textContent === n) ?? null, name);
        const el = target.asElement();
        if (el) { await el.click({ position: { x: 20, y: 14 } }); clicked = true; }
      } else if (/^Blocca /.test(pick.label)) {
        const m = pick.label.match(/#(\d+) con .+ #(\d+)$/);
        const attacker = await page.evaluateHandle(n => [...document.querySelectorAll("#ai-battlefield .game-card.pick-attacker")].find(c => c.querySelector(".card-number")?.textContent === `#${n}`) ?? null, m[1]);
        const blocker = await page.evaluateHandle(n => [...document.querySelectorAll("#human-battlefield .game-card")].find(c => c.querySelector(".card-number")?.textContent === `#${n}`) ?? null, m[2]);
        const a = attacker.asElement(), b = blocker.asElement();
        if (a && b) {
          if (!(await a.evaluate(el => el.classList.contains("selected")))) await a.click({ position: { x: 20, y: 14 } });
          await page.waitForTimeout(30);
          await (await page.evaluateHandle(n => [...document.querySelectorAll("#human-battlefield .game-card")].find(c => c.querySelector(".card-number")?.textContent === `#${n}`) ?? null, m[2])).asElement()?.click({ position: { x: 20, y: 14 } });
          clicked = true;
        }
      } else if (/^TAP /.test(pick.label)) {
        const land = await page.$("#human-battlefield .game-card.can-tap");
        if (land) { await land.click({ position: { x: 20, y: 14 } }); clicked = true; }
      }
    }
    if (clicked) {
      outcome.clicks += 1;
      await page.waitForTimeout(40);
      // Se l'azione non è avvenuta (le etichette sono identiche), il clic non ha funzionato.
      const after = await page.$$eval("#legal-actions button", b => b.map(x => x.textContent.trim()));
      if (after.length === labels.length && after.every((x, i) => x === labels[i]) && /^(Attacca|Blocca)/.test(pick.label)) {
        clickFailures += 1;
        if (clickFailures >= 3) { outcome.problem = `il clic su una carta non ha effetto (${pick.label})`; break; }
        const buttons = await page.$$("#legal-actions button");
        await buttons[pick.i].click();
      }
    } else {
      const buttons = await page.$$("#legal-actions button");
      await buttons[pick.i].click();
    }
    const m = pick.label.match(/^Blocca .+ #(\d+) con/);
    if (m) blockedAttackers.add(m[1]);
    used[kind] = (used[kind] ?? 0) + 1;
    outcome.steps += 1;
  }
  if (outcome.status === "unknown" && !outcome.problem) outcome.problem = "la partita non è finita in 2500 azioni";
  if (errors.length) outcome.problem = `${outcome.problem ? outcome.problem + "; " : ""}errori in console: ${errors[0]}`;
  results.push(outcome);
  console.log(`${outcome.problem ? "FAIL" : "OK  "} partita ${outcome.game} (${outcome.opponentId}, ${outcome.deckInfo}, seme ${outcome.seed}): ${outcome.status} dopo ${outcome.steps} azioni, ${outcome.clicks} clic su carte [${Object.entries(used).map(([k, v]) => `${k}:${v}`).join(" ")}]${outcome.problem ? " — " + outcome.problem : ""}`);
  await page.close();
}
await browser.close(); server?.close();
process.exit(results.some(r => r.problem) ? 1 : 0);
