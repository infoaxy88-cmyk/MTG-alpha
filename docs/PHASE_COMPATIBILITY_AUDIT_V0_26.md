# Phase compatibility audit — v0.26

## Purpose

This version adds a local audit utility for a Phase `card-data.json` document supplied by the host application. It compares the Alpha catalogue to Phase records by exact card name (case-insensitive) and builds a minimal name-based deck containing only names found in that document.

## API

- `new AlphaPhaseCompatibility(alphaMapper)`
- `audit(phaseCardData)` returns counts plus matched/missing Alpha IDs and names.
- `buildCommonCardDeck(phaseCardData, alphaDeckEntries, { minimumMatches })` returns a `main_deck` name list and explicit included/excluded entries.

Accepted outer data shapes are an array of records, `{ cards: [...] }`, `{ data: [...] }`, or an object whose values are records. A record must expose `name` as a string or `{ en: string }`.

## Safety boundaries

- Exact-name presence is not printing identity: same-name reprints can differ by set, collector number, or rules text.
- A matching card may still be unsupported by Phase's executable rules implementation.
- This audit does not translate Alpha rules text, effects, or abilities.
- The Alpha engine remains authoritative for Alpha-era timing and rules.
- The caller must provide Phase's own card data; no external data is downloaded and no WASM build is included.
- No complete game is claimed or tested in this version.
