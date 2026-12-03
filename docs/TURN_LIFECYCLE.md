# Turn lifecycle v0.7

## Automazioni

- `untap`: stappa i permanenti sul campo controllati dal giocatore attivo.
- `draw`: pesca la prima istanza della library (indice 0). Se la libreria è vuota, la partita termina e il giocatore avversario vince.
- `discard`: se la mano supera `handLimit` (default 7), `LegalActionGenerator` offre solo azioni `discard_card`; ogni azione identifica una precisa istanza.
- `end` / `cleanup`: azzera il danno marcato sui permanenti ancora sul campo.

## Limiti e scelte provvisorie

La regola del limite mano a sette e l'automatismo di pescata sono configurazioni operative, non una certificazione filologica delle regole Alpha. Non viene ancora implementato il mantenimento (upkeep) con abilità innescate, né la gestione delle abilità di fine turno o la scadenza dei modificatori. Non si presume alcun sistema di stack o priorità. La pescata automatica richiede `ZoneManager` configurato nel `TurnManager` (il `GameController` lo collega automaticamente).
