// Smoke test nel browser: node scripts/smoke-browser.mjs [baseUrl]
// Senza argomento serve la cartella del progetto con un piccolo server statico.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = path.resolve(new URL("..", import.meta.url).pathname);
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".svg": "image/svg+xml" };
let server, base = process.argv[2];
if (!base) {
  server = http.createServer((req, res) => {
    const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    // Vite trasforma "import x from './a.json'" in un modulo JS: lo stesso fa questo server per le richieste di tipo script.
    if (file.endsWith(".json") && req.headers["sec-fetch-dest"] === "script") {
      res.writeHead(200, { "content-type": "text/javascript" });
      return res.end(`export default ${fs.readFileSync(file, "utf8")};`);
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  }).listen(0);
  base = `http://localhost:${server.address().port}/`;
}

const errors = [], failures = [];
const check = (ok, label) => { console.log(`${ok ? "OK  " : "FAIL"} ${label}`); if (!ok) failures.push(label); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(base);
await page.waitForSelector("#opponent-select option", { state: "attached", timeout: 15000 });

const options = await page.$$eval("#opponent-select option", o => o.map(x => x.textContent));
check(options.length >= 2, `selettore avversari popolato (${options.length})`);
check((await page.textContent("#legal-actions")).trim().length > 0, "azioni legali mostrate");
check(await page.$eval("#how-to-play", d => d.open), "guida «Come si gioca» aperta alla prima visita");

// Gli avversari non sbloccati sono disabilitati: nel profilo vergine ne è disponibile uno solo.
const locked = await page.$$eval("#opponent-select option", o => o.filter(x => x.disabled).length);
check(locked === options.length - 1, `solo il primo avversario è sbloccato (bloccati: ${locked})`);
const name = (await page.textContent("#opponent-name")).trim();
check(name.length > 0 && (await page.textContent("#duel-subhead")).includes(name), `avversario attivo: ${name}`);
const boosters = await page.$$("#booster-list .booster-option:not(.booster-theme) button");
check(boosters.length === 5, `5 booster nel negozio (${boosters.length})`);
const credits = async () => Number((await page.textContent("#shop-credits")).trim());
await page.evaluate(() => { const k = "magic-alpha-campaign-v1"; const c = JSON.parse(localStorage.getItem(k) || "{}"); c.credits = 100; localStorage.setItem(k, JSON.stringify(c)); });
await page.reload();
await page.waitForSelector("#booster-list .booster-option:not(.booster-theme) button");
const before = await credits();
// Compra il booster più caro (contiene rare/non comuni, quindi carte vendibili).
const prices = await page.$$eval("#booster-list .booster-option:not(.booster-theme) button", b => b.map(x => parseInt(x.textContent, 10)));
await (await page.$$("#booster-list .booster-option:not(.booster-theme) button"))[prices.indexOf(Math.max(...prices))].click();
await page.waitForTimeout(300);
const after = await credits();
check(after < before, `acquisto booster scala i crediti (${before} → ${after})`);
check(!/Nessun booster aperto/.test(await page.textContent("#booster-result")), "risultato booster mostrato");

// Booster a tema: sceglie Verde dal menu e lo acquista.
await page.selectOption("#theme-select", "G");
const themeBefore = await credits();
await page.click("#theme-buy");
await page.waitForTimeout(300);
check((await credits()) === themeBefore - 18 && (await page.textContent("#booster-result")).includes("Booster a tema: Verde"), "booster a tema Verde acquistato (-18 crediti)");

const sellButtons = await page.$$("#collection-list .shop-sell:not([disabled])");
if (sellButtons.length) {
  const c0 = await credits();
  await sellButtons[0].click();
  await page.waitForTimeout(300);
  check((await credits()) > c0, `vendita carta accredita crediti (${c0} → ${await credits()})`);
} else check(false, "nessuna carta vendibile dopo il booster più caro");

// Sblocco e selezione: con i primi cinque avversari sconfitti, il sesto è selezionabile dal menu e parte con vantaggi.
await page.evaluate(() => localStorage.setItem("magic-alpha-opponents-v1", JSON.stringify({ version: 1, defeated: ["mountain-keeper", "island-mage", "swamp-necromancer", "plains-knight", "shadow-master"], selectedId: "tide-archmage" })));
await page.reload();
await page.waitForSelector("#opponent-select option", { state: "attached" });
const unlocked = await page.$$eval("#opponent-select option", o => o.filter(x => !x.disabled).map(x => x.value));
check(unlocked.length === 6 && unlocked.includes("tide-archmage"), `vincendo si sblocca il successivo (${unlocked.length} sbloccati)`);
const label = await page.$eval("#opponent-select option[value=tide-archmage]", o => o.textContent);
check(/35 cr/.test(label) && /PV/.test(label), `menu mostra premio e vantaggi: ${label}`);
await page.selectOption("#opponent-select", "tide-archmage");
await page.click("#restart-game");
await page.waitForTimeout(300);
check((await page.textContent("#opponent-name")).includes("Arcimago") && (await page.textContent("#ai-life")).trim() === "24", "duello avviato contro l'Arcimago con 24 PV");
// Esporta/importa: scarica il salvataggio, azzera i crediti, reimporta e ritrova il valore.
const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save-export")]);
const exportedPath = await download.path();
const exported = JSON.parse(fs.readFileSync(exportedPath, "utf8"));
check(exported.format === "magic-alpha-save" && Object.keys(exported.saves).length >= 3, `esportazione contiene i salvataggi (${Object.keys(exported.saves).length})`);
const creditsBefore = JSON.parse(exported.saves["magic-alpha-campaign-v1"]).credits;
await page.evaluate(() => { const k = "magic-alpha-campaign-v1"; const c = JSON.parse(localStorage.getItem(k)); c.credits = 0; localStorage.setItem(k, JSON.stringify(c)); });
await page.setInputFiles("#save-import-file", exportedPath);
await page.waitForLoadState("load");
await page.waitForTimeout(1200);
await page.waitForSelector("#shop-credits");
check((await credits()) === creditsBefore, `importazione ripristina i crediti (${creditsBefore})`);

// Sfida libera: tutti gli avversari selezionabili; vincere o perdere non cambia crediti né sblocchi.
await page.check("#practice-toggle");
const practiceOptions = await page.$$eval("#opponent-select option", o => o.filter(x => !x.disabled).length);
check(practiceOptions === options.length, `sfida libera: tutti gli avversari selezionabili (${practiceOptions}/${options.length})`);
await page.selectOption("#opponent-select", "abyss-lord");
await page.click("#restart-game");
await page.waitForTimeout(300);
check((await page.textContent("#opponent-name")).includes("Abisso") && (await page.textContent("#ai-life")).trim() === "30", "sfida libera: duello contro il Signore dell'Abisso (30 PV)");
const ladderSave = await page.evaluate(() => localStorage.getItem("magic-alpha-opponents-v1"));
check(!JSON.parse(ladderSave).selectedId || JSON.parse(ladderSave).selectedId !== "abyss-lord", "sfida libera non altera la selezione della scala");
await page.uncheck("#practice-toggle");

// Ultima azione dell'avversario: avanzando le fasi tocca all'IA, e la riga compare.
await page.click("#restart-game");
await page.waitForTimeout(300);
let lastAction = "";
for (let i = 0; i < 40 && !lastAction; i += 1) {
  const advance = await page.$("#legal-actions button:has-text('Avanza fase'), #legal-actions button:has-text('Passa'), #legal-actions button:has-text('Scarta una carta')");
  if (!advance) break;
  await advance.click();
  await page.waitForTimeout(120);
  lastAction = (await page.textContent("#last-action")).trim();
}
check((await page.$$eval(".game-card .card-number", n => n.length)) > 0, "le carte sul campo mostrano il numero (#N)");
check(/^Ultima azione di /.test(lastAction), `riga «ultima azione» dell'avversario: ${lastAction || "(vuota)"}`);

// Telefono: nessuno scorrimento orizzontale.
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(200);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(overflow <= 1, `nessuno scorrimento orizzontale su telefono (eccesso ${overflow}px)`);
await page.setViewportSize({ width: 1400, height: 1000 });

await page.click("#restart-game");
await page.waitForTimeout(300);
check(errors.length === 0, `nessun errore in console${errors.length ? ": " + errors[0] : ""}`);

await browser.close(); server?.close();
process.exit(failures.length ? 1 : 0);
