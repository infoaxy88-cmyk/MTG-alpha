import cardData from "./data/cards-alpha.json";
import { CardDatabase } from "./cards/CardDatabase.js";
import { AlphaPhaseCardMapper } from "./integration/AlphaPhaseCardMapper.js";
import { AlphaPhaseCompatibility } from "./integration/AlphaPhaseCompatibility.js";
import { PhaseRuntimeLoader } from "./integration/PhaseRuntimeLoader.js";
import { formatPhaseState, summarizePhaseActions } from "./integration/PhaseStatePresenter.js";
import { PhaseLegalActionSelection } from "./integration/PhaseLegalActionSelection.js";
import { projectPhaseBoard } from "./integration/PhaseBoardRenderer.js";

const database = new CardDatabase(cardData);
const mapper = new AlphaPhaseCardMapper(database);
const compatibility = new AlphaPhaseCompatibility(mapper);
const status = document.querySelector("#status");
const fileInput = document.querySelector("#phase-data");
const deckInput = document.querySelector("#deck-list");
const opponentDeckInput = document.querySelector("#opponent-deck-list");
const buildPhasePayloadButton = document.querySelector("#build-phase-payload");
const phasePayloadReport = document.querySelector("#phase-payload-report");
const auditButton = document.querySelector("#run-audit");
const exportButton = document.querySelector("#export-deck");
const reportNode = document.querySelector("#report");
const matchesNode = document.querySelector("#matches");
const missingNode = document.querySelector("#missing");
const messageNode = document.querySelector("#message");

let phaseData = null;
let lastDeck = null;
let runtimeLoader = null;
let phaseSession = null;
let phaseCardDatabaseJson = null;
let currentLegalActions = [];
let currentActionsRevision = null;
let currentActionsPlayerId = null;
let phaseActionSelection = null;
const actionChoicesNode = document.querySelector("#phase-action-choices");

status.textContent = `Database: ${database.metadata.set?.name ?? "LEA"}\nCarte caricate: ${database.size}\nStato: catalogo locale in sola lettura`;
const runtimeReport = document.querySelector("#runtime-report");
const loadRuntimeButton = document.querySelector("#load-phase-runtime");
const resetRuntimeButton = document.querySelector("#reset-phase-runtime");
const loadLocalAssetsButton = document.querySelector("#load-local-phase-assets");
const stateReportNode = document.querySelector("#phase-state-report");
const phaseBoardNode = document.querySelector("#phase-board");
const actionsReportNode = document.querySelector("#phase-actions-report");
const refreshStateButton = document.querySelector("#refresh-phase-state");


async function loadPhaseCardData(url = "phase/card-data.json") {
  const base = new URL(document.baseURI);
  const target = new URL(url, base);
  if (target.origin !== base.origin) throw new Error("Il database Phase deve essere caricato dalla stessa origine.");
  const response = await fetch(target.href, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`Caricamento card-data fallito: HTTP ${response.status} (${target.pathname}).`);
  const data = await response.json();
  compatibility.audit(data);
  phaseData = data;
  phaseCardDatabaseJson = JSON.stringify(data);
  auditButton.disabled = false;
  document.querySelector("#build-deck").disabled = false;
  buildPhasePayloadButton.disabled = false;
  return { data, url: target.href };
}

loadLocalAssetsButton.addEventListener("click", async () => {
  loadLocalAssetsButton.disabled = true;
  try {
    const cardResult = await loadPhaseCardData();
    if (!runtimeLoader?.bridge) {
      runtimeLoader?.reset();
      runtimeLoader = new PhaseRuntimeLoader({
        baseUrl: "phase/engine_wasm.js",
        wasmUrl: "phase/engine_wasm_bg.wasm"
      });
      const runtimeResult = await runtimeLoader.load();
      runtimeReport.textContent = `Runtime Phase caricato\nModulo: ${runtimeResult.moduleUrl}\nWASM: ${runtimeResult.wasmUrl}\nExport: ${runtimeResult.exports.join(", ")}\nDatabase: ${cardResult.url}`;
      resetRuntimeButton.disabled = false;
    } else {
      runtimeReport.textContent = `Runtime già caricato.\nDatabase Phase: ${cardResult.url}\nCarte Phase caricate nel browser: ${Array.isArray(cardResult.data) ? cardResult.data.length : (cardResult.data.cards?.length ?? cardResult.data.data?.length ?? "formato indicizzato")}`;
    }
    showMessage("Asset Phase locali caricati. Esegui l'audit e genera i due mazzi di prova.", "success");
  } catch (error) {
    runtimeReport.textContent = `${error.code ?? "PHASE_LOCAL_ASSET_ERROR"}: ${error.message}`;
    showMessage("Caricamento degli asset Phase locali non riuscito. Verifica prima npm run phase:build.", "error");
  } finally { loadLocalAssetsButton.disabled = false; }
});

loadRuntimeButton.addEventListener("click", async () => {
  loadRuntimeButton.disabled = true;
  try {
    runtimeLoader?.reset();
    runtimeLoader = new PhaseRuntimeLoader({
      baseUrl: document.querySelector("#phase-module-url").value.trim(),
      wasmUrl: document.querySelector("#phase-wasm-url").value.trim()
    });
    const result = await runtimeLoader.load();
    runtimeReport.textContent = `Runtime WASM inizializzato\nModulo: ${result.moduleUrl}\nWASM: ${result.wasmUrl}\nExport funzione: ${result.exports.join(", ")}\n\nCarica il card-data Phase e inserisci un payload deck/configurazione nativo Phase per inizializzare una partita.`;
    resetRuntimeButton.disabled = false;
    showMessage("Runtime Phase caricato. Nessuna partita è stata avviata.", "success");
  } catch (error) {
    runtimeLoader = null;
    runtimeReport.textContent = `${error.code ?? "PHASE_RUNTIME_ERROR"}: ${error.message}`;
    resetRuntimeButton.disabled = true;
    showMessage("Caricamento runtime Phase non riuscito.", "error");
  } finally {
    loadRuntimeButton.disabled = false;
  }
});

resetRuntimeButton.addEventListener("click", () => {
  runtimeLoader?.reset();
  runtimeLoader = null;
  phaseSession = null;
  runtimeReport.textContent = "Runtime non caricato. Il motore Alpha continua a essere indipendente.";
  phaseGameReport.textContent = "Runtime Phase scaricato: nessuna partita attiva.";
  stateReportNode.textContent = "Nessuno stato disponibile.";
  phaseBoardNode.replaceChildren();
  actionsReportNode.textContent = "Le azioni legali appariranno qui.";
  clearActionChoices();
  document.querySelector("#read-phase-actions").disabled = true;
  refreshStateButton.disabled = true;
  document.querySelector("#end-phase-game").disabled = true;
  resetRuntimeButton.disabled = true;
  showMessage("Runtime Phase scaricato.", "info");
});


const startPhaseGameButton = document.querySelector("#start-phase-game");
const phasePlayerIdInput = document.querySelector("#phase-player-id");
const phaseGameReport = document.querySelector("#phase-game-report");
const phaseDeckPayload = document.querySelector("#phase-deck-payload");
const phaseFormatConfig = document.querySelector("#phase-format-config");
const phaseMatchConfig = document.querySelector("#phase-match-config");
const phaseSeed = document.querySelector("#phase-seed");
const phasePlayerCount = document.querySelector("#phase-player-count");

startPhaseGameButton.addEventListener("click", async () => {
  startPhaseGameButton.disabled = true;
  try {
    if (!runtimeLoader?.bridge) throw new Error("Carica prima il runtime Phase.");
    if (!phaseCardDatabaseJson) throw new Error("Carica prima il database carte Phase ed esegui l'audit.");
    const parseOptional = (raw, label) => {
      if (!raw.trim()) return null;
      try { return JSON.parse(raw); } catch (error) { throw new Error(`${label}: JSON non valido (${error.message})`); }
    };
    const deckData = parseOptional(phaseDeckPayload.value, "Deck data");
    if (deckData === null) throw new Error("Inserisci un payload deck_data nativo Phase. Il mazzo Alpha esportato non viene convertito automaticamente.");
    const formatConfig = parseOptional(phaseFormatConfig.value, "Format config");
    const matchConfig = parseOptional(phaseMatchConfig.value, "Match config");
    const seed = phaseSeed.value.trim() ? Number(phaseSeed.value) : null;
    if (seed !== null && !Number.isFinite(seed)) throw new Error("Seed non valido: inserisci un numero.");
    const playerCount = Number(phasePlayerCount.value);
    if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) throw new Error("Numero giocatori non valido (2–4).");
    phaseSession = await runtimeLoader.bridge.createGame({ cardDatabaseJson: phaseCardDatabaseJson, deckData, seed, formatConfig, matchConfig, playerCount });
    const state = runtimeLoader.bridge.wasm.get_game_state();
    clearActionChoices();
    phaseGameReport.textContent = `Partita Phase inizializzata\nSessione: ${phaseSession.sessionId}\nRevisione: ${phaseSession.revision}\nCarte caricate: ${phaseSession.loadedCardCount}\n\nRisposta iniziale completa:\n${JSON.stringify({ initResult: phaseSession.initResult, state }, null, 2)}`;
    renderPhaseState(state);
    document.querySelector("#read-phase-actions").disabled = false;
    document.querySelector("#refresh-phase-state").disabled = false;
    document.querySelector("#end-phase-game").disabled = false;
    showMessage("Partita inizializzata nel runtime Phase. Non equivale a una partita Alpha compatibile.", "success");
  } catch (error) {
    phaseGameReport.textContent = `${error.code ?? "PHASE_GAME_INIT_ERROR"}: ${error.message}`;
    showMessage("Inizializzazione partita Phase non riuscita.", "error");
  } finally { startPhaseGameButton.disabled = false; }
});

async function refreshLegalActions(playerId = Number(phasePlayerIdInput.value)) {
  if (!phaseSession || !runtimeLoader?.bridge) throw new Error("Nessuna partita Phase attiva.");
  const result = await runtimeLoader.bridge.getLegalActions(phaseSession.sessionId, playerId);
  currentLegalActions = result.actions;
  currentActionsRevision = result.revision;
  currentActionsPlayerId = playerId;
  phaseActionSelection = new PhaseLegalActionSelection(runtimeLoader.bridge);
  phaseActionSelection.setSnapshot({ sessionId: phaseSession.sessionId, playerId, revision: result.revision, actions: result.actions });
  actionsReportNode.textContent = summarizePhaseActions(result.actions, playerId, result.revision);
  renderActionChoices();
  phaseGameReport.textContent = `Azioni legali richieste per il giocatore ${playerId}.\nRevisione: ${result.revision}\nNumero azioni: ${result.actions.length}\n\nRisposta completa:\n${JSON.stringify(result, null, 2)}`;
  return result;
}

document.querySelector("#read-phase-actions").addEventListener("click", async () => {
  try {
    await refreshLegalActions();
  } catch (error) {
    actionsReportNode.textContent = `${error.code ?? "PHASE_ACTIONS_ERROR"}: ${error.message}`;
    phaseGameReport.textContent = actionsReportNode.textContent;
    clearActionChoices();
  }
});

actionChoicesNode.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action-index]");
  if (!button || button.disabled) return;
  const index = Number(button.dataset.actionIndex);
  const action = currentLegalActions[index];
  if (!action || !phaseSession || !runtimeLoader?.bridge || !phaseActionSelection) return;
  button.disabled = true;
  for (const other of actionChoicesNode.querySelectorAll("button")) other.disabled = true;
  try {
    const result = await phaseActionSelection.submit(index);
    phaseSession.revision = result.revision;
    renderPhaseState(result.state);
    phaseGameReport.textContent = `Azione accettata da Phase.\nGiocatore: ${currentActionsPlayerId}\nNuova revisione: ${result.revision}\n\nEsito: ${JSON.stringify(result.result, null, 2)}`;
    await refreshLegalActions(currentActionsPlayerId);
    showMessage("Phase ha accettato l'azione. Stato e azioni legali aggiornati.", "success");
  } catch (error) {
    phaseGameReport.textContent = `${error.code ?? "PHASE_ACTION_SUBMIT_ERROR"}: ${error.message}`;
    showMessage("Azione non applicata. Controlla l'esito restituito da Phase e aggiorna le azioni legali.", "error");
    try { await refreshLegalActions(currentActionsPlayerId ?? Number(phasePlayerIdInput.value)); }
    catch (refreshError) { actionsReportNode.textContent = `${refreshError.code ?? "PHASE_ACTIONS_ERROR"}: ${refreshError.message}`; clearActionChoices(); }
  }
});

function renderActionChoices() {
  actionChoicesNode.replaceChildren();
  if (!currentLegalActions.length) {
    const empty = document.createElement("p");
    empty.textContent = "Phase non ha restituito azioni legali per questo giocatore.";
    actionChoicesNode.append(empty);
    return;
  }
  currentLegalActions.forEach((action, index) => {
    const wrapper = document.createElement("div");
    wrapper.className = "action-choice";
    const preview = document.createElement("pre");
    preview.textContent = JSON.stringify(action, null, 2);
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.actionIndex = String(index);
    button.textContent = `Invia azione ${index + 1}`;
    wrapper.append(preview, button);
    actionChoicesNode.append(wrapper);
  });
}

function clearActionChoices() {
  currentLegalActions = [];
  currentActionsRevision = null;
  currentActionsPlayerId = null;
  phaseActionSelection?.clear();
  phaseActionSelection = null;
  if (actionChoicesNode) {
    actionChoicesNode.replaceChildren();
    const empty = document.createElement("p");
    empty.textContent = "Nessuna azione caricata.";
    actionChoicesNode.append(empty);
  }
}

refreshStateButton.addEventListener("click", () => {
  try {
    if (!phaseSession || !runtimeLoader?.bridge) throw new Error("Nessuna partita Phase attiva.");
    const state = runtimeLoader.bridge.wasm.get_game_state();
    renderPhaseState(state);
    phaseGameReport.textContent = `Stato aggiornato\n${JSON.stringify(state, null, 2)}`;
  } catch (error) { stateReportNode.textContent = `${error.code ?? "PHASE_STATE_ERROR"}: ${error.message}`; }
});

document.querySelector("#end-phase-game").addEventListener("click", () => {
  runtimeLoader?.bridge?.reset();
  phaseSession = null;
  phaseGameReport.textContent = "Partita Phase terminata. Il motore Alpha non è stato modificato.";
  stateReportNode.textContent = "Nessuno stato disponibile.";
  phaseBoardNode.replaceChildren();
  actionsReportNode.textContent = "Le azioni legali appariranno qui.";
  clearActionChoices();
  document.querySelector("#read-phase-actions").disabled = true;
  document.querySelector("#refresh-phase-state").disabled = true;
  document.querySelector("#end-phase-game").disabled = true;
  showMessage("Sessione Phase terminata.", "info");
});

function renderPhaseState(state) {
  // The visual layer is a conservative projection of Phase-native fields.
  // It does not derive game rules, card legality, combat stats, or hidden data.
  stateReportNode.textContent = formatPhaseState(state);
  renderPhaseBoard(state);
}

function renderPhaseBoard(projection) {
  const model = projectPhaseBoard(projection);
  phaseBoardNode.replaceChildren();
  const note = document.createElement("p");
  note.className = "board-note";
  note.textContent = model.note;
  phaseBoardNode.append(note);

  if (model.metadata.length) {
    const metadata = document.createElement("div");
    metadata.className = "board-meta";
    for (const field of model.metadata) {
      const chip = document.createElement("span");
      chip.className = "meta-chip";
      const key = document.createElement("strong");
      key.textContent = field.key;
      const value = document.createElement("span");
      value.textContent = field.value;
      chip.append(key, value);
      metadata.append(chip);
    }
    phaseBoardNode.append(metadata);
  }

  if (model.players.length) {
    const players = document.createElement("div");
    players.className = "players-board";
    model.players.forEach((player, index) => {
      const panel = document.createElement("section");
      panel.className = "player-board";
      const heading = document.createElement("h4");
      heading.textContent = player.label || `Giocatore ${index + 1}`;
      panel.append(heading);
      appendFields(panel, player.fields);
      appendZones(panel, player.zones);
      if (!player.fields.length && !player.zones.length) appendRaw(panel, player.raw, "Dettagli giocatore");
      players.append(panel);
    });
    phaseBoardNode.append(players);
  }
  appendZones(phaseBoardNode, model.globalZones);
  if (!model.hasStructuredData) appendRaw(phaseBoardNode, projection, "Proiezione Phase completa");
}

function appendFields(parent, fields) {
  if (!fields.length) return;
  const list = document.createElement("dl");
  list.className = "field-list";
  for (const field of fields) {
    const term = document.createElement("dt"); term.textContent = field.key;
    const value = document.createElement("dd"); value.textContent = field.value;
    list.append(term, value);
  }
  parent.append(list);
}

function appendZones(parent, zones) {
  for (const zone of zones) {
    const section = document.createElement("section");
    section.className = "zone-panel";
    const heading = document.createElement("h5");
    heading.textContent = `${zone.name} · ${zone.items.length}`;
    section.append(heading);
    if (!zone.items.length) {
      const empty = document.createElement("p"); empty.className = "zone-empty"; empty.textContent = "Vuota"; section.append(empty);
    } else {
      const grid = document.createElement("div"); grid.className = "zone-items";
      for (const item of zone.items) {
        const card = document.createElement("article"); card.className = "zone-item";
        const label = document.createElement("strong"); label.textContent = item.label;
        card.append(label);
        if (item.raw && typeof item.raw === "object") appendRaw(card, item.raw, "Dati elemento");
        grid.append(card);
      }
      section.append(grid);
    }
    parent.append(section);
  }
}

function appendRaw(parent, value, label) {
  const details = document.createElement("details"); details.className = "raw-details";
  const summary = document.createElement("summary"); summary.textContent = label;
  const pre = document.createElement("pre"); pre.textContent = formatPhaseState(value);
  details.append(summary, pre); parent.append(details);
}

function showMessage(message, kind = "info") {
  messageNode.textContent = message;
  messageNode.dataset.kind = kind;
}

function parseDeck(text) {
  return text.split(/[\n,;]+/).map(line => line.trim()).filter(Boolean).map(line => {
    const match = line.match(/^(?:(\d+)\s*[x×]?\s+)?(LEA-\d{3})$/i);
    if (!match) throw new Error(`Riga non valida: “${line}”. Usa, ad esempio, “4 LEA-002”.`);
    return { cardId: match[2].toUpperCase(), count: Number(match[1] ?? 1) };
  });
}

function renderList(target, entries, emptyText) {
  target.replaceChildren();
  if (!entries.length) {
    const item = document.createElement("li");
    item.textContent = emptyText;
    target.append(item);
    return;
  }
  for (const entry of entries) {
    const item = document.createElement("li");
    item.textContent = `${entry.alphaId} — ${entry.name}`;
    target.append(item);
  }
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  try {
    phaseData = JSON.parse(await file.text());
    // Validate now so malformed files fail before the audit action.
    compatibility.audit(phaseData);
    phaseCardDatabaseJson = JSON.stringify(phaseData);
    showMessage(`Database Phase caricato: ${file.name}`, "success");
    auditButton.disabled = false;
    document.querySelector("#build-deck").disabled = false;
    buildPhasePayloadButton.disabled = false;
    exportButton.disabled = true;
  } catch (error) {
    phaseData = null;
    phaseCardDatabaseJson = null;
    auditButton.disabled = true;
    document.querySelector("#build-deck").disabled = true;
    buildPhasePayloadButton.disabled = true;
    exportButton.disabled = true;
    showMessage(`Impossibile caricare il JSON: ${error.message}`, "error");
  }
});

auditButton.addEventListener("click", () => {
  if (!phaseData) return;
  try {
    const report = compatibility.audit(phaseData);
    reportNode.textContent = `Catalogo Alpha: ${report.alphaCatalogueCards} carte\nRecord Phase: ${report.phaseCardRecords}\nNomi distinti Phase: ${report.distinctPhaseNames}\nCorrispondenze: ${report.nameMatches}\nNomi mancanti: ${report.missingNames}\nAmbito: sola corrispondenza del nome; nessuna compatibilità di regole implicata.`;
    renderList(matchesNode, report.matches, "Nessuna corrispondenza.");
    renderList(missingNode, report.missing, "Nessuna carta mancante.");
    showMessage("Audit completato. La presenza nel catalogo non certifica il supporto delle regole.", "success");
    exportButton.disabled = true;
    lastDeck = null;
  } catch (error) {
    showMessage(error.message, "error");
  }
});

for (const input of [deckInput, opponentDeckInput]) input.addEventListener("input", () => {
  exportButton.disabled = true;
  lastDeck = null;
});

buildPhasePayloadButton.addEventListener("click", () => {
  if (!phaseData) return;
  try {
    const playerEntries = compatibility.buildCommonCardDeck(phaseData, parseDeck(deckInput.value), { minimumMatches: 1 });
    const opponentEntries = compatibility.buildCommonCardDeck(phaseData, parseDeck(opponentDeckInput.value), { minimumMatches: 1 });
    const playerIds = playerEntries.included.map(({ cardId, count }) => ({ cardId, count }));
    const opponentIds = opponentEntries.included.map(({ cardId, count }) => ({ cardId, count }));
    const payload = mapper.buildNameDeckList({
      player: { mainDeck: playerIds },
      opponent: { mainDeck: opponentIds }
    });
    document.querySelector("#phase-deck-payload").value = JSON.stringify(payload, null, 2);
    phasePayloadReport.textContent = `DeckList Phase generato dalla revisione fissata.
Carte giocatore: ${payload.player.main_deck.length}
Carte avversario: ${payload.opponent.main_deck.length}
Carte escluse giocatore: ${playerEntries.excludedCopies}
Carte escluse avversario: ${opponentEntries.excludedCopies}

La presenza nel catalogo non certifica la compatibilità delle regole. Phase applicherà inoltre la propria validazione del formato.`;
    showMessage("Payload deck_data Phase generato. Verifica le liste prima di inizializzare.", "success");
  } catch (error) {
    phasePayloadReport.textContent = `${error.code ?? "PHASE_DECK_BUILD_ERROR"}: ${error.message}`;
    showMessage("Generazione deck_data non riuscita.", "error");
  }
});

document.querySelector("#build-deck").addEventListener("click", () => {
  if (!phaseData) return;
  try {
    const entries = parseDeck(deckInput.value);
    lastDeck = compatibility.buildCommonCardDeck(phaseData, entries, { minimumMatches: 1 });
    reportNode.textContent += `\n\nMazzo prova: ${lastDeck.includedCopies} copie incluse, ${lastDeck.excludedCopies} escluse.`;
    showMessage("Mazzo comune generato. Puoi esportare il payload JSON.", "success");
    exportButton.disabled = false;
  } catch (error) {
    lastDeck = null;
    exportButton.disabled = true;
    showMessage(error.message, "error");
  }
});

exportButton.addEventListener("click", () => {
  if (!lastDeck) return;
  const blob = new Blob([JSON.stringify(lastDeck, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "alpha-phase-test-deck.json";
  anchor.click();
  URL.revokeObjectURL(url);
});
