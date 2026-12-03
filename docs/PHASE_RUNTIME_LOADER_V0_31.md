# Phase runtime loading — v0.31

## Problema risolto

La v0.30 usava percorsi predefiniti assoluti (`/phase/...`). Su hosting statici pubblicati sotto un prefisso, come `https://utente.github.io/nome-repository/`, tali URL puntano alla root del dominio invece che alla cartella del progetto.

## Comportamento v0.31

- I percorsi predefiniti sono relativi: `phase/engine_wasm.js` e `phase/engine_wasm_bg.wasm`.
- `PhaseRuntimeLoader` risolve i percorsi rispetto a `document.baseURI` (o a `baseUri` in test).
- Modulo JavaScript e file WASM devono avere la stessa origine della pagina.
- URL HTTP(S) esterni, protocolli non web e URL protocol-relative verso un host differente vengono rifiutati.
- Vite usa `base: "./"` per produrre riferimenti agli asset relativi, adatti a hosting statici con prefisso.

## Installazione degli asset Phase

Copiare nella cartella `public/phase/` della build locale i due file prodotti dalla procedura `wasm-bindgen` della revisione Phase fissata:

- `engine_wasm.js`
- `engine_wasm_bg.wasm`

La build Vite li pubblica in `dist/phase/`. Questa release non contiene né genera i binari Phase: l'assenza degli asset resta un errore esplicito in fase di caricamento.

## Verifiche e limiti

I test unitari controllano risoluzione sotto un prefisso GitHub Pages, URL same-origin e rifiuto di URL remoti. Non dimostrano che il pacchetto WASM Phase sia presente, che compili o che una partita venga inizializzata. La compatibilità con le regole Alpha non è implicata.
