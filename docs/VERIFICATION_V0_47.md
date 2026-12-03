# Verifica v0.47 — anteprima delle carte

## Funzionalità

L'anteprima si apre selezionando una carta della mano o un permanente visibile sul campo. Visualizza nome, costo in mana, rarità, parole chiave registrate e testo della carta. Viene preferito `originalText` (testo stampato Alpha); `normalizedText` è usato solo se il primo campo è assente. Per carte prive di testo viene mostrato un messaggio esplicito.

Il pannello può essere chiuso con il pulsante, cliccando sullo sfondo o premendo ESC. Le carte sono raggiungibili anche tramite tastiera (Tab, Invio o Spazio).

## Controlli effettuati

- `node --check src/play.js`: superato.
- Controllo degli ID HTML: nessun duplicato.
- Archivio ZIP: test integrità superato.
- Build Vite e Vitest: non eseguiti, `node_modules` non presente.

Nessuna modifica al motore delle regole, alla progressione o ai salvataggi.
