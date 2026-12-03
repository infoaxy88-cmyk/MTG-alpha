# Verifiche v0.36

## Verifiche eseguite nell'ambiente di preparazione

- `node --check` su tutti i file JavaScript in `src/`, `tests/` e `scripts/`.
- Catalogo locale caricato: 295 carte.
- Verificata la composizione di entrambi i mazzi dimostrativi: 40 carte ciascuno.
- Verificata la produzione di mana da tutte e cinque le terre base.
- Verificato che una terra già TAP non generi una seconda azione di produzione.
- Verificata la sequenza terra → mana → lancio creatura → passaggi di priorità → risoluzione in campo di battaglia.
- Verificato il flusso minimo dell'avversario automatico: gioca una Montagna, la TAP per mana, lancia Mons's Goblin Raiders e risolve la magia in pila.
- Verificata la corrispondenza tra tutti gli ID DOM usati da `src/play.js` e `index.html`.

## Non verificato

L'installazione npm nell'ambiente di preparazione è andata in timeout. Di conseguenza non sono stati eseguiti `npm test` e `npm run build` con Vite/Vitest. La build deve essere verificata dopo `npm install` in un ambiente con accesso al registry npm.

Non è stato eseguito un test end-to-end con browser reale. Il prototipo usa il motore Alpha JavaScript e non richiede Phase WASM.
