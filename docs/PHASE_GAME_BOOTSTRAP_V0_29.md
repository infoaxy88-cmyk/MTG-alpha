# Phase game bootstrap — v0.29

## Scope

La Compatibility Lab ora espone un percorso esplicito per inizializzare una partita tramite `PhaseWasmBridge`, leggere lo stato iniziale e interrogare le azioni legali.

## Procedura

1. Compilare il package `engine-wasm` della revisione Phase fissata e copiare il glue JS e il file `.wasm` in `public/phase/`.
2. Caricare il runtime locale dalla sezione dedicata.
3. Caricare il JSON del database carte Phase. La stessa stringa JSON viene passata a `load_card_database`.
4. Inserire un oggetto `deck_data` Phase-native nel campo dedicato. `format_config` e `match_config` sono opzionali e vengono passati senza trasformazioni.
5. Inizializzare la partita, poi interrogare le azioni legali indicando il player ID numerico.

## Limiti espliciti

- Il progetto non contiene i binari WASM né il database Phase.
- La struttura interna di `deck_data`, `format_config` e `match_config` deve provenire dalla documentazione/API della revisione Phase fissata; l'interfaccia non inventa un formato.
- Il mazzo Alpha esportato dalla Compatibility Lab NON viene convertito automaticamente in `deck_data`. La corrispondenza dei nomi non dimostra equivalenza delle carte o delle regole.
- La UI consente di inizializzare e ispezionare, ma non offre ancora un editor generico sicuro per tutte le azioni native Phase.
- Nessuna azione Phase viene tradotta in comando Alpha. Il motore Alpha resta indipendente e autorevole per le regole LEA.

## API coinvolte

Il flusso usa gli export già fissati in `PHASE_API_PIN_V0_24.md`: `load_card_database`, `initialize_game`, `get_game_state`, `get_legal_actions_for_viewer_js` e `clear_game_state`.
