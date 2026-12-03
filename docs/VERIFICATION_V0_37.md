# Verifiche v0.37

## Problema 1 — Foresta e creatura da un mana verde

Il mazzo dimostrativo precedente conteneva creature con costo `{1}{G}` o superiore. Una sola Foresta produce `{G}` e non può pagare `{1}{G}`: il generatore delle azioni legali si comportava correttamente, ma il mazzo non offriva una creatura da un solo mana verde. La v0.37 aggiunge quattro Llanowar Elves (`{G}`) e garantisce un esemplare nella mano iniziale dimostrativa.

Verifica diretta con Node: giocare Forest → TAP Forest → `cast_permanent` per Llanowar Elves presente tra le azioni legali.

## Problema 2 — Turno dell'avversario che non termina

Il vecchio driver AI si fermava a ogni finestra di priorità assegnata al giocatore e poteva lasciare la fase di dichiarazione dei bloccanti in attesa di un'azione manuale anche quando non esistevano bloccanti legali. La v0.37 introduce `DemoAiRunner`:

- passa automaticamente la priorità umana quando non esistono istantanei o abilità non-mana utilizzabili;
- conserva la scelta del giocatore quando esistono risposte significative;
- conferma automaticamente la dichiarazione vuota dei bloccanti;
- lascia al giocatore la scelta quando esistono bloccanti legali;
- continua il turno AI fino al turno umano o a una decisione reale richiesta al giocatore.

Verifica diretta con Node: turno AI senza permanenti o risposte → chiusura delle finestre di priorità, conferma blocchi vuota, completamento delle fasi e passaggio al turno umano (`untap`).

## Controlli

- `node --check` su `src/play.js`, `src/engine/DemoAiRunner.js` e nuovo test.
- Smoke test diretto del controller: una Foresta genera `{G}` e rende legale `cast_permanent` per Llanowar Elves.
- Smoke test diretto del driver AI: ritorno al giocatore umano in fase `untap`, senza finestra di priorità aperta.
- `npm test` e `npm run build` non eseguiti in questo ambiente: le dipendenze Vite/Vitest non sono installate.
- Nessun test end-to-end con browser reale eseguito.
