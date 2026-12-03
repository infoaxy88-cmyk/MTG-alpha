# v0.14 — Finestre di priorità nel combattimento

## Comportamento implementato

Il `GameController` collega il `PriorityManager` al flusso di combattimento esistente:

1. Dopo `finish_attackers` apre `after_attackers`, con priorità iniziale al difensore.
2. La finestra si chiude dopo due passaggi consecutivi. Solo allora inizia `declare_blockers`.
3. Dopo `finish_blockers` apre `after_blockers`, con priorità iniziale al giocatore attivo.
4. Dopo due passaggi consecutivi, il combattimento viene risolto dal resolver già esistente.
5. Durante `after_attackers`, il difensore può usare le abilità Circle of Protection già implementate e poi passare priorità. Nelle finestre non sono ancora disponibili istantanei o altre abilità in pila tramite il controller.

## Stato delle regole

Questa è un'integrazione architetturale **provvisoria**, non una dichiarazione di conformità alle regole di Limited Edition Alpha. L'ordine delle finestre e il giocatore che riceve per primo la priorità devono essere verificati contro una fonte storica autorevole prima di essere considerati definitivi. Il modello attuale usa passaggi alternati e chiusura dopo due passaggi consecutivi; non afferma che la pila moderna sia applicabile indistintamente a tutte le categorie di effetti Alpha.

## Limiti noti

- Nessun lancio di istantanei durante queste finestre.
- Nessuna attivazione di abilità non-mana in risposta.
- Nessuna risoluzione di oggetti in pila collegata al combattimento.
- Nessuna finestra separata tra danno da attacco improvviso e danno normale.
- Nessun supporto per banding, assegnazioni multiple dei bloccanti o danno distribuito.
- La risoluzione del danno resta quella già presente nella versione precedente.

L'obiettivo di questa versione è rendere esplicito il punto di aggancio della priorità e impedire che il combattimento si risolva prima che le finestre previste dal modello siano chiuse, senza introdurre effetti di carte non ancora implementati.
