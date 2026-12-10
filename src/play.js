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

function cardElement(instance, owner) {
  const def=db.getById(instance.cardId); const isLand=/\bLand\b/i.test(def?.type??"");
  const node=document.createElement("div");
  const attacking=state?.combat?.attackers?.includes(instance.instanceId);
  node.className=`game-card ${owner===AI?"red":""} ${isLand?"land":""} ${instance.tapped?"tapped":""} ${attacking?"attacking":""}`;
  node.tabIndex=0;
  node.setAttribute("role","button");
  node.setAttribute("aria-label",`Visualizza carta ${def?.name??instance.cardId}`);
  node.title="Clicca per visualizzare la carta";
  node.addEventListener("click",()=>openCardPreview(def));
  node.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openCardPreview(def);}});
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
  for(const instance of instances) target.append(cardElement(instance,playerId));
}
function renderHand() {
  const target=$("human-hand"); target.replaceChildren(); const hand=zones.getInstances(HUMAN,"hand");
  $("hand-count").textContent=`${hand.length} carte`;
  if(!hand.length){const empty=document.createElement("span");empty.className="empty";empty.textContent="Nessuna carta in mano";target.append(empty);return;}
  for(const instance of hand){const def=db.getById(instance.cardId);const node=cardElement(instance,HUMAN);node.classList.add("hand-card");const cost=document.createElement("div");cost.className="card-cost";cost.textContent=def.manaCost??"—";node.insertBefore(cost,node.children[0]);target.append(node);}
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
  const actions=controller.getLegalActions(HUMAN);$("action-count").textContent=`${actions.length} ${actions.length===1?"azione":"azioni"}`;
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
      const result = shop.buyBooster(campaign, type.id);
      if (!result.ok) { addLog(`Negozio: crediti insufficienti per acquistare ${type.name}.`); render(); return; }
      $("booster-result").textContent = `${type.name} aperto (${result.cards.length} carte): ${result.cards.map(card => card.name).join(" · ")}`;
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
      const result = shop.buyBooster(campaign, "theme", { theme: theme.id });
      if (!result.ok) { addLog("Negozio: crediti insufficienti per il booster a tema."); render(); return; }
      $("booster-result").textContent = `${result.type.name} aperto (${result.cards.length} carte): ${result.cards.map(card => card.name).join(" · ")}`;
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
      const result = shop.buySingle(offer.id, campaign);
      if (!result.ok) { addLog("Negozio: crediti insufficienti o offerta non più disponibile."); render(); return; }
      addLog(`Negozio: acquistata ${result.card.name} per ${result.price} crediti.`);
      render();
    });
    row.append(details, buy); offersTarget.append(row);
  }
  const inventory = shop.getInventory();
  $("collection-count").textContent = `${shop.getCollectionSize()} carte · ${inventory.length} nomi`;
  const collectionTarget = $("collection-list"); collectionTarget.replaceChildren();
  if (!inventory.length) {
    const empty = document.createElement("span"); empty.className = "empty"; empty.textContent = "Non possiedi ancora carte aggiuntive."; collectionTarget.append(empty);
  } else {
    for (const entry of inventory) {
      const item = document.createElement("div"); item.className = "collection-card";
      const name = document.createElement("strong"); name.textContent = entry.card.name;
      const meta = document.createElement("span"); meta.textContent = `${rarityLabel(entry.card.rarity)} · ${entry.card.type}`;
      const count = document.createElement("b"); count.textContent = `×${entry.count}`;
      item.append(name, meta, count);
      makeCardPreviewInteractive(item, entry.card);
      const sellPrice = shop.getSellPrice(entry.card);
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
      collectionTarget.append(item);
    }
  }
  renderDeckEditor();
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
  renderZone("human-battlefield",HUMAN,"battlefield");renderZone("ai-battlefield",AI,"battlefield");renderHand();renderMana();renderActions();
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
