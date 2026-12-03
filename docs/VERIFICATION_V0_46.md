# Verifica v0.46 — Fastbond e Llanowar Elves

## Modifiche

- `LEA-210` Llanowar Elves: abilità attivata di mana registrata (`TAP` → `{G}`). L'azione è immediata e non usa la pila. La debolezza da evocazione impedisce l'attivazione nel turno in cui la creatura entra sul campo.
- `LEA-192` Fastbond: il controllore può giocare ulteriori terre oltre la prima nel turno. Ogni terra aggiuntiva causa 1 danno per ogni copia di Fastbond controllata. Per semplicità del prototipo, il trigger si risolve immediatamente dopo l'ingresso della terra, invece di usare la pila.
- Le creature con abilità registrate che hanno un costo TAP non ricevono anche l'azione generica `tap_creature`.

## Verifiche eseguite

- Smoke test Node: Llanowar Elves aggiunge un mana verde e si tappa.
- Smoke test Node: l'abilità non è disponibile nel turno in cui la creatura entra sul campo.
- Smoke test Node: Fastbond permette tre terre nello stesso turno e infligge due danni per le due terre oltre la prima.
- Smoke test Node: senza Fastbond resta valido il limite di una terra per turno.
- `node --check` sui moduli modificati e sul nuovo test: superato.

La suite Vitest e la build Vite non sono state eseguite: `node_modules` non è presente nell'ambiente. È stato aggiunto `tests/AlphaManaAndFastbondV046.test.js` per eseguirle localmente.
