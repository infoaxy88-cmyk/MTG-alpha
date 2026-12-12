import cardData from "./data/cards-alpha.json";
import { CardDatabase } from "./cards/CardDatabase.js";
import { GameState } from "./engine/GameState.js";
import { ZoneManager } from "./engine/ZoneManager.js";
import { TurnManager } from "./engine/TurnManager.js";
import { ManaManager } from "./engine/ManaManager.js";
import { GameController } from "./engine/GameController.js";
import { runDemoAiTurn } from "./engine/DemoAiRunner.js";
import { createDemoAiStrategy } from "./engine/DemoAiStrategy.js";
import { CampaignProgression } from "./campaign/CampaignProgression.js";
import { OpponentLadder } from "./campaign/OpponentLadder.js";
import { getOpponentById, buildOpponentDeck, getOpponentAdvantage, describeOpponentAdvantage, getVictoryReward } from "./campaign/OpponentRegistry.js";
import { CampaignShop } from "./campaign/CampaignShop.js";
import { DeckBuilder, DECK_SIZE, isBasicLand } from "./campaign/DeckBuilder.js";
import { exportSaves, importSaves } from "./campaign/SaveBackup.js";
import { getAutoPassAction, describeStack, describePriority } from "./ui/PriorityHelpers.js";
import { getHandStatuses } from "./ui/PlayableHelpers.js";
import { buildCombatUi, getCardInteraction } from "./ui/CombatSelection.js";
import { DeckLibrary } from "./campaign/DeckLibrary.js";
import { NewCardsTracker } from "./campaign/NewCardsTracker.js";
import { COLOR_FILTERS, TYPE_FILTERS, RARITY_FILTERS, COST_FILTERS, buildCollectionEntries, filterCollection, getCompletion } from "./campaign/CollectionView.js";

const db = new CardDatabase(cardData);
const campaign = new CampaignProgression();
const shop = new CampaignShop({ cardDatabase: db });
let matchRecorded = false;
let lastEarned = 0;
let selectedTheme = "R";
// Sfida libera: si può affrontare qualsiasi avversario; il duello non assegna crediti, sblocchi né registro.
let practiceMode = false, practiceOpponentId = null, duelIsPractice = false;
try { practiceMode = localStorage.getItem("magic-alpha-practice") === "1"; } catch {}
const ladder = new OpponentLadder();
const HUMAN = "human";
const AI = "opponent"; // id del giocatore automatico; nome, mazzo e stile vengono dal profilo scelto
const aiStyleLabels = { aggressive: "stile aggressivo", cautious: "stile prudente" };
let state, zones, turns, mana, controller, deckBuilder, duelOpponent, aiStrategy;
let actionBusy = false;
// Azioni legali del giocatore (calcolate una volta per disegno), selezione di combattimento e suggerimento temporaneo.
let currentActions = [], combatUi = buildCombatUi([]), selectedAttackerId = null, hintOverride = "";
const deckLibrary = new DeckLibrary();
const newCards = new NewCardsTracker();
const collectionFilters = { query: "", color: "", type: "", rarity: "", cost: "", showMissing: false };
let selectedDeckSlot = "";
const $ = (id) => document.getElementById(id);
const phaseNames = { untap:"STAP", upkeep:"Mantenimento", draw:"Pesca", main:"Fase principale", declare_attackers:"Dichiarazione attaccanti", declare_blockers:"Dichiarazione bloccanti", combat_damage:"Danni da combattimento", discard:"Scarto", end:"Fine turno" };
const manaSymbols = ["W","U","B","R","G","C"];

function cardId(name) {
  const card = db.getByName(name)[0];
  if (!card) throw new Error(`Carta non trovata nel catalogo Alpha: ${name}`);
  return card.id;
}
function buildDeck(landName, creatures) {
  const ids = [];
  for (let i=0;i<20;i++) ids.push(cardId(landName));
  for (const [name,count] of creatures) for (let i=0;i<count;i++) ids.push(cardId(name));
  if (ids.length !== 40) throw new Error(`Il mazzo ${landName} contiene ${ids.length} carte invece di 40.`);
  return ids;
}
function shuffle(items) {
  for (let i=items.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [items[i],items[j]]=[items[j],items[i]]; }
  return items;
}
const starterDeck = buildDeck("Forest",[["Llanowar Elves",4],["Grizzly Bears",4],["Elvish Archers",4],["Giant Spider",4],["Craw Wurm",4]]);
shop.ensureStarterInventory(starterDeck);
deckBuilder = new DeckBuilder({ cardDatabase: db, shop, initialDeck: starterDeck });

function updateOpponentLabels() {
  const o = duelOpponent;
  $("duel-subhead").textContent = `Duello contro ${o.name}`;
  $("opponent-name").textContent = o.name;
  $("opponent-avatar").textContent = o.initial;
  $("life-opponent-name").textContent = o.name;
  $("life-opponent-avatar").textContent = o.initial;
  $("ai-summary").textContent = `Avversario automatico · ${o.colorLabel} · ${aiStyleLabels[o.aiStyle] ?? o.aiStyle}${describeOpponentAdvantage(o)?` · ${describeOpponentAdvantage(o)}`:""}`;
}
function setupGame() {
  matchRecorded = false;
  lastOpponentAction = "";
  duelIsPractice = practiceMode;
  duelOpponent = practiceMode ? (getOpponentById(practiceOpponentId) ?? ladder.getSelected()) : ladder.getSelected();
  state = new GameState({ players:[{id:HUMAN,name:"Tu"},{id:AI,name:duelOpponent.name}], activePlayerId:HUMAN });
  zones = new ZoneManager(state,db);
  mana = new ManaManager(state);
  turns = new TurnManager(state,{zoneManager:zones,manaManager:mana,cardDatabase:db,clearManaOnPhaseChange:true});
  controller = new GameController({gameState:state,zoneManager:zones,turnManager:turns,cardDatabase:db,manaManager:mana});
  aiStrategy = createDemoAiStrategy({ state, cardDatabase:db, aiPlayerId:AI, style:duelOpponent.aiStyle });
  updateOpponentLabels();
  const humanDeck = deckBuilder.getDeck();
  if (!deckBuilder.getValidation().valid) throw new Error("Il mazzo deve contenere esattamente 40 carte valide prima di iniziare il duello.");
  const aiDeck = buildOpponentDeck(duelOpponent, db);
  for (const id of shuffle(humanDeck)) zones.createInstance(id,HUMAN,"library");
  for (const id of shuffle(aiDeck)) zones.createInstance(id,AI,"library");
  // If the edited deck contains Llanowar Elves, keep one in the opening hand for the mana demo.
  const elfId = state.getPlayer(HUMAN).zones.library.find(id => state.cards[id]?.cardId === cardId("Llanowar Elves"));
  if (elfId) zones.move(elfId,"hand");
  while (state.getPlayer(HUMAN).zones.hand.length < 7) zones.move(state.getPlayer(HUMAN).zones.library[0],"hand");
  const advantage=getOpponentAdvantage(duelOpponent);
  state.getPlayer(AI).life=advantage.life;
  for (let i=0;i<advantage.openingHand;i++) zones.move(state.getPlayer(AI).zones.library[0],"hand");
  actionBusy=false;
  logLines=[];
  addLog(`Partita iniziata contro ${duelOpponent.name}. Tu hai pescato sette carte${advantage.openingHand!==7?`, l'avversario ${advantage.openingHand}`:""}.${advantage.life!==20?` L'avversario parte con ${advantage.life} punti vita.`:""}`);
  render();
}
let logLines=[];
function addLog(line) { logLines.unshift(line); logLines=logLines.slice(0,80); }
let lastOpponentAction = "";
// Solo questi eventi diventano «ultima azione dell'avversario», con testo in italiano: gli altri restano nel registro.
const LAST_ACTION_TEXT = { land_played:"ha giocato una terra", permanent_cast:"ha lanciato", spell_cast:"ha lanciato", attacker_declared:"attacca con", blocker_declared:"blocca con", spell_resolved:"magia risolta:", permanent_spell_resolved:"è entrato in campo:", creature_destroyed:"creatura distrutta:", activated_ability_resolved:"ha attivato un'abilità di", player_lost:"ha perso la partita" };
function cardLabel(instance) { return db.getById(instance.cardId)?.name ?? instance.cardId; }
const abilityLabels = {
  "First strike":"Attacco improvviso", Flying:"Volare", Trample:"Travolgere",
  Reach:"Raggiungere", Defender:"Difensore", Banding:"Aggregare",
  Regenerate:"Rigenerare", Heal:"Prevenire danno", Protection:"Protezione",
  Vigilance:"Vigilanza", Haste:"Rapidità", Landwalk:"Passa-terre",
  Forestwalk:"Passa-foreste", Swampwalk:"Passa-paludi", Enchant:"Incanta"
};
const abilityDescriptions = {
  "First strike":"Attacco improvviso: questa creatura infligge danno da combattimento prima delle creature senza questa abilità.",
  Flying:"Volare: può essere bloccata solo da creature con volare o raggiungere.",
  Trample:"Travolgere: il danno in eccesso può essere assegnato al giocatore in difesa.",
  Reach:"Raggiungere: può bloccare creature con volare.",
  Defender:"Difensore: questa creatura non può attaccare.",
  Banding:"Aggregare: modifica l'assegnazione dei danni in combattimento per le bande.",
  Regenerate:"Rigenerare: il prossimo evento di distruzione può essere sostituito, secondo le regole applicabili.",
  Heal:"Prevenire danno: abilità o effetto relativo alla prevenzione/rimozione del danno.",
  Protection:"Protezione: limita danni, bersagliamento, blocchi e assegnazioni secondo la qualità indicata sulla carta.",
  Vigilance:"Vigilanza: attaccare non fa TAPpare questa creatura.",
  Haste:"Rapidità: può attaccare e usare abilità con TAP anche se non è sotto il tuo controllo dall'inizio del turno.",
  Landwalk:"Passa-terre: non può essere bloccata se il giocatore in difesa controlla la terra indicata.",
  Forestwalk:"Passa-foreste: non può essere bloccata se il giocatore in difesa controlla una Foresta.",
  Swampwalk:"Passa-paludi: non può essere bloccata se il giocatore in difesa controlla una Palude.",
  Enchant:"Incanta: indica il tipo di permanente o oggetto che questa Aura può incantare."
};

function ownMainWindow() {
  return state.status === "in_progress" && state.turn.activePlayerId === HUMAN && /^main/.test(state.turn.phase) && !state.priority?.open;
}
function blockerAssignments() {
  const map = new Map(); // bloccante → attaccanti bloccati
  for (const [attackerId, value] of Object.entries(state?.combat?.blockers ?? {})) {
    for (const blockerId of (Array.isArray(value) ? value : value ? [value] : [])) map.set(blockerId, [...(map.get(blockerId) ?? []), attackerId]);
  }
  return map;
}
function activateInteraction(interaction, instance) {
  if (actionBusy || state.status !== "in_progress") return;
  if (interaction.kind === "action") { selectedAttackerId = null; performHumanAction(interaction.action); return; }
  if (interaction.kind === "select-attacker") { selectedAttackerId = selectedAttackerId === instance.instanceId ? null : instance.instanceId; render(); return; }
  hintOverride = interaction.kind === "needs-attacker" ? "Scegli prima l'attaccante avversario da bloccare (bordo rosso)." : "Questa creatura non può bloccare l'attaccante scelto.";
  render();
}
function cardElement(instance, owner, zone = "battlefield") {
  const def=db.getById(instance.cardId); const isLand=/\bLand\b/i.test(def?.type??"");
  const node=document.createElement("div");
  const attacking=state?.combat?.attackers?.includes(instance.instanceId);
  node.className=`game-card ${owner===AI?"red":""} ${isLand?"land":""} ${instance.tapped?"tapped":""} ${attacking?"attacking":""}`;
  node.tabIndex=0;
  node.setAttribute("role","button");
  // Sul campo, in certe fasi, un clic fa qualcosa (attaccare, bloccare, toccare una terra): l'anteprima passa al pulsante «i».
  const interaction=zone==="battlefield"?getCardInteraction({ui:combatUi,instanceId:instance.instanceId,mine:owner===HUMAN,selectedAttackerId,canTapForMana:ownMainWindow()}):null;
  const label=def?.name??instance.cardId;
  if(interaction){
    const cls={attack:"can-attack",block:"can-block",tap:"can-tap",attacker:"pick-attacker"}[interaction.role]??(interaction.kind==="cannot-block"?"cannot-block":"");
    if(cls)node.classList.add(cls);
    if(interaction.kind==="select-attacker"&&selectedAttackerId===instance.instanceId)node.classList.add("selected");
    const hints={attack:"Clicca per attaccare con questa creatura",block:"Clicca per bloccare con questa creatura",tap:"Clicca per toccare e ottenere mana",attacker:"Clicca per scegliere questo attaccante, poi la creatura che lo blocca"};
    node.title=interaction.kind==="cannot-block"?"Non può bloccare l'attaccante scelto":(hints[interaction.role]??"");
    node.setAttribute("aria-label",`${node.title}: ${label}`);
    node.classList.add("interactive");
    node.addEventListener("click",()=>activateInteraction(interaction,instance));
    node.addEventListener("keydown",event=>{if(event.target===node&&(event.key==="Enter"||event.key===" ")){event.preventDefault();activateInteraction(interaction,instance);}});
    const info=document.createElement("button");info.type="button";info.className="card-info";info.textContent="i";info.title="Dettagli della carta";info.setAttribute("aria-label",`Dettagli di ${label}`);
    info.addEventListener("click",event=>{event.stopPropagation();openCardPreview(def);});
    info.addEventListener("keydown",event=>event.stopPropagation());
    node.append(info);
  }else{
    node.setAttribute("aria-label",`Visualizza carta ${label}`);
    node.title="Clicca per visualizzare la carta";
    node.addEventListener("click",()=>openCardPreview(def));
    node.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openCardPreview(def);}});
  }
  const blocking=zone==="battlefield"?blockerAssignments().get(instance.instanceId):null;
  if(blocking?.length){const tag=document.createElement("span");tag.className="block-tag";tag.textContent=`BLOCCA ${blocking.map(id=>`#${String(id).replace(/^card-/,"")}`).join(" ")}`;node.append(tag);}
  const name=document.createElement("div"); name.className="card-name"; name.textContent=def?.name??instance.cardId;
  const type=document.createElement("div"); type.className="card-type"; type.textContent=def?.type??"Carta";
  const stats=document.createElement("div"); stats.className="card-stats";
  stats.textContent=/\bCreature\b/i.test(def?.type??"")?`${def.power??"?"}/${def.toughness??"?"}`:(def?.manaCost??"");
  node.append(name,type);
  // Numero della carta (lo stesso che compare nei pulsanti «Blocca … #N»), in basso a sinistra.
  const number=document.createElement("span"); number.className="card-number"; number.textContent=`#${String(instance.instanceId).replace(/^card-/,"")}`;
  number.title="Numero della carta: lo stesso dei pulsanti di blocco"; node.append(number);
  if(attacking){const tag=document.createElement("span");tag.className="attack-tag";tag.textContent="ATTACCA";node.append(tag);}
  const abilities=Array.isArray(def?.abilities)?def.abilities.filter(Boolean):[];
  if(abilities.length){
    const abilityList=document.createElement("div"); abilityList.className="card-abilities";
    for(const ability of abilities){
      const chip=document.createElement("span"); chip.className="ability-chip";
      chip.textContent=abilityLabels[ability]??ability;
      chip.title=abilityDescriptions[ability]??`Abilità: ${ability}`;
      abilityList.append(chip);
    }
    node.append(abilityList);
  }
  node.append(stats);
  if(instance.tapped){const tap=document.createElement("span");tap.textContent="TAP";tap.style.cssText="position:absolute;right:5px;top:5px;font:8px 'DM Mono';color:#fff";node.append(tap);} return node;
}
function makeCardPreviewInteractive(node, card, hint="Clicca per visualizzare i dettagli della carta") {
  node.classList.add("card-preview-trigger");
  node.tabIndex = 0;
  node.setAttribute("role", "button");
  node.setAttribute("aria-label", `Visualizza dettagli di ${card?.name ?? "carta"}`);
  node.title = hint;
  // Un pulsante annidato (es. "Vendi") non deve aprire l'anteprima né perdere Invio/Spazio.
  const fromInnerControl = event => { const control = event.target.closest?.("button, a, input, select"); return Boolean(control) && control !== node; };
  node.addEventListener("click", event => { if (!fromInnerControl(event)) openCardPreview(card); });
  node.addEventListener("keydown", event => {
    if (fromInnerControl(event)) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openCardPreview(card);
    }
  });
  return node;
}

function openCardPreview(def) {
  if(!def)return;
  const overlay=$("card-preview-overlay");
  $("card-preview-name").textContent=def.name??"Carta sconosciuta";
  $("card-preview-cost").textContent=def.manaCost||"Nessun costo di mana";
  $("card-preview-rarity").textContent=rarityLabel(def.rarity);
  const creatureStats=$("card-preview-stats");
  const isCreature=/\bCreature\b/i.test(def.type??"");
  creatureStats.hidden=!isCreature;
  $("card-preview-pt").textContent=isCreature?`${def.power??"?"}/${def.toughness??"?"}`:"—";
  const abilities=$("card-preview-abilities");
  abilities.replaceChildren();
  const keywords=Array.isArray(def.abilities)?def.abilities.filter(Boolean):[];
  if(keywords.length){
    const chips=document.createElement("div");chips.className="preview-ability-chips";
    for(const ability of keywords){
      const chip=document.createElement("span");chip.className="ability-chip";
      chip.textContent=abilityLabels[ability]??ability;
      chip.title=abilityDescriptions[ability]??`Abilità: ${ability}`;
      chips.append(chip);
    }
    abilities.append(chips);
  }
  const rulesText=def.originalText||def.normalizedText||"Nessuna abilità o testo di regole registrato.";
  const rules=document.createElement("p");rules.className="preview-rules-text";rules.textContent=rulesText;
  abilities.append(rules);
  overlay.hidden=false;
  $("card-preview-close").focus();
}
function closeCardPreview(){
  const overlay=$("card-preview-overlay");
  overlay.hidden=true;
}

function renderZone(targetId,playerId,zone) {
  const target=$(targetId); target.replaceChildren(); const player=state.getPlayer(playerId);
  const instances=player.zones[zone].map(id=>state.cards[id]).filter(Boolean);
  // Ordinamento esclusivamente visivo: le terre precedono gli altri permanenti,
  // mantenendo l'ordine relativo delle carte all'interno dei due gruppi.
  if(zone==="battlefield") instances.sort((a,b)=>{
    const aLand=/\bLand\b/i.test(db.getById(a.cardId)?.type??"");
    const bLand=/\bLand\b/i.test(db.getById(b.cardId)?.type??"");
    return Number(bLand)-Number(aLand);
  });
  if(!instances.length){const empty=document.createElement("span");empty.className="empty";empty.textContent=zone==="hand"?"Mano vuota":"Nessun permanente";target.append(empty);return;}
  for(const instance of instances) target.append(cardElement(instance,playerId,"battlefield"));
}
function renderHand() {
  const target=$("human-hand"); target.replaceChildren(); const hand=zones.getInstances(HUMAN,"hand");
  $("hand-count").textContent=`${hand.length} carte`;
  if(!hand.length){const empty=document.createElement("span");empty.className="empty";empty.textContent="Nessuna carta in mano";target.append(empty);return;}
  const statuses=getHandStatuses({state,actions:currentActions,hand,getDefinition:item=>db.getById(item.cardId),playerId:HUMAN});
  $("hand-legend").hidden=!statuses.size;
  for(const instance of hand){const def=db.getById(instance.cardId);const node=cardElement(instance,HUMAN,"hand");node.classList.add("hand-card");
    const status=statuses.get(instance.instanceId);
    if(status){node.classList.add(`status-${status.status}`);node.title=`${def.name}: ${status.reason}`;}const cost=document.createElement("div");cost.className="card-cost";cost.textContent=def.manaCost??"—";node.insertBefore(cost,node.children[0]);target.append(node);}
}
function renderMana() {
  const player=state.getPlayer(HUMAN); const target=$("human-mana");target.replaceChildren();let total=0;
  for(const symbol of manaSymbols){const amount=player.manaPool[symbol]??0;total+=amount;for(let i=0;i<amount;i++){const token=document.createElement("span");token.className=`mana-token ${symbol}`;token.textContent=symbol;target.append(token);}}
  if(!total) target.textContent="Nessun mana";
  $("land-count").textContent=`${player.zones.battlefield.filter(id=>/\bLand\b/i.test(db.getById(state.cards[id].cardId)?.type??"")).length} terre sul campo`;
}
function actionClass(action){if(["advance_phase","finish_attackers","finish_blockers","pass_priority"].includes(action.type))return "phase";if(["declare_attacker","declare_blocker","finish_attackers","finish_blockers"].includes(action.type))return "combat";return "secondary";}
function renderActions(){
  const target=$("legal-actions");target.replaceChildren();
  if(state.status!=="in_progress"){$("action-count").textContent="Partita conclusa";const p=document.createElement("p");p.className="empty";p.textContent=state.winnerId===HUMAN?"Hai vinto!":`${duelOpponent.name} ha vinto.`;target.append(p);return;}
  const actions=currentActions;$("action-count").textContent=`${actions.length} ${actions.length===1?"azione":"azioni"}`;
  if(!actions.length){const p=document.createElement("p");p.className="empty";p.textContent="Nessuna azione disponibile in questo momento.";target.append(p);return;}
  for(const action of actions){const button=document.createElement("button");button.className=`action-button ${actionClass(action)}`;button.textContent=action.label??action.type;button.disabled=actionBusy;button.addEventListener("click",()=>performHumanAction(action));target.append(button);}
}
function rarityLabel(rarity) { return ({ common:"Comune", uncommon:"Non comune", rare:"Rara" })[rarity] ?? rarity ?? "—"; }
function deckErrorMessage(reason) {
  return ({ deck_full:"Il mazzo contiene già 40 carte.", not_owned:"Non possiedi altre copie di questa carta.", copy_limit:"Sono consentite al massimo quattro copie delle carte non-terra base.", not_in_deck:"Questa carta non è presente nel mazzo.", unknown_card:"Carta non riconosciuta.", banned:"Questa carta è bandita: il motore non la supporta." })[reason] ?? "Operazione non valida.";
}
function renderDeckEditor() {
  const validation = deckBuilder.getValidation();
  $("deck-size").textContent = `${validation.count}/${DECK_SIZE}`;
  $("deck-progress").style.width = `${Math.min(100, validation.count / DECK_SIZE * 100)}%`;
  $("deck-validation").textContent = validation.valid
    ? "Mazzo valido: pronto per il prossimo duello."
    : `Mancano ${validation.remaining} carte per completare il mazzo.`;
  $("deck-validation").className = validation.valid ? "deck-validation valid" : "deck-validation";
  const deckTarget = $("deck-list");
  deckTarget.replaceChildren();
  const entries = deckBuilder.getDeckEntries();
  if (!entries.length) {
    const empty = document.createElement("span"); empty.className = "empty"; empty.textContent = "Il mazzo è vuoto."; deckTarget.append(empty);
  }
  for (const entry of entries) {
    const row = document.createElement("div"); row.className = "deck-entry";
    const details = document.createElement("div"); details.className = "deck-entry-details";
    const name = document.createElement("strong"); name.textContent = entry.card.name;
    const meta = document.createElement("span"); meta.textContent = `${entry.card.type}${isBasicLand(entry.card) ? " · Terra base" : ""}`;
    details.append(name, meta);
    makeCardPreviewInteractive(details, entry.card);
    const quantity = document.createElement("b"); quantity.textContent = `×${entry.count}`;
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "deck-control remove"; remove.textContent = "−"; remove.title = `Rimuovi ${entry.card.name}`;
    remove.addEventListener("click", () => { deckBuilder.removeCard(entry.cardId); $("deck-feedback").textContent = "Carta rimossa dal mazzo."; render(); });
    row.append(details, quantity, remove); deckTarget.append(row);
  }

  const availableTarget = $("deck-collection");
  availableTarget.replaceChildren();
  const query = $("deck-search").value.trim().toLocaleLowerCase("it");
  const inventory = shop.getInventory().filter(entry => !query || entry.card.name.toLocaleLowerCase("it").includes(query) || entry.card.type.toLocaleLowerCase("it").includes(query));
  if (!inventory.length) {
    const empty = document.createElement("span"); empty.className = "empty"; empty.textContent = "Nessuna carta corrisponde alla ricerca."; availableTarget.append(empty);
  }
  for (const entry of inventory) {
    const inDeck = deckBuilder.getCount(entry.cardId);
    const basic = isBasicLand(entry.card);
    const row = document.createElement("div"); row.className = "deck-entry available";
    const details = document.createElement("div"); details.className = "deck-entry-details";
    const name = document.createElement("strong"); name.textContent = entry.card.name;
    const meta = document.createElement("span"); meta.textContent = `${entry.card.type} · possedute ${entry.count} · nel mazzo ${inDeck}${basic ? " · terra base" : ""}`;
    details.append(name, meta);
    makeCardPreviewInteractive(details, entry.card);
    const add = document.createElement("button"); add.type = "button"; add.className = "deck-control add"; add.textContent = "+"; add.title = `Aggiungi ${entry.card.name}`;
    add.disabled = validation.count >= DECK_SIZE || inDeck >= entry.count || (!basic && inDeck >= 4);
    add.addEventListener("click", () => {
      const result = deckBuilder.addCard(entry.cardId);
      $("deck-feedback").textContent = result.ok ? `${entry.card.name} aggiunta al mazzo.` : deckErrorMessage(result.reason);
      render();
    });
    row.append(details, add); availableTarget.append(row);
  }
}

function describeBooster(type) {
  const labels = { common: ["comune", "comuni"], uncommon: ["non comune", "non comuni"], rare: ["rara", "rare"], land: ["terra base", "terre base"] };
  return Object.entries(type.slots).map(([group, count]) => `${count} ${labels[group]?.[count === 1 ? 0 : 1] ?? group}`).join(", ") + (type.slots.land ? " casuali" : "");
}

function inventoryCounts() { return Object.fromEntries(shop.getInventory().map(entry => [entry.cardId, entry.count])); }
function showPack(title, cards, before) {
  const summary = newCards.record(cards, id => before[id] ?? 0);
  const target = $("booster-result");
  target.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = `${title} aperto (${cards.length} carte)`;
  const freshCount = summary.filter(item => item.fresh).length;
  const note = document.createElement("span");
  note.className = "pack-note";
  note.textContent = freshCount ? ` · ${freshCount} ${freshCount === 1 ? "carta nuova" : "carte nuove"} per la tua collezione` : " · nessuna carta nuova";
  const list = document.createElement("ul");
  list.className = "pack-list";
  for (const item of summary) {
    const card = db.getById(item.cardId);
    const li = document.createElement("li");
    li.className = `pack-card rarity-${card.rarity}${item.fresh ? " is-new" : ""}`;
    li.textContent = `${item.added > 1 ? `${item.added}× ` : ""}${card.name}`;
    if (item.fresh) { const badge = document.createElement("span"); badge.className = "new-badge"; badge.textContent = "NUOVA"; li.append(badge); }
    makeCardPreviewInteractive(li, card);
    list.append(li);
  }
  target.append(heading, note, list);
}
function updateNewCardsCount() {
  const owned = new Set(shop.getInventory().map(entry => entry.cardId));
  const count = newCards.count(id => owned.has(id));
  const badge = $("new-cards-count");
  badge.hidden = !count;
  badge.textContent = count ? `${count} ${count === 1 ? "nuova" : "nuove"}` : "";
  $("collection-seen").hidden = !count;
}
function renderCollection() {
  const inventory = shop.getInventory();
  const collectible = shop.getCollectibleCards();
  const completion = getCompletion(collectible, inventory);
  $("collection-count").textContent = `${shop.getCollectionSize()} carte · ${inventory.length} nomi`;
  const labels = { common: "comuni", uncommon: "non comuni", rare: "rare" };
  $("collection-completion").textContent = `Completamento: ${completion.have}/${completion.total} carte diverse (${completion.percent}%) · ${Object.entries(labels).map(([key, label]) => `${completion.byRarity[key]?.have ?? 0}/${completion.byRarity[key]?.total ?? 0} ${label}`).join(" · ")}`;
  $("collection-progress-fill").style.width = `${completion.percent}%`;
  const owned = new Set(inventory.map(entry => entry.cardId));
  const entries = filterCollection(buildCollectionEntries({ inventory, collectible, showMissing: collectionFilters.showMissing }), collectionFilters)
    .sort((a, b) => Number(Boolean(newCards.get(b.cardId) && owned.has(b.cardId))) - Number(Boolean(newCards.get(a.cardId) && owned.has(a.cardId))));
  const target = $("collection-list"); target.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement("span"); empty.className = "empty";
    empty.textContent = inventory.length ? "Nessuna carta corrisponde ai filtri." : "Non possiedi ancora carte aggiuntive.";
    target.append(empty);
  }
  for (const entry of entries) {
    const mark = owned.has(entry.cardId) ? newCards.get(entry.cardId) : null;
    const item = document.createElement("div"); item.className = `collection-card${mark ? " is-new" : ""}${entry.count ? "" : " missing"}`;
    const name = document.createElement("strong"); name.textContent = entry.card.name;
    const meta = document.createElement("span"); meta.textContent = `${rarityLabel(entry.card.rarity)} · ${entry.card.type}`;
    const count = document.createElement("b"); count.textContent = `×${entry.count}`;
    item.append(name, meta, count);
    if (mark) {
      const badge = document.createElement("span"); badge.className = "new-badge";
      badge.textContent = mark.fresh ? "NUOVA" : `+${mark.added}`;
      badge.title = mark.fresh ? "Carta mai posseduta prima" : "Copie aggiunte di recente";
      name.append(badge);
    }
    makeCardPreviewInteractive(item, entry.card);
    if (mark) item.addEventListener("click", event => {
      if (event.target.closest?.("button")) return;
      if (newCards.markSeen(entry.cardId)) { item.classList.remove("is-new"); item.querySelector(".new-badge")?.remove(); updateNewCardsCount(); }
    });
    const sellPrice = entry.count ? shop.getSellPrice(entry.card) : null;
    if (sellPrice !== null) {
      const keep = deckBuilder.getCount(entry.cardId);
      const sell = document.createElement("button"); sell.type = "button"; sell.className = "shop-sell";
      sell.textContent = `Vendi · ${sellPrice} cr`;
      sell.disabled = entry.count - 1 < keep;
      sell.title = sell.disabled ? "Tutte le copie sono nel mazzo: toglile dal mazzo per venderle." : `Vendi una copia di ${entry.card.name}`;
      sell.addEventListener("click", () => {
        const result = shop.sellCard(entry.cardId, campaign, { keep: deckBuilder.getCount(entry.cardId) });
        addLog(result.ok ? `Negozio: venduta ${result.card.name} per ${result.price} crediti.` : "Negozio: questa carta non si può vendere ora.");
        render();
      });
      item.append(sell);
    }
    target.append(item);
  }
  updateNewCardsCount();
}
function renderDeckLibrary() {
  const select = $("deck-slot-select");
  const decks = deckLibrary.list();
  if (!decks.some(deck => deck.id === selectedDeckSlot)) selectedDeckSlot = decks[0]?.id ?? "";
  select.replaceChildren();
  if (!decks.length) { const option = document.createElement("option"); option.value = ""; option.textContent = "Nessun mazzo salvato"; select.append(option); }
  for (const deck of decks) { const option = document.createElement("option"); option.value = deck.id; option.textContent = `${deck.name} · ${deck.count} carte`; option.selected = deck.id === selectedDeckSlot; select.append(option); }
  $("deck-slot-load").disabled = !decks.length;
  $("deck-slot-delete").disabled = !decks.length;
}
function renderQuickBar() {
  // Barra fissa in basso su telefono: le azioni di fase restano a portata di pollice senza scorrere la pagina.
  const bar = $("quick-bar"); bar.replaceChildren();
  const quick = currentActions.filter(action => ["advance_phase", "finish_attackers", "finish_blockers", "pass_priority"].includes(action.type)).slice(0, 3);
  bar.hidden = !quick.length || state.status !== "in_progress";
  for (const action of quick) {
    const button = document.createElement("button"); button.type = "button"; button.className = "action-button phase";
    button.textContent = action.label ?? action.type; button.disabled = actionBusy;
    button.addEventListener("click", () => performHumanAction(action));
    bar.append(button);
  }
}
function renderCombatHint() {
  let text = hintOverride; hintOverride = "";
  if (!text && combatUi.blockableAttackers.size) {
    if (selectedAttackerId) {
      const attacker = state.cards[selectedAttackerId];
      text = `Hai scelto ${attacker ? cardLabel(attacker) : "l'attaccante"} #${String(selectedAttackerId).replace(/^card-/, "")}: clicca la tua creatura che lo blocca (bordo verde), o di nuovo l'attaccante per annullare.`;
    } else {
      text = combatUi.onlyAttacker ? "Clicca la tua creatura che blocca (bordo verde), poi «Conferma bloccanti»." : "Clicca un attaccante avversario (bordo rosso), poi la tua creatura che lo blocca. Alla fine «Conferma bloccanti».";
    }
  } else if (!text && combatUi.attackActions.size) text = "Clicca le creature con cui attaccare (bordo dorato), poi «Conferma attaccanti».";
  $("combat-hint").textContent = text;
}

function renderShop() {
  shop.syncWithCampaign(campaign); // rinnova le offerte una volta per duello completato
  const profile = campaign.getProfile();
  $("shop-credits").textContent = String(profile.credits);
  const boosterList = $("booster-list"); boosterList.replaceChildren();
  for (const type of shop.getBoosterTypes()) {
    const row = document.createElement("div"); row.className = "booster-option";
    const details = document.createElement("div"); details.className = "booster-option-details";
    const name = document.createElement("strong"); name.textContent = type.name;
    const meta = document.createElement("span"); meta.textContent = describeBooster(type);
    details.append(name, meta);
    const buy = document.createElement("button"); buy.type = "button"; buy.className = "shop-buy small"; buy.textContent = `${type.price} cr`; buy.disabled = profile.credits < type.price;
    buy.title = profile.credits < type.price ? `Ti mancano ${type.price - profile.credits} crediti` : `Acquista: ${type.name}`;
    buy.addEventListener("click", () => {
      const before = inventoryCounts();
      const result = shop.buyBooster(campaign, type.id);
      if (!result.ok) { addLog(`Negozio: crediti insufficienti per acquistare ${type.name}.`); render(); return; }
      showPack(type.name, result.cards, before);
      addLog(`Negozio: ${type.name} acquistato per ${result.price} crediti (${result.cards.length} carte aggiunte alla collezione).`);
      render();
    });
    row.append(details, buy); boosterList.append(row);
  }
  {
    // Booster a tema: si sceglie il colore, poi si acquista.
    const row = document.createElement("div"); row.className = "booster-option booster-theme";
    const details = document.createElement("div"); details.className = "booster-option-details";
    const name = document.createElement("strong"); name.textContent = "Booster a tema";
    const select = document.createElement("select"); select.id = "theme-select"; select.setAttribute("aria-label", "Tema del booster");
    for (const theme of shop.getThemes()) { const option = document.createElement("option"); option.value = theme.id; option.textContent = theme.name; option.selected = theme.id === selectedTheme; select.append(option); }
    select.addEventListener("change", () => { selectedTheme = select.value; renderShop(); });
    const theme = shop.getThemes().find(item => item.id === selectedTheme) ?? shop.getThemes()[0];
    const meta = document.createElement("span"); meta.textContent = `${describeBooster(theme)} · tutte del colore scelto`;
    details.append(name, select, meta);
    const buy = document.createElement("button"); buy.type = "button"; buy.id = "theme-buy"; buy.className = "shop-buy small"; buy.textContent = `${theme.price} cr`; buy.disabled = profile.credits < theme.price;
    buy.title = profile.credits < theme.price ? `Ti mancano ${theme.price - profile.credits} crediti` : `Acquista: Booster a tema ${theme.name}`;
    buy.addEventListener("click", () => {
      const before = inventoryCounts();
      const result = shop.buyBooster(campaign, "theme", { theme: theme.id });
      if (!result.ok) { addLog("Negozio: crediti insufficienti per il booster a tema."); render(); return; }
      showPack(result.type.name, result.cards, before);
      addLog(`Negozio: ${result.type.name} acquistato per ${result.price} crediti (${result.cards.length} carte aggiunte alla collezione).`);
      render();
    });
    row.append(details, buy); boosterList.append(row);
  }
  const offersTarget = $("single-offers");
  offersTarget.replaceChildren();
  for (const offer of shop.getOffers()) {
    const row = document.createElement("div"); row.className = "single-offer";
    const details = document.createElement("div"); details.className = "single-offer-details";
    const name = document.createElement("strong"); name.textContent = offer.card.name;
    const meta = document.createElement("span"); meta.textContent = `${rarityLabel(offer.card.rarity)} · ${offer.card.type}`;
    details.append(name, meta);
    makeCardPreviewInteractive(details, offer.card);
    const buy = document.createElement("button"); buy.className = "shop-buy small"; buy.textContent = `${offer.price} cr`; buy.disabled = profile.credits < offer.price;
    buy.title = buy.disabled ? `Ti mancano ${offer.price - profile.credits} crediti` : `Acquista ${offer.card.name}`;
    buy.addEventListener("click", () => {
      const before = inventoryCounts();
      const result = shop.buySingle(offer.id, campaign);
      if (!result.ok) { addLog("Negozio: crediti insufficienti o offerta non più disponibile."); render(); return; }
      const [summary] = newCards.record([result.card], id => before[id] ?? 0);
      $("single-result").textContent = `Acquistata: ${result.card.name} — ${summary.fresh ? "NUOVA nella collezione" : "copia aggiuntiva"}.`;
      addLog(`Negozio: acquistata ${result.card.name} per ${result.price} crediti.`);
      render();
    });
    row.append(details, buy); offersTarget.append(row);
  }
  renderCollection();
  renderDeckEditor();
  renderDeckLibrary();
}

function render(){
  if(!state)return;
  const human=state.getPlayer(HUMAN),ai=state.getPlayer(AI);
  if(state.status!=="in_progress"&&!matchRecorded){
    matchRecorded=true;
    const playerWon=state.winnerId===HUMAN;
    if(duelIsPractice){lastEarned=0;addLog(`Sfida libera: ${playerWon?"vittoria":"sconfitta"} senza crediti, sblocchi né registro.`);}
    else{
    const repeat=ladder.isDefeated(duelOpponent.id);
    const result=campaign.recordMatch({playerWon,reward:getVictoryReward(duelOpponent,repeat)});
    addLog(result.earnedCredits?`Campagna: +${result.earnedCredits} crediti per la vittoria${repeat?" (ripetuta: metà ricompensa, minimo 10)":""}.`:"Campagna: nessun credito perso; la sconfitta non assegna ricompense.");
    lastEarned=result.earnedCredits;
    if(!playerWon)ladder.recordDefeat(duelOpponent.id);
    if(playerWon){
      const progress=ladder.recordVictory(duelOpponent.id);
      if(progress.newlyUnlocked)addLog(`Scala: sbloccato ${progress.newlyUnlocked.name}.`);
    }
    }
  }
  currentActions=state.status==="in_progress"?controller.getLegalActions(HUMAN):[];
  combatUi=buildCombatUi(currentActions);
  if(selectedAttackerId&&!combatUi.blockableAttackers.has(selectedAttackerId))selectedAttackerId=null;
  const profile=campaign.getProfile();
  $("campaign-credits").textContent=String(profile.credits);
  $("campaign-wins").textContent=String(profile.victories);
  $("campaign-losses").textContent=String(profile.defeats);
  $("campaign-matches").textContent=String(profile.completedMatches);
  $("turn-number").textContent=String(state.turn.number);$("phase-name").textContent=phaseNames[state.turn.phase]??state.turn.phase;
  $("active-player").textContent=state.turn.activePlayerId===HUMAN?"Tu":duelOpponent.shortName;
  $("priority-player").textContent=state.priority.open?(state.priority.playerId===HUMAN?"Tu":duelOpponent.shortName):"—";
  $("human-life").textContent=human.life;$("ai-life").textContent=ai.life;
  $("ai-hand-count").textContent=ai.zones.hand.length;$("ai-library-count").textContent=ai.zones.library.length;
  renderZone("human-battlefield",HUMAN,"battlefield");renderZone("ai-battlefield",AI,"battlefield");renderHand();renderMana();renderActions();renderQuickBar();renderCombatHint();
  $("last-action").textContent=lastOpponentAction?`Ultima azione di ${duelOpponent.shortName}: ${lastOpponentAction}`:"";
  $("stack-indicator").textContent=describeStack(state,db,{humanId:HUMAN,opponentName:duelOpponent.shortName});
  $("game-status").textContent=state.status==="in_progress"?"Partita in corso":(state.winnerId===HUMAN?"Vittoria":"Sconfitta");
  $("game-message").textContent=state.status!=="in_progress"?(state.winnerId===HUMAN?`Hai sconfitto ${duelOpponent.name}. Ricompensa: ${lastEarned} crediti.`:`${duelOpponent.name} ha vinto. I tuoi crediti sono conservati.`):(state.priority.open?describePriority(state,{humanId:HUMAN,opponentName:duelOpponent.shortName}):(state.turn.activePlayerId===HUMAN?"È il tuo turno.":`È il turno di ${duelOpponent.shortName}.`));
  const log=$("game-log");log.replaceChildren();for(const line of logLines){const li=document.createElement("li");li.textContent=line;log.append(li);}
  renderOpponentSelect();
  renderShop();
}
function renderOpponentSelect(){
  const select=$("opponent-select");select.replaceChildren();
  const practiceId=practiceOpponentId??ladder.getSelected().id;
  for(const entry of ladder.getEntries()){
    const option=document.createElement("option");
    option.value=entry.opponent.id;
    option.textContent=`${entry.opponent.name} · ${entry.opponent.reward} cr${describeOpponentAdvantage(entry.opponent)?` · ${describeOpponentAdvantage(entry.opponent)}`:""}${entry.defeated?" · sconfitto":""}${entry.record.wins+entry.record.losses?` · ${entry.record.wins}V-${entry.record.losses}S`:""}${entry.unlocked?"":" · bloccato"}`;
    if(practiceMode){option.textContent=`${entry.opponent.name} · ${entry.opponent.colorLabel}${describeOpponentAdvantage(entry.opponent)?` · ${describeOpponentAdvantage(entry.opponent)}`:""} · allenamento`;option.disabled=false;option.selected=entry.opponent.id===practiceId;}
    else{option.disabled=!entry.unlocked;option.selected=entry.selected;}
    select.append(option);
  }
  $("practice-toggle").checked=practiceMode;
  const next=practiceMode?(getOpponentById(practiceId)??ladder.getSelected()):ladder.getSelected();
  $("opponent-note").textContent=next.id!==duelOpponent.id?`Prossimo duello: ${next.name}`:"";
}
function eventDescription(event){const names={land_played:"Terra giocata",fastbond_damage:"Fastbond: 1 danno per la terra aggiuntiva",mana_ability_resolved:"Abilità di mana attivata",basic_land_tapped_for_mana:"Terra TAP per mana",permanent_cast:"Permanente lanciato",permanent_entered_battlefield:"Permanente entrato sul campo",attacker_declared:"Attaccante dichiarato",blocker_declared:"Bloccante dichiarato",phase_changed:"Fase cambiata",turn_changed:"Nuovo turno",spell_resolved:"Magia risolta",priority_passed:"Priorità passata",stack_item_resolved:"Oggetto in pila risolto",player_lost:"Giocatore sconfitto",card_drawn:"Carta pescata",extra_card_drawn:"Pescata aggiuntiva",howling_mine_extra_draw:"Howling Mine: pescata aggiuntiva",black_vise_damage:"Black Vise: danno all’avversario",permanent_untap_skipped_by_meekstone:"Meekstone: creatura non STAPpata",combat_damage_resolved:"Danni da combattimento risolti",blockers_confirmed:"Bloccanti confermati",priority_window_opened:"Finestra di priorità aperta",priority_window_closed:"Finestra di priorità chiusa"};return names[event.type]??event.type;}
function describeEvent(event){const base=eventDescription(event);const card=event.cardId?db.getById(event.cardId):null;return card?`${base} — ${card.name}`:base;}
function dispatch(playerId,action){const result=controller.dispatch(playerId,action);if(!result.ok){addLog(`Azione rifiutata: ${result.error?.message??"errore"}`);return false;}for(const event of result.events??[]){const text=describeEvent(event);addLog(`${playerId===HUMAN?"Tu":duelOpponent.shortName}: ${text}`);if(playerId===AI&&LAST_ACTION_TEXT[event.type]){const cardId=event.cardId??state.cards[event.instanceId??event.blockerInstanceId]?.cardId;const card=cardId?db.getById(cardId):null;lastOpponentAction=`${LAST_ACTION_TEXT[event.type]}${card?` ${card.name}`:""}`;}}return true;}
function performHumanAction(action){if(actionBusy||state.status!=="in_progress")return;actionBusy=true;const ok=dispatch(HUMAN,action);actionBusy=false;if(ok){render();runAi();}else render();}
function runAi(){
  if(!state||state.status!=="in_progress"||actionBusy)return;
  actionBusy=true;
  try{
    let result;
    // Se il giocatore non ha risposte possibili (l'unica azione è "passa"), passa al posto suo e lascia proseguire l'IA.
    for(let round=0;round<8;round+=1){
      result=runDemoAiTurn({
        state, controller, aiPlayerId:AI, humanPlayerId:HUMAN, dispatch,
        chooseAiAction:aiStrategy.chooseAction,
        selectAttackers:aiStrategy.selectAttackers,
        selectBlockers:aiStrategy.selectBlockers
      });
      const pass=getAutoPassAction(state,controller,HUMAN);
      if(!pass||!dispatch(HUMAN,pass))break;
      addLog("Passaggio automatico: non hai risposte possibili.");
    }
    if(result.reason==="human_response_required") addLog("Priorità a te: puoi rispondere con una magia istantanea o un'abilità, oppure passare.");
    if(result.reason==="human_blockers_required") addLog("Dichiara i bloccanti oppure conferma senza bloccare.");
  }finally{actionBusy=false;render();}
}
function startNewDuel() {
  const validation = deckBuilder.getValidation();
  if (!validation.valid) {
    $("deck-feedback").textContent = `Impossibile iniziare: il mazzo deve contenere ${DECK_SIZE} carte. Attualmente ${validation.count}.`;
    $("deck-editor").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  setupGame();
}
$("restart-game").addEventListener("click",startNewDuel);
$("practice-toggle").addEventListener("change",event=>{
  practiceMode=event.target.checked;
  try{localStorage.setItem("magic-alpha-practice",practiceMode?"1":"0");}catch{}
  practiceOpponentId=practiceOpponentId??ladder.getSelected().id;
  render();
});
$("opponent-select").addEventListener("change",event=>{
  if(practiceMode){practiceOpponentId=event.target.value;render();return;}
  const result=ladder.select(event.target.value);
  if(!result.ok)addLog("Scala: questo avversario non è ancora disponibile.");
  render();
});
$("deck-search").addEventListener("input",renderDeckEditor);
// Filtri della collezione.
(function setupCollectionFilters(){
  const fill=(id,options,key)=>{const select=$(id);for(const [value,label] of options){const option=document.createElement("option");option.value=value;option.textContent=label;select.append(option);}select.addEventListener("change",()=>{collectionFilters[key]=select.value;renderCollection();});};
  fill("collection-color",COLOR_FILTERS,"color");fill("collection-type",TYPE_FILTERS,"type");fill("collection-rarity",RARITY_FILTERS,"rarity");fill("collection-cost",COST_FILTERS,"cost");
  $("collection-search").addEventListener("input",event=>{collectionFilters.query=event.target.value;renderCollection();});
  $("collection-missing").addEventListener("change",event=>{collectionFilters.showMissing=event.target.checked;renderCollection();});
  $("collection-seen").addEventListener("click",()=>{newCards.clear();renderCollection();});
})();
// Mazzi salvati e «Completa il mazzo».
(function setupDeckLibrary(){
  const say=text=>{$("deck-feedback").textContent=text;};
  $("deck-slot-select").addEventListener("change",event=>{selectedDeckSlot=event.target.value;const deck=deckLibrary.get(selectedDeckSlot);if(deck)$("deck-slot-name").value=deck.name;});
  $("deck-slot-save").addEventListener("click",()=>{
    const typed=$("deck-slot-name").value;
    const result=deckLibrary.save(typed||deckLibrary.get(selectedDeckSlot)?.name||"",deckBuilder.getDeck());
    if(!result.ok){say(({empty_name:"Scrivi un nome per il mazzo.",empty_deck:"Il mazzo è vuoto: aggiungi carte prima di salvarlo.",too_many:"Hai già 10 mazzi salvati: elimina o sovrascrivi uno esistente."})[result.reason]??"Impossibile salvare il mazzo.");return;}
    selectedDeckSlot=result.deck.id;$("deck-slot-name").value="";
    say(`Mazzo «${result.deck.name}» ${result.replaced?"aggiornato":"salvato"} (${result.deck.count} carte).`);render();
  });
  $("deck-slot-load").addEventListener("click",()=>{
    const deck=deckLibrary.get(selectedDeckSlot);
    if(!deck){say("Scegli un mazzo salvato da caricare.");return;}
    const result=deckBuilder.loadSaved(deck.cards);
    say(result.ok?`Mazzo «${deck.name}» caricato${result.dropped?`: ${result.dropped} carte non sono più disponibili (vendute o oltre il limite)`:""}.${result.validation.valid?"":` Mancano ${result.validation.remaining} carte.`}`:"Impossibile caricare il mazzo.");
    render();
  });
  $("deck-slot-delete").addEventListener("click",()=>{
    const deck=deckLibrary.get(selectedDeckSlot);
    if(!deck)return;
    deckLibrary.remove(deck.id);say(`Mazzo «${deck.name}» eliminato.`);render();
  });
  $("deck-complete").addEventListener("click",()=>{
    const result=deckBuilder.complete();
    if(!result.ok){say("Impossibile completare il mazzo.");return;}
    say(result.added?`Aggiunte ${result.added} carte.${result.validation.valid?" Il mazzo è completo: controlla le scelte e salvalo se ti piace.":` Con la tua collezione mancano ancora ${result.validation.remaining} carte: acquista altre carte o booster.`}`:(result.validation.valid?"Il mazzo ha già 40 carte.":`Non ci sono altre carte da aggiungere: mancano ${result.validation.remaining} carte.`));
    render();
  });
})();
$("card-preview-close").addEventListener("click",closeCardPreview);
$("card-preview-overlay").addEventListener("click",event=>{if(event.target.id==="card-preview-overlay")closeCardPreview();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!$("card-preview-overlay").hidden)closeCardPreview();});
setupGame();

// Esporta/importa i salvataggi (campagna, negozio, scala, mazzo) in un file JSON.
(function setupSaveTools(){
  const message=text=>{$("save-message").textContent=text;};
  $("save-export").addEventListener("click",()=>{
    try{
      const blob=new Blob([exportSaves(localStorage)],{type:"application/json"});
      const link=document.createElement("a");link.href=URL.createObjectURL(blob);link.download="magic-alpha-salvataggio.json";
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      message("Salvataggio esportato.");
    }catch{message("Impossibile esportare il salvataggio.");}
  });
  $("save-import").addEventListener("click",()=>$("save-import-file").click());
  $("save-import-file").addEventListener("change",async event=>{
    const file=event.target.files?.[0];event.target.value="";
    if(!file)return;
    const result=importSaves(localStorage,await file.text());
    if(result.ok){message("Salvataggio importato: ricarico la pagina…");setTimeout(()=>location.reload(),600);}
    else message(`Importazione non riuscita (${result.reason}). I tuoi dati non sono stati modificati.`);
  });
})();

// La guida "Come si gioca" è aperta solo alla prima visita.
(function setupHowToPlay(){
  const panel=$("how-to-play");
  let seen=false;
  try{seen=localStorage.getItem("magic-alpha-howto-seen")==="1";}catch{}
  panel.open=!seen;
  panel.addEventListener("toggle",()=>{if(!panel.open){try{localStorage.setItem("magic-alpha-howto-seen","1");}catch{}}});
})();

// App installabile e uso offline: il service worker si registra solo nella versione pubblicata.
(function setupPwa(){
  let installPrompt=null;
  const button=$("install-app");
  window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();installPrompt=event;button.hidden=false;});
  button.addEventListener("click",async()=>{if(!installPrompt)return;installPrompt.prompt();try{await installPrompt.userChoice;}catch{}installPrompt=null;button.hidden=true;});
  window.addEventListener("appinstalled",()=>{button.hidden=true;});
  // Con ?sw=1 si può provare il service worker anche fuori dalla versione pubblicata.
  if("serviceWorker" in navigator&&(import.meta.env?.PROD||location.search.includes("sw=1"))){
    window.addEventListener("load",()=>{
      navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready).then(registration=>{
        const urls=[location.href.split("#")[0],...performance.getEntriesByType("resource").map(entry=>entry.name)].filter(url=>url.startsWith(location.origin));
        registration.active?.postMessage({type:"cache-urls",urls:[...new Set(urls)]});
      }).catch(()=>{});
    });
  }
})();
