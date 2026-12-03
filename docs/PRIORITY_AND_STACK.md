# Priorità e pila — v0.13

Aggiunti `PriorityManager` e `StackResolverRegistry` come sottosistema autonomo.

- `openWindow(window, firstPlayerId)`: apre una finestra e assegna la priorità.
- `addToStack(playerId, kind, payload)`: inserisce un oggetto esplicitamente registrato e assegna priorità all'avversario.
- `pass(playerId)`: alterna i passaggi; due passaggi consecutivi risolvono l'oggetto LIFO in cima oppure chiudono la finestra se la pila è vuota.
- `getLegalActions(playerId)`: espone il passaggio soltanto a chi ha priorità.
- I resolver sono sincroni, espliciti e atomici rispetto allo snapshot dello stato.

**Limiti:** questo sottosistema non è ancora collegato alle fasi, al lancio delle magie o al combattimento. Non si presume che tutte le categorie di effetti di Magic Alpha usino la pila moderna. La corrispondenza delle finestre con le regole del 1993 deve essere verificata prima dell'integrazione.
