# Phase DeckList wire format — v0.30

## Verifica delle sorgenti

Repository: https://github.com/phase-rs/phase  
Revision: `118107f087324479a6cff95a4f5cd1c68d99d32e`  
Fonti esaminate:
- `client/src/wasm/engine_wasm.d.ts`: `initialize_game` accetta `DeckList` name-only.
- `crates/engine/src/game/deck_loading.rs`: definizioni `PlayerDeckList` e `DeckList`.
- `crates/engine-wasm/src/lib.rs`: `canonicalCardNames` e `initialize_game`.

## Wire contract

`deck_data` ha questa struttura di alto livello:

```json
{
  "player": { "main_deck": ["Card Name"], "sideboard": [], "commander": [], "companion": [] },
  "opponent": { "main_deck": ["Card Name"], "sideboard": [], "commander": [], "companion": [] },
  "ai_decks": [],
  "ai_difficulties": [],
  "draft_set_codes": []
}
```

Ogni `PlayerDeckList` supporta anche `attraction_deck`, `planar_deck`, `scheme_deck`, `contraption_deck`, `sticker_sheets`, `signature_spell`, `bracket_tier`, `combo_declaration` e `printings`. Le sezioni `commander`, `companion` e `signature_spell` sono array di nomi, non stringhe singole. I campi opzionali omessi hanno default definiti da Serde nel crate Phase.

## Protezione da carte mancanti

Il resolver Phase `resolve_names` ignora i nomi che non trova nel database. Per non inizializzare partite con carte scartate silenziosamente, il bridge interroga prima `canonicalCardNames` e rifiuta il payload se almeno un nome non è risolto.

La UI può generare il payload da due liste Alpha separate. Filtra i nomi attraverso l'audit locale (presenza nel file card-data Phase), poi il bridge ripete la verifica sul runtime caricato. L'audit per nome non certifica l'identità della stampa né la correttezza delle regole.

## Limiti

- Non sono inclusi `engine_wasm.js`, `.wasm` o il `card-data.json` Phase.
- Non è stata eseguita una partita reale Phase in questo ambiente.
- `format_config` e `match_config` restano facoltativi; il motore Phase applica i propri default e controlli di validità.
- Phase segue le Comprehensive Rules moderne; non è il motore autorevole per Magic Alpha.
