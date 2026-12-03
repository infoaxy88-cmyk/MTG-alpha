# Effect Engine — v0.4

## Obiettivo

Fornire primitive riutilizzabili per gli effetti delle carte, senza interpretare automaticamente `originalText` o `normalizedText`. Una carta riceve un effetto soltanto tramite una configurazione esplicita e revisionata.

## API

```js
const effectEngine = new EffectEngine({ gameState, zoneManager });
const registry = new SpellResolverRegistry();
effectEngine.register(registry, "CARD-ID", [
  { type: "damage", amount: 3, player: "opponent" }
]);
```

Il metodo `register` crea un resolver sincrono nel registro delle magie. La risoluzione e la gestione atomica degli errori restano responsabilità del `GameController`.

## Primitive disponibili

| Tipo | Parametri essenziali | Comportamento |
|---|---|---|
| `damage` | `amount`, `player` oppure `targets` | Riduce i punti vita o marca danno su un permanente |
| `gain_life` | `amount`, `player` | Aumenta i punti vita |
| `lose_life` | `amount`, `player` | Riduce i punti vita |
| `draw` | `count`, `player` | Sposta carte dalla cima della biblioteca alla mano |
| `discard` | `targets` | Sposta carte indicate dalla mano al cimitero |
| `destroy` | `targets` | Sposta permanenti indicati nel cimitero |
| `tap` / `untap` | `targets` | Modifica lo stato tapped |
| `modify_stats` | `targets`, `power`, `toughness`, `duration` | Aggiunge un modificatore alle caratteristiche |

I selettori giocatore supportati sono `caster`, `opponent`, `owner` oppure un ID esplicito. Per i permanenti, usare `targets: [instanceId]`, `target: "target"` con `context.targets`, oppure `target: "self"` quando si riferisce all'istanza della magia.

## Limiti espliciti

- Non viene effettuato parsing del testo delle carte.
- `destroy` non simula rigenerazione o sostituzioni.
- Il danno ai permanenti viene marcato, ma non esistono ancora assegnazione danni in combattimento o azioni basate sullo stato.
- `draw` da biblioteca vuota genera un errore; la regola di perdita per impossibilità di pescare non è ancora implementata.
- `discard` richiede istanze esplicite: non sceglie autonomamente carte dalla mano.
- I modificatori vengono registrati, ma non esiste ancora un calcolo centralizzato di forza/costituzione effettive né scadenza automatica dei modificatori.
- Non sono implementati prevenzione, sostituzione, rigenerazione, sacrificio, ricerca, controllo, counterspell o effetti continui.
- Ogni effetto e ogni carta devono essere verificati contro il testo stampato Alpha e le regole storiche prima di essere aggiunti al catalogo eseguibile.
