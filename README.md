## Versione 0.55 — Winter Orb e Forcefield

- **Winter Orb (LEA-275):** se STAPpato, durante la fase di STAP ogni giocatore può STAPpare al massimo una terra; creature e altri permanenti si STAPpano normalmente. Se Winter Orb è TAPpato, la restrizione non si applica.
- **Forcefield (LEA-243):** paga `{1}` nella finestra di priorità dopo la dichiarazione dei bloccanti e scegli una creatura attaccante non bloccata. Il prossimo danno da combattimento che quella creatura infliggerebbe al controllore di Forcefield in quel turno viene ridotto a 1.
- Aggiunti quattro test mirati: Winter Orb attivo e TAPpato, STAP delle creature, riduzione del danno e divieto di scegliere creature bloccate.

**Semplificazioni:** l'ordine della terra che si STAPpa con Winter Orb è deterministico (ordine delle istanze sul campo); Forcefield si risolve immediatamente nella finestra di priorità, senza essere messo in pila. Il database conserva sia il testo storico Alpha sia quello normalizzato. Dettagli in `docs/ALPHA_ARTIFACTS_V0_55.md`.

Verifiche eseguite: smoke test Node per Winter Orb e Forcefield; controllo sintattico dei file JavaScript; verifica database e integrità ZIP. Vitest e build Vite non eseguiti perché `node_modules` non è disponibile.

---

## Versione 0.54 — Nevinyrral's Disk e Disrupting Scepter

La versione 0.54 aggiunge due abilità attivate di artefatti Alpha, gestite dal registry esplicito e dalla pila:

- **Nevinyrral's Disk (LEA-266):** entra TAPpato. Dopo essere stato STAPpato, paga `{1}` e TAP per distruggere tutti gli artefatti, le creature e gli incantesimi, incluso il Disk; le terre non sono coinvolte. Le creature usano il sottosistema di rigenerazione già presente.
- **Disrupting Scepter (LEA-242):** paga `{3}` e TAP durante il proprio turno per far scartare una carta all'avversario. L'IA sceglie deterministicamente la carta con valore di mana più alto.
- Le abilità attivate non-mana registrate sono ora disponibili anche durante le finestre di priorità.

**Semplificazioni:** per entrambe le carte il motore usa il costo con TAP del testo normalizzato, mentre il campo storico Alpha importato omette il simbolo TAP. La scelta di scarto dell'avversario è simulata da un'euristica deterministica. I dettagli sono in `docs/ALPHA_ACTIVATED_ARTIFACTS_V0_54.md`.

Aggiunti test mirati per ingresso TAPpato, distruzione globale, rigenerazione, scarto e restrizione al turno del controllore. Smoke test Node e controlli sintattici eseguiti; Vitest e build Vite non eseguiti perché `node_modules` non è disponibile.

---

## Versione 0.53 — Black Vise, Howling Mine e Meekstone

La versione 0.53 amplia gli effetti statici e gli inneschi degli artefatti Alpha, mantenendo il registro esplicito: il testo delle carte non viene interpretato automaticamente.

- **Black Vise (LEA-233):** durante l'upkeep dell'avversario infligge 1 danno per ogni carta nella sua mano oltre la quarta. Il modello a due giocatori identifica automaticamente l'avversario; non è necessaria una scelta del bersaglio.
- **Howling Mine (LEA-247):** durante la draw phase, ogni giocatore pesca una carta aggiuntiva se l'artefatto è STAPpato. Ogni copia STAPpata concede la propria pescata aggiuntiva.
- **Meekstone (LEA-260):** durante la fase di untap impedisce lo STAP delle creature con forza effettiva superiore a 2. Sono considerati anche i modificatori numerici di forza già registrati nel motore.

Aggiunti sei test mirati per soglie di Black Vise, pescata di Howling Mine e restrizione di STAP di Meekstone. Il supporto è limitato ai comportamenti descritti; non introduce ancora una gestione generale della pila per gli inneschi automatici.

Verifiche eseguite: smoke test Node dei tre artefatti, controllo sintattico dei file JavaScript e integrità ZIP. Vitest e build Vite non eseguiti perché `node_modules` non è disponibile nell'ambiente.

---

## Versione 0.52 — artefatti di mana e abilità di STAP

La versione 0.52 aggiunge il supporto esplicito a Basalt Monolith e Mana Vault: entrambi producono tre mana incolori e non si STAPpano durante la normale fase di untap; Basalt Monolith si STAPpa pagando {3}, Mana Vault pagando {4}. Mana Vault infligge inoltre 1 danno al proprio controllore durante il suo upkeep se è ancora TAP, in accordo con il testo Alpha importato nel database. Le abilità di STAP sono risolte immediatamente come semplificazione del prototipo, senza pila.


## Versione 0.51 — abilità di mana Alpha aggiuntive

La versione 0.51 amplia il registro esplicito delle abilità di mana: Birds of Paradise, le nove terre doppie presenti nel database Alpha e Celestial Prism. Le scelte di colore sono limitate ai colori consentiti dal testo della carta. Celestial Prism paga correttamente il costo generico `{2}` prima di TAP e produzione del mana. Le abilità mana continuano a risolversi immediatamente, senza usare la pila.

Sono stati aggiunti test mirati per scelta del colore, debolezza da evocazione, restrizioni delle terre doppie e pagamento del costo di Celestial Prism.

## v0.50 — Pubblicazione su GitHub Pages

- Aggiunto il workflow GitHub Actions `.github/workflows/deploy-pages.yml`: a ogni push su `main` o `master` compila il progetto e pubblica automaticamente `dist/` su GitHub Pages. È disponibile anche l'avvio manuale da Actions.
- Confermata la configurazione Vite con `base: "./"`, adatta alla pubblicazione sia alla radice sia sotto il percorso del repository.
- Aggiunto `public/.nojekyll` per evitare elaborazioni indesiderate di GitHub Pages.
- Aggiornata la versione del pacchetto a `0.50.0`.
- Nessuna modifica al motore di gioco, alle regole, al database o ai salvataggi locali.

### Pubblicare il gioco

1. Crea un repository GitHub (ad esempio `magic-alpha`) e carica al suo interno il contenuto di questa cartella, mantenendo anche la cartella nascosta `.github`.
2. In GitHub apri **Settings → Pages**.
3. In **Build and deployment**, seleziona **GitHub Actions** come sorgente.
4. Apri la scheda **Actions** e attendi il completamento di **Deploy Magic Alpha to GitHub Pages** (oppure avvialo con **Run workflow**).
5. Al termine, GitHub mostrerà l'indirizzo pubblico del gioco, normalmente `https://TUO-UTENTE.github.io/NOME-REPOSITORY/`.

A ogni successivo push su `main` o `master`, il sito verrà ricostruito e aggiornato automaticamente. Per provare localmente: `npm install` e `npm run dev`. Per creare manualmente la versione statica: `npm run build`; il sito pronto alla pubblicazione sarà nella cartella `dist/`.

**Salvataggi:** crediti, collezione e mazzo restano memorizzati nel `localStorage` del browser. Non esiste sincronizzazione tra dispositivi o browser diversi. Cancellare i dati del sito o usare una finestra privata può azzerare o isolare i progressi.

**Nota:** la pubblicazione rende il gioco accessibile a chiunque abbia il link; non aggiunge account, server, matchmaking o backup cloud.

---

## v0.49
- Anteprima: visualizzazione Forza/Costituzione per le creature, in partita, negozio, collezione ed editor del mazzo.

# Magic Alpha — Prototipo giocabile v0.55

## Novità v0.47 — anteprima dettagliata delle carte

- Cliccando una carta in mano o sul campo di battaglia si apre un riquadro ingrandito.
- Il riquadro mostra nome, costo in mana, rarità e abilità/testo storico della carta (con testo normalizzato come ripiego se il testo storico manca).
- Le abilità riconosciute sono evidenziate anche come etichette; il testo è inserito come testo semplice, non interpretato come HTML.
- Chiusura tramite pulsante, clic fuori dal riquadro o tasto ESC; supportato anche l'apertura da tastiera sulle carte.
- Nessuna modifica alle regole o alle azioni di gioco.

Verifiche eseguite: `node --check src/play.js`; controllo degli ID HTML duplicati; integrità dell'archivio ZIP. Build Vite e suite Vitest non eseguite perché le dipendenze npm non sono installate.

## Novità v0.43 — progressione campagna

- Profilo persistente nel browser con crediti, vittorie, sconfitte e duelli completati.
- Vittoria: ricompensa di 10 crediti; sconfitta: i crediti già posseduti vengono conservati.
- Il risultato di ogni duello viene registrato una sola volta; il pulsante avvia un nuovo duello senza azzerare la progressione.
- Sidebar aggiornata con riepilogo della campagna.
- Aggiunti test per ricompense, sconfitte e ripristino del profilo.

Dettagli e limiti: `docs/CAMPAIGN_PROGRESS_V0_43.md`.

## Novità v0.41 — validazione del combattimento

- Aggiunta una suite di regressione dedicata ai casi di combattimento che hanno generato dubbi durante il collaudo.
- Verificati: due 2/1 attaccanti con un 1/1 bloccante; un 3/3 bloccato da due 2/1; Trample contro due bloccanti; First strike contro un bloccante.
- Confermato con simulazioni dirette Node che il danno simultaneo e le creature distrutte/sopravvissute corrispondono agli esiti attesi in questi scenari.
- Nessuna modifica intenzionale alle regole del motore o all'interfaccia di gioco.
- Limiti noti: Banding e Rampage non sono implementate; l'ordine dei bloccanti segue la sequenza di dichiarazione e non è modificabile da un'apposita interfaccia.

Verifiche eseguite: quattro scenari di combattimento eseguiti tramite simulazione Node (4/4 superati); controllo sintattico di tutti i file JavaScript in `src/` e `tests/`. La suite Vitest e la build Vite non sono state eseguite: `npm install` non è terminato entro il timeout disponibile.

## Novità v0.38 — completamento del turno IA

- Corretto il blocco dell'avversario automatico nella fase `discard`: se ha sette carte o meno, non esiste un'azione `discard_card`, quindi ora avanza alla fase successiva.
- Il `DemoAiRunner` usa `advance_phase` come fallback quando il selettore IA non individua un'azione opzionale e l'avanzamento è legalmente disponibile.
- Aggiunti test di regressione per il turno IA senza scarto obbligatorio e per lo scarto da otto a sette carte.
- Il runner continua a fermarsi quando serve una decisione reale del giocatore (risposta a una magia/abilità o scelta dei bloccanti).

Verifiche eseguite: sintassi di tutti i file JavaScript in `src/` e `tests/`; simulazioni Node del completamento del turno IA sia senza scarto sia con scarto obbligatorio. La suite Vitest e la build Vite non sono state eseguite perché le dipendenze non sono installate e `npm install` non è terminato entro il timeout disponibile.

## Avvio rapido

Richiede Node.js 20 o successivo.

```bash
npm install
npm run dev
```

Apri l'indirizzo locale mostrato da Vite (normalmente `http://localhost:5173`). La pagina iniziale avvia un duello single-player: mazzo verde contro un avversario automatico scelto tra quelli sbloccati (all'inizio il Custode della Montagna, rosso). `lab.html` conserva la Phase Integration Lab sperimentale.

Per creare una build statica: `npm run build`; i file risultanti sono nella cartella `dist/`.

## Contenuto del prototipo

- Progressione campagna persistente di base: crediti e risultati dei duelli.
- Scala di quattro avversari con mazzi, stili d'IA (aggressivo/prudente) e ricompense diverse: vedi `docs/OPPONENTS.md`.

- Catalogo locale completo delle 295 carte Alpha.
- Partita 1 contro 1, mano iniziale di sette carte e mazzi demo da 40 carte.
- Negozio con vendita di carte, offerte rinnovate dopo ogni duello e booster che riducono i doppioni: vedi `docs/SHOP_ECONOMY.md`.
- Gioco delle terre base e produzione del mana colorato.
- Lancio dei permanenti supportati dal motore e azioni di combattimento implementate.
- Avversario automatico con strategia semplice: gioca terre, produce mana, lancia creature, attacca e passa priorità.
- Visualizzazione di vita, mano, permanenti, riserva di mana, fasi e registro eventi.
- Produzione di mana dalle cinque terre base e svuotamento della riserva ai cambi di fase nella modalità demo (senza applicare mana burn).

## Limiti noti

Questo è un prototipo giocabile, non una simulazione completa di Magic Alpha. Il motore abilita solo le carte e le abilità con resolver espliciti. Molte carte del catalogo sono ancora solo dati. L'AI è euristica e non usa tutte le opzioni tattiche. Mulligan, mana burn e alcune finestre/timing storiche non sono ancora implementati o verificati. Il mana residuo non viene convertito in danno da mana burn.

La Phase Integration Lab sperimentale è conservata in `lab.html`; Phase WASM non è necessario per giocare a questa demo.

---

# Cronologia tecnica delle versioni precedenti

Le sezioni seguenti documentano l'evoluzione storica dei moduli del motore. Per avviare il prototipo giocabile corrente, fare riferimento alle istruzioni iniziali di questo README.

## Novità v0.4 — Effect Engine
- `EffectEngine`: esecuzione data-driven di sequenze di effetti configurate esplicitamente.
- Primitive: danno, guadagno/perdita vita, pesca, scarto esplicito, distruzione, tap/untap e modifiche alle caratteristiche.
- Integrazione con `SpellResolverRegistry` tramite `effectEngine.register(registry, cardId, effects)`.
- Test dedicati per effetti, zone e registrazione dei resolver.

## Componenti già presenti
- Catalogo LEA JSON (295 record), con testo stampato distinto dal testo Oracle.
- `GameState`, `ZoneManager`, `TurnManager`, `ManaManager`.
- `LegalActionGenerator` e `GameController`.
- Lancio controllato delle stregonerie registrate.

## Avvio
Richiede Node.js 20 o successivo.

```bash
npm install
npm test
npm run dev
npm run build
```

## Principi di correttezza
Il testo delle carte è trattato come dato, mai come codice eseguibile. Nessun effetto viene inferito automaticamente dal testo Oracle. Il motore abilita soltanto le carte per cui esiste un resolver esplicito.

## Limiti (nota storica della prima iterazione)
Non sono ancora implementati creature/permanenti lanciabili attraverso il flusso completo, priorità, stack, istantanei, combattimento, danni in combattimento, azioni basate sullo stato, prevenzione, rigenerazione, sostituzioni o scadenza automatica dei modificatori. Le regole Alpha non verificate restano fuori dal motore eseguibile.


## v0.5 — Permanenti

Aggiunto il lancio controllato di creature, artefatti e incantesimi non-Aura, calcolo delle statistiche base/modificate e azione di tap delle creature con limitazione temporale provvisoria. Le abilità del testo delle carte, le Aure e il combattimento completo restano non implementati. Dettagli: `docs/PERMANENTS_V0_5.md`.


## v0.6 — Combattimento base

Aggiunta la prima risoluzione del combattimento: dichiarazione degli attaccanti, assegnazione uno-a-uno dei bloccanti, danno simultaneo e distruzione per danno letale. Le limitazioni sono descritte in `docs/COMBAT_V0_6.md`; non è ancora una simulazione completa delle regole Alpha.

## v0.7 — gestione del turno

- STAP automatico dei permanenti controllati dal giocatore attivo entrando nella fase `untap`.
- Pescata automatica entrando nella fase `draw`; libreria vuota comporta sconfitta.
- Fase `discard`: oltre sette carte in mano, il giocatore deve scegliere esplicitamente le istanze da scartare prima di avanzare.
- Pulizia del danno marcato entrando in `end` (o `cleanup`, se configurata).
- Il limite mano di sette carte e la sequenza delle fasi sono parametri operativi provvisori: vanno confermati rispetto alle regole storiche Alpha prima di dichiarare la compatibilità completa.

## v0.8 — Abilità di combattimento

Aggiunto supporto esplicito a Flying, First strike, Trample e Vigilance tramite il campo strutturato `abilities`. Nessuna interpretazione automatica del testo delle carte. Limiti e assunzioni sono descritti in `docs/COMBAT_ABILITIES.md`.


## v0.9

- Aggiunto supporto iniziale a Defender e Protection per White Knight / Black Knight tramite registrazione esplicita.
- Aggiunto l innesco di upkeep di Copper Tablet (LEA-238).
- Aggiunte note sui limiti: nessun parsing automatico del testo delle carte; gli altri mantenimenti restano non implementati.
- Documentazione: `docs/COMBAT_ABILITIES.md` e `docs/UPKEEP_TRIGGERS.md`.


## v0.10 — sistema generico di upkeep

- Aggiunto `UpkeepTriggerRegistry` con descrittori espliciti per carta.
- Aggiunta coda degli obblighi di mantenimento, con scelta `pay_upkeep` / `decline_upkeep` e blocco dell'avanzamento fase finché non vengono risolti.
- Configurate Copper Tablet, Conversion, Phantasmal Forces, Stasis e Force of Nature usando il testo stampato importato nel catalogo.
- Stasis impedisce lo STAP durante la fase untap finché resta sul campo.
- Nessun parsing automatico dei testi; provenienza e ambiguità documentate in `docs/UPKEEP_TRIGGERS.md`.


### v0.11 — Abilità attivate mana

Aggiunto un registro esplicito per Black Lotus, i cinque Mox e Sol Ring. Black Lotus viene messo nel cimitero al termine della produzione (il testo stampato dice "discarded", trattato operativamente come sacrificio). I costi di tappare/sacrificare e la produzione di mana sono applicati atomicamente; le azioni vengono esposte solo dal generatore di azioni legali. Non vengono interpretati automaticamente i testi delle carte. Il sistema completo di priorità/interruzioni e le abilità dei Circle of Protection restano fuori ambito.


## v0.12 — Prevenzione

Aggiunto un registro esplicito per Circle of Protection: Blue, Green, Red e White. Il difensore può pagare `{1}` durante la dichiarazione dei bloccanti e scegliere una fonte avversaria del colore corrispondente; il primo evento di danno da combattimento di quella fonte contro il giocatore viene prevenuto. Limiti e differenze rispetto al testo Alpha sono documentati in `docs/PREVENTION_ABILITIES.md`.


## v0.13 — Priorità e pila

Aggiunti `PriorityManager` e `StackResolverRegistry` per finestre di priorità, passaggi alternati e risoluzione LIFO tramite resolver espliciti. Il collegamento alle fasi e alle carte è rinviato finché non è verificata la corrispondenza con le regole Alpha. Vedi `docs/PRIORITY_AND_STACK.md`.

## v0.15 — Priorità nel combattimento (provvisorio)

Il `GameController` apre finestre di priorità dopo la conferma degli attaccanti e dei bloccanti. Due passaggi consecutivi chiudono ciascuna finestra; la prima avvia la dichiarazione dei bloccanti, la seconda risolve il combattimento. Durante la prima finestra restano disponibili le attivazioni Circle of Protection già implementate; istantanei e altre abilità in risposta non sono ancora collegati. L'ordine è un'ipotesi tecnica da verificare sulle regole storiche Alpha, non una regola definitiva. Dettagli: `docs/COMBAT_PRIORITY_V0_14.md`.


## v0.15 — Istantanei e pila (supporto iniziale)

- Gli istantanei con resolver esplicito possono essere lanciati quando il giocatore ha priorità in una finestra già aperta.
- Il costo viene pagato al lancio; l'oggetto viene inserito nella pila e la priorità passa all'avversario.
- Due passaggi consecutivi risolvono l'oggetto in cima; dopo la risoluzione la priorità torna al controllore dell'oggetto.
- È implementato un primo resolver Alpha esplicito: Dark Ritual (LEA-098), che aggiunge tre mana neri secondo il testo stampato.
- Il resolver sposta la carta al cimitero dopo la risoluzione.
- Il testo delle carte non viene mai interpretato automaticamente.

Limiti: niente bersagli, counterspell, copie, costi X, abilità non-mana in pila, finestre generali fuori dal combattimento o gestione completa del mana burn. La finestra temporale del combattimento resta provvisoria e deve essere verificata storicamente.


## v0.16 — Bersagli e Counterspell

- Lightning Bolt (LEA-161): lancio come istantaneo, scelta esplicita di un giocatore o creatura e 3 danni alla risoluzione. Il danno letale distrugge la creatura con una procedura semplificata.
- Counterspell (LEA-054): può bersagliare un istantaneo avversario presente nella pila e rimuoverlo prima della sua risoluzione.
- Dark Ritual (LEA-098) resta supportata.
- Le azioni per istantanei sono generate per bersaglio legale e i bersagli vengono conservati nel payload serializzabile della pila.
- Dettagli, interpretazioni e limiti: `docs/TARGETS_AND_COUNTERSPELL_V0_16.md`.


## v0.17 — Stregonerie e permanenti sulla pila

Le stregonerie con resolver esplicito e i permanenti supportati vengono ora lanciati attraverso la pila. I permanenti entrano sul campo soltanto alla risoluzione; le stregonerie vanno al cimitero dopo la risoluzione. Counterspell può bersagliare istantanei, stregonerie e permanenti presenti nella pila. Dettagli e limiti: `docs/SPELL_STACK_V0_17.md`.


## v0.18 — Abilità attivate e bersagli illegali

- Le abilità attivate non-mana sono distinte dalle abilità mana: le prime usano la pila, le seconde risolvono immediatamente e non usano la pila.
- Registrata esplicitamente l'abilità di Prodigal Sorcerer (LEA-073): costo di tap, un danno a un giocatore o a una creatura bersaglio.
- Un'abilità attivata resta sulla pila anche se la sua fonte lascia il campo dopo l'attivazione.
- Lightning Bolt e Counterspell non generano più un errore tecnico quando il loro bersaglio diventa illegale: la magia si risolve senza effetto e viene messa nel cimitero (fizzle).
- Le caratteristiche della creatura bersaglio di Lightning Bolt vengono ricalcolate al momento della risoluzione; protezione dal colore impedisce di bersagliare la creatura.
- Le abilità mana rimangono immediate e sono accessibili anche nelle finestre di priorità.
- Corretto il rollback della risoluzione della pila: lo snapshot include ora l'elemento prima che venga rimosso dalla pila.
- Dettagli e limiti: `docs/ACTIVATED_ABILITIES_AND_ILLEGAL_TARGETS_V0_18.md`.

## v0.20 — Rigenerazione

- Death Ward (LEA-017) assegna uno scudo di rigenerazione alla creatura bersaglio.
- Gli scudi sostituiscono la distruzione da Royal Assassin, effetti `destroy` generici, danno letale da Lightning Bolt/abilità e danno da combattimento.
- La rigenerazione TAPpa la creatura, la rimuove dal combattimento e rimuove il danno marcato.
- La toughness pari o inferiore a zero non viene sostituita dalla rigenerazione.
- La carta Aura Regeneration (LEA-213) resta non implementata finché il motore non supporta Aura e incantesimi collegati.
- Dettagli e limiti: `docs/REGENERATION_V0_20.md`.

## v0.19 — Abilità attivate aggiuntive

- Royal Assassin (LEA-123): distruzione di una creatura TAP, con controllo del bersaglio sia all'attivazione sia alla risoluzione.
- Icy Manipulator (LEA-248): costo generico `{1}` e TAP della fonte per TAPpare un artefatto, una creatura o una terra.
- Rod of Ruin (LEA-268): costo generico `{3}` e TAP della fonte per infliggere 1 danno a un giocatore o a una creatura.
- I costi di mana e TAP sono applicati atomicamente; i bersagli illegali alla risoluzione fanno fizzlare l'abilità.
- I costi di mana delle abilità sono verificati dal generatore di azioni legali.
- Dettagli e discrepanze tra testo Alpha stampato e testo Oracle: `docs/ACTIVATED_ABILITIES_V0_19.md`.

## v0.21 — Aura e Regeneration

- Implementato il lancio dell'Aura **Regeneration** (`LEA-213`) con scelta obbligatoria di una creatura bersaglio.
- Alla risoluzione, l'Aura entra sul campo collegata alla creatura; se il bersaglio non è più legale, la magia fallisce e l'Aura va al cimitero.
- Implementata l'abilità attivata stampata Alpha `{G} Target creature regenerates.` come abilità della sola creatura incantata.
- L'abilità usa la pila già presente nel motore e assegna uno scudo di rigenerazione alla risoluzione.
- Le Aura implementate vengono mandate al cimitero quando il permanente incantato lascia il campo di battaglia.
- Gli scudi di rigenerazione generati dalle carte scadono alla fine del turno in cui sono stati creati.
- Il registro delle abilità attivate ora accetta costi colorati semplici oltre ai costi generici.
- L'implementazione è esplicita per `LEA-213`: non abilita automaticamente tutte le Aura del catalogo.

**Limiti noti:** il controllo delle azioni basate sullo stato per ogni possibile cambio di legalità dell'incantamento è ancora parziale; il cleanup è applicato quando il permanente incantato cambia zona. Non è ancora implementata una gestione generale delle Aura né l'intero modello storico di assegnazione/controllo degli incantesimi. La gestione della pila resta un modello operativo provvisorio e non una dichiarazione di piena fedeltà al timing Alpha del 1993.


## v0.22 — Aura con modificatori statici

- Aggiunto `AlphaAuraRegistry` con implementazioni esplicite per Holy Strength (LEA-024, +1/+2) e Unholy Strength (LEA-131, +2/+1).
- Le Aura sono lanciate con bersaglio creatura e vengono collegate alla risoluzione; i bonus entrano nel calcolo delle caratteristiche effettive.
- I modificatori sono identificati dalla specifica istanza Aura e vengono rimossi quando quella Aura lascia il campo, senza interferire con altri bonus o altre Aura.
- Regeneration (LEA-213) resta supportata tramite il sistema di rigenerazione della v0.21.
- Giant Strength non è presente nel catalogo Alpha importato e non è stata implementata.
- Dettagli, testi Alpha e limiti: `docs/AURA_STATIC_MODIFIERS_V0_22.md`.

## v0.23 — Phase integration prototype

La v0.23 aggiunge un adapter opzionale e isolato per preparare l'integrazione con Phase tramite un bridge WASM. Il motore Alpha JavaScript v0.22 resta invariato e autorevole; non è incluso alcun binario WASM Phase in questa release. Vedi [`docs/PHASE_INTEGRATION_V0_23.md`](docs/PHASE_INTEGRATION_V0_23.md) per contratto, limiti e piano di migrazione.


## v0.24 — Phase WASM bridge

Aggiunto `PhaseWasmBridge`, wrapper opzionale sugli export reali `engine_wasm` di Phase. Il motore Alpha JavaScript resta il riferimento operativo. L'integrazione richiede un database carte nel formato Phase/MTGJSON e non converte ancora il catalogo Alpha né i comandi Alpha. Vedi `docs/PHASE_INTEGRATION_V0_23.md` per commit Phase fissato, API usate e limiti.


## Phase integration — v0.25

The optional Phase integration now includes a name-based mapper from local LEA IDs to printed names (`src/integration/AlphaPhaseCardMapper.js`). It builds a candidate name-only deck payload; it does not convert the historical catalogue into Phase `card-data.json` or translate rules text into effects. The bridge also checks Phase initialization/action errors and calls `clear_game_state()` on reset. See `docs/PHASE_ALPHA_MAPPING_V0_25.md`.

## v0.26 — Phase card-data compatibility audit

`AlphaPhaseCompatibility` compares the 295-card local Alpha catalogue with a separately supplied Phase card-data JSON document by exact English card name. It can build a limited test deck from the intersection and report excluded cards. This is strictly a name-presence check: it does not prove matching printings, rules text, implemented card behavior, or Alpha-era rules compatibility. No Phase database or WASM binary is bundled.


## v0.27 — Phase Compatibility Lab

La pagina principale ora offre un flusso browser locale per caricare un `card-data.json` Phase, eseguire un audit dei nomi Alpha e generare/esportare un mazzo di prova composto solo da carte trovate nel database caricato. Il JSON selezionato viene letto tramite File API nel browser; non viene inviato a un backend e non viene scaricato alcun database automaticamente.

Avvio: `npm install` e `npm run dev`. L'audit confronta esclusivamente i nomi: non certifica identità di stampa, legalità, supporto delle abilità o compatibilità con le regole Alpha.

## Phase WASM runtime (v0.28)

The Compatibility Lab can optionally load a locally built Phase wasm-bindgen package. See `docs/PHASE_RUNTIME_LOADER_V0_28.md`. Copy the generated JS and WASM files into `public/phase/`; this archive intentionally does not bundle third-party binaries. Successful loading verifies the runtime bridge only, not a playable game or Alpha-era rules compatibility.


## v0.29 — Phase game bootstrap

La Compatibility Lab permette ora di invocare `initialize_game`, leggere lo stato e richiedere le azioni legali, a condizione di fornire runtime, card data e payload nativo Phase. Non viene effettuata conversione automatica del mazzo Alpha. Dettagli: `docs/PHASE_GAME_BOOTSTRAP_V0_29.md`.


## v0.30 — Phase DeckList wire format

La revisione Phase fissata documenta `DeckList` come payload name-only: `player` e `opponent` sono `PlayerDeckList`; `main_deck`, `sideboard`, `commander`, `companion` e le sezioni ausiliarie sono array di nomi carta. `commander` e `companion` sono array, non valori scalari. Il payload include inoltre `ai_decks`, `ai_difficulties` e `draft_set_codes`.

La Compatibility Lab può ora generare `deck_data` per entrambi i giocatori partendo da liste Alpha, escludendo prima i nomi non trovati nell'audit locale. Prima dell'inizializzazione il bridge usa `canonicalCardNames` del runtime Phase per rifiutare i nomi che Phase non risolve: questo evita il comportamento silenzioso di `resolve_names` che scarta le carte sconosciute.

Dettagli e limiti: `docs/PHASE_DECKLIST_WIRE_V0_30.md`. Il binario WASM e `card-data.json` Phase restano dipendenze esterne; nessuna partita reale è dichiarata verificata in questa release.


## Phase runtime su hosting statici

Dalla v0.31 i percorsi del runtime sono relativi alla pagina e supportano deployment sotto un prefisso (ad esempio GitHub Pages). Copiare `engine_wasm.js` e `engine_wasm_bg.wasm` in `public/phase/` dopo averli generati dalla revisione Phase fissata. La build non include il runtime Phase. Vedi `docs/PHASE_RUNTIME_LOADER_V0_31.md`.


## v0.32 — build riproducibile degli asset Phase

La v0.32 aggiunge `npm run phase:build`, che recupera la revisione Phase fissata `118107f087324479a6cff95a4f5cd1c68d99d32e`, genera `card-data.json` con il generatore della stessa revisione, compila il runtime WASM tramite gli script upstream e copia gli artefatti necessari in `public/phase/`. Il build conserva anche `card-data.provenance.json` e crea `phase-build-manifest.json` con commit, dimensioni e SHA-256.

Prerequisiti: Git, Rust toolchain (il repository Phase fissa `nightly-2026-04-19` e `wasm32-unknown-unknown`), `wasm-bindgen` CLI alla versione indicata dal `Cargo.lock` Phase, Node.js, `jq`, `curl` e `shasum`. La generazione dei dati scarica input MTGJSON; non è un'operazione offline. `npm run phase:verify` controlla manifest, hash, JSON e magic header WASM.

La procedura non è stata eseguita in questo ambiente perché Rust/Cargo/wasm-bindgen non sono installati: il repository contiene lo script riproducibile, non un binario precompilato.

## Phase Integration Lab (v0.33)

Dopo aver eseguito `npm run phase:build`, avvia `npm run dev` e usa **Carica asset locali Phase**. La UI carica il database e il runtime dalla stessa origine, consente l'audit, genera il `deck_data` dai due mazzi Alpha e mostra lo stato nativo Phase e le azioni legali restituite. In alternativa il database può essere selezionato manualmente.

La visualizzazione conserva la proiezione Phase originale: non equivale a una traduzione dello stato in regole Alpha. Le azioni sono mostrate ma non vengono inviate automaticamente; la UI non assume uno schema di comando non ancora verificato. Il motore Alpha resta indipendente.


## v0.34 — Phase legal-action interaction

The Phase Integration Lab can now display each legal action as an opaque JSON preview and submit the selected Phase-native action. The selected object is forwarded unchanged with its player ID and the revision of the legal-action snapshot. After an accepted submission, the state and legal actions are refreshed. Rejected actions are reported without advancing the bridge revision. See `docs/PHASE_LEGAL_ACTIONS_V0_34.md`. This is an experimental Phase path and does not translate Alpha-era rules or actions.


## v0.35 — Phase tabletop projection

La Compatibility Lab include una prima vista da tavolo adattiva alla proiezione nativa Phase. Visualizza i giocatori, i campi scalari e le collezioni riconoscibili per nome di proprietà (per esempio hand, battlefield, graveyard, library, exile e stack), senza dedurre regole o tradurre lo stato in semantica Alpha. Il JSON completo resta disponibile nei dettagli tecnici.


## v0.39 — Blocchi multipli

- Un attaccante può essere bloccato da più creature; ogni creatura può comunque bloccare un solo attaccante.
- I bloccanti vengono registrati nell'ordine di dichiarazione, usato dal motore per assegnare il danno.
- Il danno dei bloccanti viene sommato sull'attaccante; il danno dell'attaccante viene assegnato in ordine ai bloccanti, con gestione del travolgere.
- La rigenerazione rimuove correttamente una singola creatura dall'assegnazione multipla.
- Gli snapshot precedenti con un solo ID di bloccante vengono convertiti al nuovo formato.


## Versione 0.40 — Abilità visibili sulle carte

Le carte in mano e i permanenti sul campo mostrano ora le abilità registrate nel database Alpha come etichette in italiano. Passando il puntatore sopra un'etichetta è disponibile una breve descrizione della relativa abilità (ad esempio Attacco improvviso, Volare, Travolgere, Raggiungere e Difensore). Questa modifica riguarda esclusivamente la presentazione: non modifica il motore delle regole o la risoluzione dei combattimenti.


## v0.44 — Negozio e collezione

La campagna include un negozio con tre offerte casuali di carte singole (comuni 3, non comuni 6, rare 12 crediti) e booster da 15 carte (15 crediti; 1 rara, 3 non comuni, 11 comuni). Gli acquisti confluiscono nella collezione persistente del browser. Vedi `docs/CAMPAIGN_SHOP_V0_44.md`. Le carte della collezione non sono ancora collegate al mazzo demo: l’editor del mazzo è il passo successivo.


## v0.45 — Editor del mazzo

La collezione è ora collegata al mazzo del giocatore. L'editor consente di aggiungere e rimuovere carte possedute, mostra quantità e copie nel mazzo, applica il limite di quattro copie alle carte non-terra base e richiede esattamente 40 carte per il prossimo duello. Le terre base non hanno limite di quattro copie, ma non possono superare le copie possedute. Il mazzo viene salvato in `localStorage`; le modifiche hanno effetto dal duello successivo. Il mazzo iniziale verde viene aggiunto alla collezione una sola volta per consentire di modificarlo. Vedi `docs/DECK_BUILDER_V0_45.md`.


## v0.46 — Fastbond e abilità di mana delle creature

- Fastbond (LEA-192) consente al controllore di giocare più terre nello stesso turno. Ogni terra oltre la prima infligge 1 danno al giocatore per ogni copia di Fastbond che controlla; il trigger è risolto immediatamente come semplificazione del prototipo.
- Llanowar Elves (LEA-210) è registrato nel sistema delle abilità attivate: TAP aggiunge {G} alla riserva di mana. L'abilità rispetta la debolezza da evocazione e non è riutilizzabile finché la creatura resta tappata.
- Le creature con un'abilità attivata che richiede TAP non mostrano più l'azione generica "Tappa", per evitare di tappare la fonte senza risolverne l'abilità.
- Aggiunti test per mana degli Elfi, debolezza da evocazione, terre aggiuntive, danno Fastbond e limite standard senza Fastbond.

Vedi `docs/VERIFICATION_V0_46.md`.


## v0.48 — Anteprima carte in negozio e collezione

L'anteprima ingrandita delle carte è ora disponibile anche dalle offerte di carte singole del negozio, dalla collezione e dalle liste dell'editor del mazzo. È sufficiente cliccare sul riquadro informativo della carta; il pulsante di acquisto e i controlli per aggiungere/rimuovere carte restano separati. Le aree interattive supportano anche Invio e Barra spaziatrice da tastiera. Il pannello mostra nome, costo in mana, rarità, abilità riconosciute e testo delle regole disponibile nel database.


## v0.55 — Winter Orb e Forcefield

- Winter Orb (LEA-275): se STAPpato, durante la fase di STAP limita a una la terra che ciascun giocatore può STAPpare; creature e altri permanenti si STAPpano normalmente.
- Forcefield (LEA-243): durante la finestra di priorità dopo la dichiarazione dei bloccanti, paga {1} e scegli una creatura attaccante non bloccata; il prossimo danno da combattimento che quella creatura infliggerebbe al controllore di Forcefield in questo turno viene ridotto a 1.
- I due comportamenti sono registrati esplicitamente; il testo Alpha originale è conservato nel database.
