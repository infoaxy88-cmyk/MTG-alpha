# Aura e Regeneration — v0.21

## Carta coperta

**Regeneration — LEA-213**

- Tipo catalogo: `Enchantment — Aura`
- Costo di lancio: `{1}{G}`
- Testo Alpha importato (`originalText`): `{G} Target creature regenerates.`
- Testo Oracle importato (`normalizedText`): mantenuto distinto nel catalogo; non viene usato come istruzione eseguibile.

## Comportamento implementato

1. La carta è offerta come `cast_permanent` soltanto se esiste almeno una creatura bersagliabile e il costo è pagabile.
2. Il bersaglio viene incluso nell'azione legale e nel payload dell'oggetto in pila.
3. Alla risoluzione il bersaglio viene ricontrollato. Deve essere ancora una creatura sul campo e non deve avere protezione dal verde.
4. Se il bersaglio non è più legale, l'Aura non entra sul campo e viene messa nel cimitero.
5. Se è legale, l'Aura entra sul campo con `attachedToInstanceId` che identifica la creatura incantata.
6. L'abilità attivata `{G}` è registrata come `grant_regeneration`, bersaglia esclusivamente la creatura collegata a quella specifica istanza di Aura e usa la pila del motore.
7. Alla risoluzione l'Aura deve essere ancora sul campo e collegata al bersaglio; altrimenti l'abilità fallisce. Se è legale, aggiunge uno scudo di rigenerazione.
8. Quando il permanente incantato lascia il campo, `ZoneManager` sposta al cimitero anche l'Aura collegata.
9. Gli scudi concessi da Death Ward e dall'abilità di Regeneration sono associati al turno corrente e scadono durante la fase `end`; uno scudo non consumato non resta attivo nei turni successivi.

## Regole e limiti

- `originalText` è la base del comportamento registrato; `normalizedText` è solo dato di riferimento.
- La rigenerazione continua a usare il sottosistema v0.20: sostituisce un evento di distruzione, non il sacrificio, l'esilio o il passaggio al cimitero per costituzione pari o inferiore a zero.
- Gli scudi generati dalle carte hanno scadenza a fine turno; il campo numerico legacy `regenerationShields` è mantenuto per compatibilità con test e stati creati manualmente senza metadati di scadenza.
- L'implementazione è specifica per `LEA-213`; le altre Aura restano `catalog_only`.
- Non è ancora presente un motore generale di azioni basate sullo stato per tutti i casi in cui un'Aura diventa illegalmente assegnata senza che il permanente incantato cambi zona (per esempio un cambiamento di protezione).
- La pila e la priorità sono il modello tecnico già presente nel progetto; il loro rapporto con il timing storico Alpha resta da verificare separatamente.
