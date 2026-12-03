# Sistema di upkeep — v0.10

Il motore usa `UpkeepTriggerRegistry`: gli effetti vengono registrati esplicitamente per ID carta. `originalText` e `normalizedText` sono dati consultivi e non vengono mai interpretati a runtime.

## Carte abilitate

| Carta | Comportamento registrato | Mancato pagamento |
|---|---|---|
| Copper Tablet (LEA-238) | 1 danno al giocatore attivo durante l'upkeep di ciascun giocatore | — |
| Conversion (LEA-015) | costo {W}{W} durante l'upkeep del controllore | spostata al cimitero (testo stampato: “discarded”) |
| Phantasmal Forces (LEA-067) | costo {U} durante l'upkeep del controllore | distrutta |
| Stasis (LEA-080) | costo {U} durante l'upkeep del controllore | distrutta |
| Force of Nature (LEA-194) | costo {G}{G}{G}{G} durante l'upkeep del controllore | 8 danni al controllore |

I costi sono scelte esplicite: se il mana è disponibile, il Rules Engine espone `pay_upkeep` e `decline_upkeep`; se non è disponibile, espone soltanto `decline_upkeep`. La fase non può avanzare finché la coda degli obblighi non è vuota. Gli obblighi sono presentati uno alla volta in ordine stabile di istanza.

## Regole ausiliarie

- Stasis registra l’effetto statico `skip_untap`: impedisce lo STAP nella fase `untap` di entrambi i giocatori finché è sul campo.
- Copper Tablet è un innesco di ciascun upkeep, indipendentemente dal controllore.
- Il costo di Force of Nature non pagato infligge danno al suo controllore; non impedisce di attaccare, coerentemente con il testo stampato Alpha presente nel catalogo.

## Provenienza e cautele

I comportamenti e i costi sopra sono stati configurati usando i campi `originalText` del catalogo LEA fornito nel progetto. Il catalogo è un'importazione MTGJSON non verificata indipendentemente carta per carta: la configurazione è quindi una prima implementazione esplicita, non una certificazione storica definitiva. In particolare, la formulazione stampata di Conversion dice genericamente “during upkeep”; il motore la tratta operativamente come upkeep del controllore, scelta da sottoporre a verifica storica.

Non sono ancora implementati l'ordinamento scelto dal giocatore per più abilità innescate, risposte/interruzioni durante upkeep, prevenzione del danno, effetti statici generali o un sistema universale per tutti gli upkeep del set.
