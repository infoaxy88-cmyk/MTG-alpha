# Phase build pipeline — v0.32

## Obiettivo

Questa versione aggiunge una procedura riproducibile per produrre gli asset locali necessari al `PhaseRuntimeLoader`, senza inserire nel repository Magic Alpha binari precompilati di terze parti.

## Revisione fissata

- Repository: `https://github.com/phase-rs/phase`
- Commit: `118107f087324479a6cff95a4f5cd1c68d99d32e`
- Toolchain Rust dichiarata da Phase: `nightly-2026-04-19`
- Target: `wasm32-unknown-unknown`
- CLI `wasm-bindgen`: deve corrispondere alla versione del `Cargo.lock` di quella revisione.

## Comando

```bash
npm run phase:build
```

Il comando esegue questi passaggi:

1. Clona Phase in `.cache/phase-source` se non esiste già; è possibile indicare un checkout alternativo con `PHASE_SOURCE_DIR`.
2. Recupera e verifica il commit fissato, senza seguire `main`.
3. Verifica che la versione del comando `wasm-bindgen` corrisponda al `Cargo.lock` Phase.
4. Installa il target Rust WASM per la toolchain pin.
5. Esegue `scripts/gen-card-data.sh` upstream, che genera `client/public/card-data.json` e `card-data.provenance.json` usando gli input MTGJSON e il generatore di quella revisione.
6. Esegue `scripts/build-wasm.sh release` upstream. Lo script genera `engine_wasm.js` e `engine_wasm_bg.wasm` in `client/src/wasm/` e compila anche il modulo draft WASM; il controllo upstream sulla shadow stack del modulo engine è mantenuto.
7. Copia gli artefatti necessari in `public/phase/`.
8. Crea `phase-build-manifest.json` con commit Phase, byte e SHA-256 di ciascun artefatto.
9. Esegue la verifica locale degli asset.

## Output

```text
public/phase/
  engine_wasm.js
  engine_wasm_bg.wasm
  card-data.json
  card-data.provenance.json
  phase-build-manifest.json
```

`npm run phase:verify` controlla che il manifest usi il commit previsto, che dimensioni e SHA-256 coincidano, che i due JSON siano validi e che il file WASM inizi con la magic header `\0asm`.

## API Phase verificate nel sorgente fissato

Il bridge usa i seguenti export dichiarati dal crate `engine-wasm`:

- `load_card_database(json_str)` carica il database e restituisce il numero di carte;
- `canonicalCardNames(names)` risolve i nomi canonici in un array allineato;
- `initialize_game(deck_data, seed, format_config_js, match_config_js, player_count, first_player)` inizializza la partita;
- `get_legal_actions_for_viewer_js(player_id)` restituisce l'oggetto delle azioni legali per il giocatore;
- `submit_action(actor, action)` restituisce un esito tagged `applied` o `rejected`;
- `get_game_state()` restituisce la proiezione client `{ state, derived }`;
- `clear_game_state()` libera la partita corrente senza scaricare il database.

La risposta `rejected` di `submit_action` non è una mutazione: dalla v0.32 il bridge non incrementa la revisione locale in quel caso e segnala `PHASE_ACTION_REJECTED`.

## Dati e limiti

- Il generatore usa MTGJSON e può scaricare un corpus di dati voluminoso; non è un passaggio offline.
- `card-data.provenance.json` viene conservato per collegare il database generato al corpus sorgente.
- I file generati sono asset locali e non devono essere committati automaticamente se le dimensioni superano le policy del repository; possono essere generati durante la build/deploy.
- Questa pipeline non traduce il testo Alpha né garantisce che Phase applichi le regole del 1993.
- L'engine Phase è moderno e il test di una partita Phase non equivale a una certificazione di compatibilità Alpha.

## Stato della verifica in questa release

La procedura è stata scritta e sottoposta a controlli statici. Non è stata eseguita end-to-end in questo ambiente: non sono disponibili `rustc`, `cargo`, `rustup` e `wasm-bindgen`. Non si dichiara quindi compilato il runtime né avviata una partita WASM reale.

## Integrazione UI — v0.33

La Compatibility Lab è stata aggiornata a Phase Integration Lab:

- `Carica asset locali Phase` legge `phase/card-data.json` dalla stessa origine e carica `phase/engine_wasm.js` + `phase/engine_wasm_bg.wasm` tramite `PhaseRuntimeLoader`.
- Il caricamento automatico è relativo a `document.baseURI`, quindi conserva il supporto ai deployment GitHub Pages sotto un prefisso.
- Il database può ancora essere selezionato manualmente come alternativa.
- Dopo la generazione del `deck_data` con i due mazzi Alpha e la verifica dei nomi, si può inizializzare la partita Phase.
- Stato nativo e azioni legali vengono mostrati in pannelli distinti; la risposta completa resta consultabile nei dettagli tecnici.
- È possibile aggiornare lo stato senza inviare un'azione.

La UI non interpreta ancora il contenuto delle azioni Phase né le trasforma in comandi Alpha. Non invia azioni arbitrarie: la forma dei payload di azione deve essere collegata solo dopo una verifica specifica degli schemi e dei relativi effetti.
