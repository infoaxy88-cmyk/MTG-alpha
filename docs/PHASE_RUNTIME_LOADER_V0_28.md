# Phase runtime loader — v0.28

## Scope

`PhaseRuntimeLoader` loads the generated `wasm-bindgen` JavaScript module from a same-origin path and invokes its default initializer with the corresponding `.wasm` URL. Once initialized, it constructs the existing `PhaseWasmBridge`.

## Local setup

1. Build the pinned Phase `engine-wasm` package using the Phase repository's documented toolchain and build procedure.
2. Copy the generated JavaScript glue and `.wasm` binary into this project's `public/phase/` directory.
3. Keep the generated filenames aligned with the two paths in the Compatibility Lab (defaults: `/phase/engine_wasm.js` and `/phase/engine_wasm_bg.wasm`).
4. Run this project with Vite and choose **Carica runtime Phase**.

The runtime loader deliberately rejects absolute external URLs. This avoids silently executing a remote JavaScript module in the game page. A deployed site under a non-root GitHub Pages path may need the two paths adjusted to include the repository base path.

## What successful loading means

A successful load means only that the generated module imported, its wasm-bindgen initializer completed, and the exports required by `PhaseWasmBridge` were present. It does **not** mean a game was initialized or that Alpha cards/rules are compatible. A real game still requires Phase-format card data and a valid Phase-native deck/configuration payload. The current UI does not fabricate either payload.

## Current limitations

- No Phase source checkout, generated JS glue, or WASM binary is vendored in this ZIP.
- No automatic network download is performed.
- No Alpha command-to-Phase `GameAction` translation is implemented.
- Alpha remains the authoritative engine for the historical ruleset.
