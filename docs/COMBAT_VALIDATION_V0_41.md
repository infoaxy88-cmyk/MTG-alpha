# Validazione del combattimento — v0.41

## Obiettivo

Questa versione consolida la copertura di regressione del combattimento già implementato. Non introduce nuove abilità e non cambia intenzionalmente la risoluzione delle partite: aggiunge scenari automatici che verificano i casi che hanno generato dubbi durante il collaudo.

## Scenari coperti

- Due creature 2/1 attaccano; una viene bloccata da una 1/1: entrambe le creature coinvolte muoiono, mentre l'altra attaccante infligge 2 danni al giocatore.
- Una creatura 3/3 viene bloccata da due creature 2/1: il danno dei bloccanti è simultaneo e tutte e tre le creature muoiono.
- Una creatura 5/5 con Trample viene bloccata da due creature 2/2: assegna 2 danni letali a ciascun bloccante e 1 danno in eccesso al giocatore.
- First strike: il danno del primo passaggio viene risolto prima del danno normale; una creatura uccisa nel primo passaggio non infligge danno nel secondo.

## Regole già presenti nel motore e mantenute

- Un bloccante può essere assegnato a un solo attaccante.
- Più creature possono bloccare lo stesso attaccante.
- Le creature che infliggono danno nello stesso passaggio vengono valutate prima delle azioni di stato che distruggono quelle letalmente danneggiate.
- Una creatura rimasta bloccata non infligge danno al giocatore solo perché tutti i suoi bloccanti sono successivamente rimossi dal combattimento; Trample è l'eccezione gestita dal motore.
- Le abilità First strike, Flying, Trample, Vigilance, Defender e le protezioni esplicitamente registrate restano gestite secondo l'implementazione corrente.

## Limiti noti

Questa suite non certifica la conformità completa alle regole storiche Alpha. In particolare Banding e Rampage non sono implementate. Anche la scelta manuale dell'ordine dei bloccanti e l'assegnazione manuale del danno non sono ancora offerte dall'interfaccia. Le etichette delle abilità importate dal database non costituiscono da sole una verifica storica carta per carta.

## Verifica

Eseguire `npm test`. La suite aggiunta è `tests/CombatValidationV041.test.js`.
