#!/usr/bin/env bash
set -euo pipefail

# Reproducible Phase WASM + card-data build for Magic Alpha.
# The upstream checkout is pinned; no floating branch is built.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PHASE_REPO="https://github.com/phase-rs/phase.git"
PHASE_COMMIT="118107f087324479a6cff95a4f5cd1c68d99d32e"
PHASE_DIR="${PHASE_SOURCE_DIR:-$ROOT_DIR/.cache/phase-source}"
OUTPUT_DIR="$ROOT_DIR/public/phase"

for tool in git cargo rustc rustup wasm-bindgen jq curl shasum node; do
  command -v "$tool" >/dev/null 2>&1 || {
    echo "ERRORE: comando richiesto non trovato: $tool" >&2
    exit 1
  }
done

if [ ! -d "$PHASE_DIR/.git" ]; then
  mkdir -p "$(dirname "$PHASE_DIR")"
  git clone --filter=blob:none --no-checkout "$PHASE_REPO" "$PHASE_DIR"
fi

git -C "$PHASE_DIR" fetch --quiet origin "$PHASE_COMMIT"
git -C "$PHASE_DIR" checkout --quiet --detach "$PHASE_COMMIT"
ACTUAL_COMMIT="$(git -C "$PHASE_DIR" rev-parse HEAD)"
if [ "$ACTUAL_COMMIT" != "$PHASE_COMMIT" ]; then
  echo "ERRORE: revisione Phase inattesa: $ACTUAL_COMMIT" >&2
  exit 1
fi

EXPECTED_WASM_BINDGEN="$(awk '/^name = "wasm-bindgen"$/{found=1; next} found && /^version = /{gsub(/"/, "", $3); print $3; exit}' "$PHASE_DIR/Cargo.lock")"
ACTUAL_WASM_BINDGEN="$(wasm-bindgen --version | awk '{print $2}')"
if [ -z "$EXPECTED_WASM_BINDGEN" ] || [ "$ACTUAL_WASM_BINDGEN" != "$EXPECTED_WASM_BINDGEN" ]; then
  echo "ERRORE: wasm-bindgen CLI $ACTUAL_WASM_BINDGEN; la revisione Phase richiede $EXPECTED_WASM_BINDGEN." >&2
  echo "Installare la versione corretta con: cargo install wasm-bindgen-cli --version $EXPECTED_WASM_BINDGEN --locked" >&2
  exit 1
fi

# rust-toolchain.toml della revisione pinna nightly-2026-04-19 e il target WASM.
# La build upstream include anche il controllo sulla shadow stack del modulo engine.
cd "$PHASE_DIR"
rustc --version
cargo --version
rustup target add wasm32-unknown-unknown --toolchain nightly-2026-04-19

# Genera il database secondo lo schema della stessa revisione Phase.
./scripts/gen-card-data.sh
# Usa lo script canonico upstream: release WASM, wasm-bindgen e guard della memoria.
./scripts/build-wasm.sh release

ENGINE_JS="$PHASE_DIR/client/src/wasm/engine_wasm.js"
ENGINE_WASM="$PHASE_DIR/client/src/wasm/engine_wasm_bg.wasm"
CARD_DATA="$PHASE_DIR/client/public/card-data.json"
CARD_PROVENANCE="$PHASE_DIR/client/public/card-data.provenance.json"
for file in "$ENGINE_JS" "$ENGINE_WASM" "$CARD_DATA" "$CARD_PROVENANCE"; do
  [ -s "$file" ] || { echo "ERRORE: output Phase mancante o vuoto: $file" >&2; exit 1; }
done

mkdir -p "$OUTPUT_DIR"
cp "$ENGINE_JS" "$OUTPUT_DIR/engine_wasm.js"
cp "$ENGINE_WASM" "$OUTPUT_DIR/engine_wasm_bg.wasm"
cp "$CARD_DATA" "$OUTPUT_DIR/card-data.json"
cp "$CARD_PROVENANCE" "$OUTPUT_DIR/card-data.provenance.json"

node --input-type=module - "$OUTPUT_DIR" "$PHASE_COMMIT" <<'NODE'
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const [dir, commit] = process.argv.slice(2);
const files = ['engine_wasm.js', 'engine_wasm_bg.wasm', 'card-data.json', 'card-data.provenance.json'];
const hashes = {};
for (const name of files) {
  const path = join(dir, name);
  hashes[name] = {
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    bytes: statSync(path).size
  };
}
const manifest = {
  schemaVersion: 1,
  source: 'https://github.com/phase-rs/phase',
  commit,
  wasmBindgenTarget: 'web',
  files: hashes
};
writeFileSync(join(dir, 'phase-build-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
NODE

"$ROOT_DIR/scripts/verify-phase-runtime.mjs" "$OUTPUT_DIR"
echo "Phase runtime installato in $OUTPUT_DIR"
echo "Commit: $PHASE_COMMIT"
