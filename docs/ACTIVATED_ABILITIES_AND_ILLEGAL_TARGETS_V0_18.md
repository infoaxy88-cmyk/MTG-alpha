# v0.18 — Abilità attivate non-mana e bersagli illegali

## Abilità attivate

`ActivatedAbilityRegistry` distingue ora le abilità mana (`add_mana`) dalle abilità non-mana. Le abilità mana continuano a risolversi immediatamente e non usano la pila. Le abilità non-mana registrate con effetto `damage` e targeting `player_or_creature` vengono invece attivate pagando i costi, inserite nella pila e risolte dopo i normali passaggi di priorità del sottosistema.

### Carta abilitata

- **Prodigal Sorcerer — LEA-073**
- Testo Alpha importato: `Tap to do 1 damage to any target.`
- Implementazione esplicita: costo di tap; un danno a un giocatore o a una creatura bersaglio. La fonte creatura non può attivare un'abilità con costo di tap nello stesso turno in cui è entrata sul campo (vincolo di convocazione modellato dal motore).
- Se la fonte lascia il campo dopo l'attivazione, l'abilità già sulla pila resta indipendente dalla fonte e può risolversi.

Le abilità non-mana possono essere attivate dalla fase principale gestita oppure durante una finestra di priorità già aperta. Questo è un modello tecnico incrementale: non certifica ancora tutte le restrizioni temporali delle regole Alpha.

## Bersagli illegali

- Lightning Bolt controlla di nuovo il bersaglio alla risoluzione. Se la creatura non è più sul campo o è protetta dal rosso, la magia non produce effetto e viene comunque spostata nel cimitero.
- La resistenza effettiva della creatura viene ricalcolata alla risoluzione, anziché fidarsi dei dati memorizzati quando è stato scelto il bersaglio.
- Counterspell controlla che la magia bersaglio sia ancora nella pila. Se non lo è più, Counterspell si risolve senza effetto e va nel cimitero.
- Se un bersaglio diventa illegale, il resolver emette `spell_fizzled`; non viene sollevata un'eccezione che interrompe la risoluzione.

## Limiti noti

- È supportata una sola abilità non-mana (Prodigal Sorcerer) e un solo schema di effetto (danno a giocatore/creatura).
- Non sono implementati ancora bersagli multipli, bersagli divisi, scelta di X, abilità innescate, copie o sostituzioni.
- La verifica delle protezioni usa le registrazioni esplicite attualmente presenti nel motore; non copre ancora tutte le carte Alpha con protezione.
- La semantica dei bersagli è implementata per le carte registrate, non derivata automaticamente dal testo delle carte.
- La suite Vitest deve essere eseguita nell'ambiente con le dipendenze installate.
