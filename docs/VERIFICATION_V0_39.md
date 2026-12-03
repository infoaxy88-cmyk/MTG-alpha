# Verifica v0.39 — Blocchi multipli

## Modifiche
- `combat.blockers` ora supporta una lista di istanze bloccanti per ogni attaccante.
- Il generatore delle azioni legali continua a impedire che la stessa creatura blocchi più di un attaccante.
- È possibile aggiungere ulteriori bloccanti allo stesso attaccante fino alla conferma della fase.
- La risoluzione dei danni considera tutti i bloccanti, in ordine di dichiarazione, e somma i danni di ritorno sull'attaccante.
- Il travolgere assegna danno al giocatore dopo aver assegnato danno letale a tutti i bloccanti ancora presenti.
- Il runner IA mantiene una scelta prudente: al massimo un bloccante per attaccante.
- La rigenerazione rimuove la creatura rigenerata dalla lista dei bloccanti senza cancellare gli altri assegnamenti.
- Il ripristino degli snapshot migra i vecchi valori scalari al nuovo formato array.

## Verifiche eseguite
- `node --check` su tutti i file JavaScript in `src/` e `tests/`: superato.
- Test manuale automatizzato del flusso di combattimento: un 4/4 bloccato da due 2/2; entrambi i bloccanti vengono dichiarati, i danni sono assegnati a entrambi e tutte e tre le creature finiscono nel cimitero: superato.
- `npm install --ignore-scripts --no-audit --no-fund`: non completato entro 120 secondi.
- Di conseguenza Vitest e build Vite non sono stati eseguiti.

## Limite noto
L'ordine di assegnazione dei danni ai bloccanti è determinato dall'ordine in cui il giocatore li dichiara. Non è ancora presente un'interfaccia dedicata per riordinare i bloccanti dopo la dichiarazione.
