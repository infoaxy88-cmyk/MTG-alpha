# Note implementazione — v0.3

## Controller e azioni
La UI e l'AI devono richiedere `GameController.getLegalActions(playerId)` e inviare soltanto una delle azioni restituite tramite `dispatch`. I comandi non presenti nell'elenco vengono rifiutati.

Azioni supportate:
- `advance_phase`: solo giocatore attivo.
- `play_land`: fase `main`, terra in mano, limite operativo di una terra per turno.
- `cast_sorcery`: fase `main`, stregoneria in mano, resolver registrato e costo pagabile.

## Lancio stregonerie
`SpellResolverRegistry` associa un ID carta a una funzione sincrona. Nessun testo di carta viene interpretato automaticamente. Il controller paga il costo, invoca il resolver, sposta la carta in cimitero e produce eventi. In caso di errore ripristina lo snapshot.

Il sistema non modella una pila/stack né finestre di priorità. Non offre istantanei, permanenti o costi X. Consultare `SPELL_CASTING.md`.

## Regole ancora da verificare
Le fasi e il limite terra/turno sono ancora un modello operativo. Draw, untap, mana burn, combat timing, priorità, interruzioni e altre regole Alpha non vengono automatizzati o dedotti dalle regole moderne.

## v0.11 — Abilità attivate di produzione mana

È stato introdotto `ActivatedAbilityRegistry`, separato dal testo delle carte. La registrazione descrive esplicitamente costo (tappare/sacrificare), effetto e finestra temporale; in questa versione l'unico effetto supportato è la produzione immediata di mana.

Abilità registrate sulla base del campo `originalText` del catalogo Alpha:
- Black Lotus (LEA-232): tappare e spostare nel cimitero (il testo Alpha dice "discarded", qui modellato come sacrificio); aggiunge tre mana di un singolo colore scelto (W/U/B/R/G).
- Mox Emerald, Jet, Pearl, Ruby e Sapphire (LEA-261–265): tappare; aggiunge un mana rispettivamente G/B/W/R/U.
- Sol Ring (LEA-269): tappare; aggiunge due mana incolori.

Le azioni sono generate dal motore, validate nuovamente al dispatch e risolte in modo atomico con ripristino dello snapshot in caso di errore. Le abilità mana possono essere attivate anche fuori dalla fase principale e durante una scelta di mantenimento pendente, così da poter produrre il mana necessario a pagarlo.

Limiti espliciti: non è ancora implementato un sistema completo di priorità/interruzioni, pila o risoluzione di abilità non-mana. La finestra "any_priority" è una semplificazione operativa limitata al giocatore attivo. Le abilità dei Circle of Protection non sono incluse: il loro testo Alpha richiede scelta della fonte e prevenzione del danno, che necessitano di un sottosistema di prevenzione e di finestre di risposta più complete. Non si presume che ogni abilità sia utilizzabile liberamente in ogni momento storico.

## v0.12 — Circle of Protection

`PreventionAbilityRegistry` registra soltanto Circle of Protection: Blue/Green/Red/White (LEA-010..013), usando i testi `originalText` del catalogo. Il difensore può attivare la prevenzione nella finestra modellata di dichiarazione dei bloccanti, scegliendo una specifica istanza avversaria del colore appropriato e pagando `{1}`. Il primo danno da combattimento di quella fonte contro il giocatore è prevenuto. La prevenzione ripetuta, le finestre di priorità generali e i danni non da combattimento restano fuori ambito e sono documentati in `PREVENTION_ABILITIES.md`.
