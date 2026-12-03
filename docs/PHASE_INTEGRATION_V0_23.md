# Phase Integration Prototype — v0.23

## Stato

Questa release introduce **solo il confine di integrazione JavaScript**. Non contiene il motore Phase, un bundle WASM, né una conversione completa delle regole Alpha. Il motore v0.22 (`GameController`, `LegalActionGenerator` e registri) resta il motore operativo e non viene modificato.

## Perché un bridge

Phase è pubblicato come workspace Rust con crate distinti (`engine`, `engine-wasm`, `phase-ai`, componenti server e client React). Non è un modulo npm che possa essere importato direttamente nel progetto. Per un deployment statico GitHub Pages è interessante il percorso `engine` + `engine-wasm`; server, multiplayer e UI React non sono richiesti dal nostro gioco.

## Modulo introdotto

`src/integration/PhaseAdapter.js` espone `PhaseAdapter` e `PhaseAdapterError`. L'adapter:

- richiede un bridge esplicito con `createGame`, `getLegalActions`, `applyAction`;
- richiede mapper espliciti per stato, azioni, azioni legali e risultati;
- blocca l'inizializzazione se `compatibilityCheck` non approva esplicitamente lo snapshot Alpha;
- verifica che i comandi inviati siano presenti nell'ultimo elenco di azioni legali ricevuto;
- usa `revision` per evitare applicazioni basate su uno stato obsoleto;
- non modifica `GameState` e non chiama `GameController`.

### Contratto bridge v0.23

```js
const bridge = {
  async createGame(initialState) {
    return { sessionId: "...", revision: 1 };
  },
  async getLegalActions(sessionId, playerId) {
    return { revision: 1, actions: [] };
  },
  async applyAction(sessionId, action, expectedRevision) {
    return { revision: 2, accepted: true, events: [] };
  }
};
```

Il contratto è un'interfaccia del nostro adapter, **non** una descrizione delle funzioni esportate dal WASM ufficiale Phase. Il bridge concreto dovrà tradurre questo protocollo nelle API effettivamente esposte dal crate `engine-wasm`, dopo aver fissato un commit preciso del repository.

## Regole di sicurezza della migrazione

1. Il motore Alpha resta la fonte autorevole finché non esistono test comparativi per una regola.
2. Nessuna carta viene dichiarata supportata solo perché esiste nel catalogo Phase.
3. Le differenze storiche Alpha/moderne vanno rappresentate come compatibilità esplicita, non corrette implicitamente.
4. Il fallback a `GameController` resta responsabilità del livello applicativo; l'adapter non esegue fallback silenziosi.
5. Non importare React, server, WebSocket, dati carte remoti o asset esterni nel bundle di produzione Alpha.

## Compatibilità Alpha ancora da verificare

Prima di delegare una partita al motore Phase occorre verificare almeno: struttura dei turni/fasi Alpha, finestre di priorità, interrupt, stack e risoluzione, mana burn, danno da combattimento, prevenzione, rigenerazione, replacement effects, target e testo delle carte Alpha. La presenza di una regola moderna omonima non dimostra equivalenza storica.

## Prossimi passi

- **v0.24:** fissare un commit Phase, esaminare le API reali di `engine-wasm`, implementare un bridge WASM minimale e conversioni per un sottoinsieme controllato.
- **v0.25:** suite differenziale Alpha/Phase, routing opzionale e test browser senza backend.
- Solo dopo il superamento dei test si potrà valutare se delegare al motore Phase ulteriori famiglie di regole.

## Verifica di questa release

I test unitari del nuovo adapter sono in `tests/PhaseAdapterV023.test.js`. La sintassi dei file JavaScript viene verificata con `node --check`. L'esecuzione Vitest richiede l'installazione delle dipendenze (`npm install`); non viene dichiarata come superata in assenza di tale esecuzione.


## v0.24 — bridge WASM concreto (API Phase fissata)

La v0.24 aggiunge `src/integration/PhaseWasmBridge.js`, che avvolge gli export JavaScript effettivi generati da `wasm-bindgen`. L'API è stata verificata sul repository Phase al commit `118107f087324479a6cff95a4f5cd1c68d99d32e` (file `client/src/wasm/engine_wasm.d.ts`); il dettaglio è in `docs/PHASE_API_PIN_V0_24.md`.

Export usati dal bridge:

- `load_card_database(jsonString)` — carica il database nel formato Phase e restituisce il conteggio;
- `initialize_game(deckData, seed, formatConfig, matchConfig, playerCount, firstPlayer)` — crea la partita;
- `get_legal_actions_for_viewer_js(playerId)` — legge le azioni legali per il giocatore indicato;
- `submit_action(actor, action)` — invia un'azione Phase;
- `get_game_state()` — legge lo stato risultante.

Il bridge va costruito passando il namespace del modulo WASM **dopo** aver completato l'inizializzazione `wasm-bindgen`:

```js
import init, * as phaseWasm from "/vendor/phase/engine_wasm.js";
import { PhaseWasmBridge } from "./src/integration/PhaseWasmBridge.js";

await init();
const bridge = new PhaseWasmBridge(phaseWasm);
```

`PhaseWasmBridge` fornisce al contratto v0.23 i metodi `createGame`, `getLegalActions` e `applyAction`. La sessione e il contatore `revision` sono wrapper locali: Phase espone un singolo stato di gioco in memoria per istanza WASM e non fornisce, tramite questi export, session ID o revisioni di trasporto. L'applicazione deve quindi usare un'istanza bridge per partita e impedire scritture concorrenti esterne.

### Limite dati e regole (bloccante per una partita Alpha)

`cardDatabaseJson` è obbligatorio e deve essere il JSON di card data Phase/MTGJSON. Il nostro `cards-alpha.json` non viene passato direttamente: ha schema e semantica propri e non è dimostrato compatibile. La v0.24 **non** converte ancora le 295 carte Alpha, non traduce i comandi `GameController` e non dichiara alcuna regola Alpha compatibile. Il bridge è pertanto un collegamento tecnico reale agli export Phase, ma il profilo di compatibilità deve restare disabilitato finché non esistono mapping e test differenziali.

### Verifica

`tests/PhaseWasmBridgeV024.test.js` verifica il contratto con un modulo WASM simulato: export richiesti, caricamento dati, inizializzazione, lettura azioni, invio azione, revisione e sessione. Questi sono test del wrapper, non test del motore Rust/WASM Phase. Per la verifica end-to-end occorrono i file generati Phase, la toolchain Rust/wasm-bindgen e un database Phase valido.
