// Smoke test nel browser: node scripts/smoke-browser.mjs [baseUrl]
// Senza argomento serve la cartella del progetto con un piccolo server statico.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = path.resolve(new URL("..", import.meta.url).pathname);
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
let server, base = process.argv[2];
if (!base) {
  server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html");
    // Come Vite: i file della cartella public/ si servono dalla radice (manifest, icone, service worker).
    let file = path.join(root, rel);
    if (!fs.existsSync(file)) file = path.join(root, "public", rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    // Vite trasforma "import x from './a.json'" in un modulo JS: lo stesso fa questo server per le richieste di tipo script.
    if (file.endsWith(".json") && (req.headers["sec-fetch-dest"] === "script" || rel.startsWith("/src/"))) {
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

// Mano: le carte giocabili sono evidenziate nella fase principale (la mano iniziale contiene quasi sempre una terra).
const toMain = async () => { for (let i = 0; i < 8 && (await page.textContent("#phase-name")).trim() !== "Fase principale"; i += 1) { await page.click("#legal-actions button:has-text('Avanza fase')"); await page.waitForTimeout(120); } };
for (let i = 0; i < 6; i += 1) { await page.click("#restart-game"); await page.waitForTimeout(200); await toMain(); if (await page.$(".hand-card.status-playable")) break; }
check(Boolean(await page.$(".hand-card.status-playable")) && await page.$eval("#hand-legend", el => !el.hidden), "carte giocabili evidenziate in mano con legenda");
check(Boolean(await page.$(".hand-card.status-blocked")), "le altre carte in mano sono segnate come non giocabili");
const landButton = await page.$("#legal-actions button:has-text('Gioca')");
if (landButton) { await landButton.click(); await page.waitForTimeout(150); }
const tappable = await page.$("#human-battlefield .game-card.can-tap");
if (tappable) {
  await tappable.click();
  await page.waitForTimeout(150);
  check((await page.$$eval("#human-mana .mana-token", t => t.length)) >= 1, "clic su una terra: produce mana");
  check(Boolean(await page.$("#human-hand .hand-card.status-soon, #human-hand .hand-card.status-playable, #human-hand .hand-card.status-blocked")), "dopo il mana le carte della mano hanno uno stato");
} else check(false, "nessuna terra cliccabile dopo averne giocata una");

// Carte nuove: un booster segna le carte e la collezione le evidenzia finché non si guardano.
await page.evaluate(() => { const k = "magic-alpha-campaign-v1"; const c = JSON.parse(localStorage.getItem(k) || "{}"); c.credits = 200; localStorage.setItem(k, JSON.stringify(c)); });
await page.reload();
await page.waitForSelector("#booster-list .booster-option:not(.booster-theme) button");
await page.evaluate(() => localStorage.removeItem("magic-alpha-newcards-v1"));
await page.reload();
await page.waitForSelector("#booster-list .booster-option:not(.booster-theme) button");
await (await page.$$("#booster-list .booster-option:not(.booster-theme) button"))[3].click(); // Booster Misto
await page.waitForTimeout(300);
const newInPack = await page.$$eval("#booster-result .pack-card .new-badge", n => n.length);
check(newInPack > 0, `il booster segna le carte nuove (${newInPack})`);
const newInCollection = await page.$$eval("#collection-list .collection-card.is-new", n => n.length);
check(newInCollection > 0 && !(await page.$eval("#new-cards-count", el => el.hidden)), `la collezione evidenzia le carte nuove (${newInCollection}) e il contatore è visibile`);
await page.click("#collection-list .collection-card.is-new strong");
await page.waitForTimeout(150);
await page.keyboard.press("Escape");
check((await page.$$eval("#collection-list .collection-card.is-new", n => n.length)) === newInCollection - 1, "guardare una carta nuova toglie l'evidenziazione");
// Carta singola: acquisto, messaggio e segnalazione.
await page.evaluate(() => localStorage.removeItem("magic-alpha-newcards-v1"));
await page.reload();
await page.waitForSelector("#single-offers button");
await (await page.$("#single-offers .shop-buy:not([disabled])")).click();
await page.waitForTimeout(250);
check(/^Acquistata: .+ — (NUOVA nella collezione|copia aggiuntiva)\./.test((await page.textContent("#single-result")).trim()) && (await page.$$eval("#collection-list .collection-card.is-new", n => n.length)) === 1, "acquisto di una carta singola: messaggio e carta evidenziata");
await page.click("#collection-seen");
check((await page.$$eval("#collection-list .collection-card.is-new", n => n.length)) === 0 && await page.$eval("#new-cards-count", el => el.hidden), "«Segna le nuove come viste» toglie tutte le evidenziazioni");

// Collezione: completamento e filtri.
check(/Completamento: \d+\/\d+ carte diverse \(\d+%\)/.test(await page.textContent("#collection-completion")), "completamento della collezione mostrato");
const allCards = await page.$$eval("#collection-list .collection-card", n => n.length);
await page.selectOption("#collection-type", "creature");
const creatures = await page.$$eval("#collection-list .collection-card", n => n.length);
check(creatures > 0 && creatures < allCards, `filtro per tipo: ${creatures}/${allCards}`);
await page.selectOption("#collection-type", "");
await page.fill("#collection-search", "zzzz-nessuna");
check((await page.textContent("#collection-list")).includes("Nessuna carta corrisponde"), "ricerca senza risultati");
await page.fill("#collection-search", "");
await page.check("#collection-missing");
const withMissing = await page.$$eval("#collection-list .collection-card", n => n.length);
check(withMissing > allCards && (await page.$$eval("#collection-list .collection-card.missing", n => n.length)) > 0, `«mostra le mancanti» aggiunge carte (${allCards} → ${withMissing})`);
await page.uncheck("#collection-missing");

// Mazzi salvati e completamento.
const deckSize = async () => (await page.textContent("#deck-size")).trim();
await page.fill("#deck-slot-name", "Verde di prova");
await page.click("#deck-slot-save");
check((await page.$$eval("#deck-slot-select option", o => o.map(x => x.textContent))).some(t => t.includes("Verde di prova")), "mazzo salvato con nome");
for (let i = 0; i < 12; i += 1) await page.click("#deck-list .deck-control.remove >> nth=0");
check((await deckSize()) === "28/40", `rimosse 12 carte dal mazzo (${await deckSize()})`);
await page.click("#deck-complete");
check((await deckSize()) === "40/40", `«Completa il mazzo» porta a 40 (${await deckSize()})`);
for (let i = 0; i < 12; i += 1) await page.click("#deck-list .deck-control.remove >> nth=0");
await page.click("#deck-slot-load");
check((await deckSize()) === "40/40", "caricando il mazzo salvato torna a 40 carte");
await page.reload();
await page.waitForSelector("#deck-slot-select option", { state: "attached" });
check((await page.$$eval("#deck-slot-select option", o => o.length)) === 1 && (await deckSize()) === "40/40", "il mazzo salvato resta dopo il ricaricamento");
await page.click("#deck-slot-delete");
check((await page.textContent("#deck-slot-select")).includes("Nessun mazzo salvato"), "mazzo eliminato");

// App installabile: manifest, icone e funzionamento offline con il service worker.
const manifest = await page.evaluate(async () => { const link = document.querySelector("link[rel=manifest]"); if (!link) return null; const r = await fetch(link.href); return r.ok ? r.json() : null; });
check(manifest?.display === "standalone" && manifest.icons?.length >= 2, "manifest dell'app valido");
const iconStatus = await page.evaluate(async () => (await fetch("./icon-192.png")).status);
check(iconStatus === 200, "icona dell'app raggiungibile");
await page.goto(`${base}?sw=1`);
await page.waitForSelector("#opponent-select option", { state: "attached" });
await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
await page.waitForTimeout(1500);
await page.context().setOffline(true);
await page.reload();
await page.waitForSelector("#opponent-select option", { state: "attached", timeout: 10000 });
check((await page.$$eval("#opponent-select option", o => o.length)) >= 2 && (await page.textContent("#legal-actions")).trim().length > 0, "senza rete il gioco si carica e funziona (service worker)");
await page.context().setOffline(false);
await page.goto(base);
await page.waitForSelector("#opponent-select option", { state: "attached" });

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
