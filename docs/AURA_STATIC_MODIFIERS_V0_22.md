# Aura static modifiers — v0.22

## Carte Alpha implementate

Il catalogo `cards-alpha.json` contiene queste due Aura con modifiche statiche alle caratteristiche:

| Carta | ID | Testo Alpha importato | Modificatore |
|---|---|---|---|
| Holy Strength | LEA-024 | `Target creature gains +1/+2.` | +1/+2 |
| Unholy Strength | LEA-131 | `Target creature gains +2/+1.` | +2/+1 |

Il catalogo Alpha del progetto non contiene una carta chiamata **Giant Strength**; non viene quindi aggiunta né simulata.

## Comportamento

- Le due carte sono abilitate nel flusso `cast_permanent` solo attraverso `AlphaAuraRegistry`.
- Il bersaglio è una creatura sul campo di battaglia che non abbia protezione dal colore dell'Aura.
- La legalità del bersaglio è ricontrollata alla risoluzione della magia.
- Quando l'Aura entra, viene collegata alla creatura e aggiunge un modificatore con `sourceAuraInstanceId`.
- `getEffectiveStats` include il modificatore nel calcolo di forza e costituzione.
- Quando l'Aura lascia il campo, `ZoneManager` rimuove soltanto il modificatore proveniente da quella specifica istanza.
- Quando la creatura incantata lascia il campo, l'Aura collegata viene mandata al cimitero; i modificatori della creatura vengono azzerati con il cambio di zona.
- Più Aura possono modificare la stessa creatura; rimuoverne una non elimina i bonus delle altre.

## Architettura

`AlphaAuraRegistry.js` contiene definizioni esplicite e verificabili. Il motore non interpreta `originalText` o `normalizedText` a runtime. Le modifiche sono rappresentate come normali voci `instance.modifiers` con durata `while_attached` e identificativo della fonte.

Regeneration (LEA-213) resta registrata come Aura supportata, ma non concede modificatori statici: la sua abilità attivata continua a usare il sottosistema di rigenerazione della v0.21.

## Limiti

- Sono implementate soltanto le due Aura sopra elencate e Regeneration.
- Non è ancora implementata una verifica generale di tutte le azioni basate sullo stato per ogni caso in cui un'Aura diventi illegale senza che il permanente incantato lasci il campo (ad esempio un effetto di protezione acquisito successivamente).
- Non sono implementate Aura che modificano abilità, tipi, colori, controllo o caratteristiche diverse da forza/costituzione.
- Non viene implementata Giant Strength perché non risulta nel catalogo Alpha presente nel progetto.
- Il sistema di priorità/pila resta quello tecnico già presente; la sua corrispondenza esatta con il timing storico Alpha deve essere verificata separatamente.
