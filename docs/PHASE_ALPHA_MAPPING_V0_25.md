# Alpha ↔ Phase mapping — v0.25

## Scope

`AlphaPhaseCardMapper` converts stable local LEA catalogue IDs into printed card names. This is the safe boundary available from the current local catalogue. It does **not** create Phase's `card-data.json`, fabricate oracle/rules definitions, or claim that all 295 Alpha cards are supported by Phase.

The local catalogue explicitly describes its rules data as not yet verified and distinguishes historical printed text (`originalText`) from current normalized text (`normalizedText`). Neither text field is copied into Phase's rules database.

## Mapping contract

- Input identity: local IDs such as `LEA-004`.
- Output identity: printed name such as `Benalish Hero`.
- Deck ingress: name-only `DeckList` passed to Phase `initialize_game`.
- Main deck and sideboard are expanded to arrays of card-name strings.
- `player`, `opponent`, and optional `ai_decks` are supported by the mapper.
- Quantities must be integers from 1 to 250; unknown local IDs are rejected.

The returned shape is a JavaScript-side adapter payload. It must still be checked against the exact generated Phase WASM bindings and Phase's own card database at runtime. The Alpha catalogue by itself is not a valid input to `load_card_database`.

## Phase WASM API pin

Repository: https://github.com/phase-rs/phase  
Revision: `118107f087324479a6cff95a4f5cd1c68d99d32e`

Verified exports used by this integration:

- `load_card_database(json_str)`
- `initialize_game(deck_data, seed, format_config_js, match_config_js, player_count, first_player)`
- `get_legal_actions_for_viewer_js(player_id)`
- `submit_action(actor, action)`
- `get_game_state()`
- `clear_game_state()`

`get_legal_actions_for_viewer_js` returns a result envelope with an `actions` array (not a bare array). `initialize_game` and `submit_action` return JS values and may encode a refusal/error; the bridge now checks the initialization error envelope and thrown/action error results before advancing its local revision.

`clear_game_state()` is called on bridge reset so the WASM singleton does not retain a game after the JavaScript session is discarded.

## Explicit non-goals

- No Alpha rules compatibility is claimed. Phase targets modern Comprehensive Rules.
- No automatic fallback from a missing Phase card name to a different card.
- No conversion of Alpha `effects[]`, `abilities[]`, or text into executable Phase ability definitions.
- No WASM binary is bundled in this release; the user must supply a build of the pinned Phase source and its matching Phase card database.
- No complete end-to-end Phase game test is possible without that external WASM/card-data pair.
