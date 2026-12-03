# Phase API pin — v0.24

Repository: https://github.com/phase-rs/phase
Pinned source revision: `118107f087324479a6cff95a4f5cd1c68d99d32e`
Verified declaration file: `client/src/wasm/engine_wasm.d.ts`

The adapter in this project calls only these public JavaScript exports from the generated WASM package:

| Export | Signature in pinned declaration | Use here |
|---|---|---|
| `load_card_database` | `(json_str: string) => number` | Load Phase-format card data |
| `initialize_game` | `(deck_data, seed, format_config_js, match_config_js, player_count?, first_player?) => any` | Start local game |
| `get_legal_actions_for_viewer_js` | `(player_id: number) => any` | Read legal actions for a viewer seat |
| `submit_action` | `(actor: number, action: any) => any` | Submit a Phase-native action |
| `get_game_state` | `() => any` | Read state envelope after submission |

This is an API pin, not a vendored Phase source checkout. The repository itself is not copied into this project, and the WASM binary/generated JS package is not included. The bridge expects the generated module to have completed its `init()` call before construction.

## Important constraints

- Phase owns one live game state per WASM module instance in this integration; use one bridge/module instance per game.
- `sessionId` and `revision` are local adapter guards, not native Phase session/revision fields.
- The action passed to `submit_action` must be a Phase `GameAction`; Alpha command mapping is not included.
- The player ID passed to Phase is numeric. Mapping the project's string player IDs is an application responsibility.
- Phase's card database JSON schema is not the same thing as `src/data/cards-alpha.json`; no implicit conversion is attempted.
- The Phase engine follows modern Comprehensive Rules. This bridge does not establish compatibility with Alpha-era rules.
