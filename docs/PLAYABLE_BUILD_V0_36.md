# Build giocabile v0.36

## Avvio Windows

1. Estrarre l'archivio ZIP in una cartella.
2. Installare Node.js 20 o successivo.
3. Fare doppio clic su `AVVIA_GIOCO.bat`.
4. Attendere l'installazione delle dipendenze al primo avvio.
5. Aprire l'URL locale stampato da Vite (normalmente `http://127.0.0.1:5173`).

## Avvio manuale

```bash
npm install
npm run dev
```

## Modalità di gioco

- Duello single-player: mazzo verde contro mazzo rosso gestito da un'AI euristica.
- 40 carte per mazzo, mano iniziale di sette.
- Il giocatore seleziona le azioni legali nel pannello inferiore.
- L'AI gioca terre, produce mana, lancia creature, dichiara gli attaccanti e passa priorità.
- Le fasi e le azioni sono gestite da `GameController`; la UI non modifica direttamente lo stato delle carte.

## Limiti

- Non è ancora una versione completa o certificata delle regole Alpha.
- L'AI usa una strategia semplice e non valuta tattiche complesse.
- Non c'è ancora mulligan, salvataggio persistente o scelta del mazzo.
- La base mana delle demo usa soltanto terre base. La riserva viene svuotata ai cambi di fase per evitare che il mana si accumuli tra fasi/turni; il mana burn non è applicato.
- Il mana burn non è applicato e alcune assunzioni del motore restano provvisorie.
- Solo le carte con supporto esplicito nel motore producono effetti; il resto del catalogo resta consultabile ma non implementato.
- Phase WASM non è necessario per questa modalità.
