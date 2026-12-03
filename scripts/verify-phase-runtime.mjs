#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? 'public/phase');
const manifestPath = join(dir, 'phase-build-manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const expectedCommit = '118107f087324479a6cff95a4f5cd1c68d99d32e';
if (manifest.schemaVersion !== 1 || manifest.commit !== expectedCommit) {
  throw new Error(`Manifest Phase non valido o commit inatteso: ${manifest.commit ?? 'assente'}`);
}
for (const name of ['engine_wasm.js', 'engine_wasm_bg.wasm', 'card-data.json', 'card-data.provenance.json']) {
  const path = join(dir, name);
  const bytes = readFileSync(path);
  const entry = manifest.files?.[name];
  if (!entry || entry.bytes !== statSync(path).size) throw new Error(`Dimensione non coerente per ${name}`);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== entry.sha256) throw new Error(`SHA-256 non coerente per ${name}`);
  if (bytes.length === 0) throw new Error(`File vuoto: ${name}`);
  if (name.endsWith('.wasm') && !(bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d)) {
    throw new Error('Il file engine_wasm_bg.wasm non ha la magic header WASM');
  }
  if (name.endsWith('.json')) JSON.parse(bytes.toString('utf8'));
  process.stdout.write(`OK ${name} (${bytes.length} byte)\n`);
}
process.stdout.write(`OK Phase commit ${manifest.commit}\n`);
