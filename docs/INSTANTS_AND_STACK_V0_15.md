# v0.15 — Istantanei e pila: supporto iniziale

## Obiettivo
Collegare al controller il sottosistema di pila introdotto in v0.13, senza convertire automaticamente tutto il sistema di timing in una versione moderna delle regole.

## Comportamento implementato
- Durante una finestra di priorità già aperta, il giocatore che detiene la priorità può lanciare un istantaneo se:
  - la carta è in mano ed è di proprietà del giocatore;
  - il tipo è `Instant`;
  - esiste un resolver esplicito registrato;
  - il costo è pagabile e non contiene `{X}`.
- Il costo viene pagato al lancio.
- La carta viene rappresentata da un elemento `instant_spell` nella pila; resta nella zona mano fino alla risoluzione. Il controller impedisce di rilanciare la stessa istanza mentre è in pila.
- La priorità passa all'avversario.
- Due passaggi consecutivi risolvono l'elemento in cima alla pila (LIFO). Dopo la risoluzione la priorità torna al controllore dell'elemento.
- La carta risolta viene spostata al cimitero.

## Carta inclusa
`LEA-098 — Dark Ritual` è registrata in `AlphaInstantResolvers.js`. Il resolver applica esclusivamente il testo stampato importato: aggiunge tre mana neri al pool del lanciatore. Non è stato implementato un parser del testo.

## Limiti espliciti
- Nessun bersaglio: `targets` è vuoto.
- Nessun counterspell o annullamento di un oggetto in pila.
- Nessuna copia di magie, costi alternativi/addizionali o costi `{X}`.
- Nessuna abilità non-mana inserita nella pila.
- Le finestre sono quelle già esposte da v0.14 nel combattimento; non è stata introdotta una finestra generale per ogni fase.
- Il mana burn non è applicato: la relativa regola storica va verificata e integrata separatamente.
- La sequenza e il destinatario iniziale della priorità nelle finestre di combattimento restano provvisori e richiedono verifica su fonti storiche.

## Uso
Il controller registra automaticamente Dark Ritual nel proprio `SpellResolverRegistry` predefinito. Altre carte istantaneo richiedono un resolver esplicito tramite `SpellResolverRegistry.register(cardId, handler)`.
