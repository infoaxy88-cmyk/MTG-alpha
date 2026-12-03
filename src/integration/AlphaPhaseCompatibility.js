import { AlphaPhaseMappingError } from "./AlphaPhaseCardMapper.js";

function recordsFromPhaseData(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    if (Array.isArray(data.cards)) return data.cards;
    if (Array.isArray(data.data)) return data.data;
    // Some generated catalogues are keyed by card name or UUID.
    const values = Object.values(data);
    if (values.length && values.every(value => value && typeof value === "object")) return values;
  }
  throw new AlphaPhaseMappingError("Formato card-data Phase non riconosciuto: atteso un array o un oggetto contenente record carta.", "UNSUPPORTED_PHASE_CARD_DATA");
}

function cardName(record) {
  if (typeof record?.name === "string") return record.name.trim();
  if (typeof record?.name === "object" && typeof record.name.en === "string") return record.name.en.trim();
  return "";
}

/**
 * Compares the local Alpha catalogue with a separately loaded Phase card-data
 * JSON document. This is a name-presence audit only: it does not assert rules,
 * printing, legality, or functional support in the Phase engine.
 */
export class AlphaPhaseCompatibility {
  constructor(alphaMapper) {
    if (!alphaMapper || typeof alphaMapper.resolveCardId !== "function" || !Number.isInteger(alphaMapper.catalogueSize)) {
      throw new AlphaPhaseMappingError("È richiesto un AlphaPhaseCardMapper valido.", "INVALID_ALPHA_MAPPER");
    }
    this.alphaMapper = alphaMapper;
  }

  audit(phaseCardData) {
    const records = recordsFromPhaseData(phaseCardData);
    const names = new Set(records.map(cardName).filter(Boolean).map(name => name.toLocaleLowerCase("en")));
    const present = [];
    const missing = [];
    for (const [alphaId] of this.#alphaEntries()) {
      const mapped = this.alphaMapper.resolveCardId(alphaId);
      (names.has(mapped.phaseCardName.toLocaleLowerCase("en")) ? present : missing).push({ alphaId, name: mapped.phaseCardName });
    }
    return {
      alphaCatalogueCards: this.alphaMapper.catalogueSize,
      phaseCardRecords: records.length,
      distinctPhaseNames: names.size,
      nameMatches: present.length,
      missingNames: missing.length,
      matches: present,
      missing,
      scope: "name-presence-only; no printing or rules compatibility implied"
    };
  }

  buildCommonCardDeck(phaseCardData, alphaDeckEntries, { minimumMatches = 1 } = {}) {
    const report = this.audit(phaseCardData);
    const available = new Set(report.matches.map(item => item.alphaId));
    const entries = Array.isArray(alphaDeckEntries) ? alphaDeckEntries : [];
    const included = [];
    const excluded = [];
    for (const entry of entries) {
      const cardId = typeof entry === "string" ? entry : entry?.cardId;
      const count = typeof entry === "string" ? 1 : entry?.count ?? 1;
      if (!Number.isInteger(count) || count < 1 || count > 250) {
        throw new AlphaPhaseMappingError(`Quantità non valida per ${String(cardId)}.`, "INVALID_CARD_COUNT");
      }
      const resolved = this.alphaMapper.resolveCardId(cardId);
      if (!resolved) throw new AlphaPhaseMappingError(`Carta Alpha sconosciuta: ${String(cardId)}.`, "UNKNOWN_ALPHA_CARD");
      if (available.has(cardId)) included.push({ cardId, name: resolved.phaseCardName, count });
      else excluded.push({ cardId, name: resolved.phaseCardName, count, reason: "NAME_NOT_FOUND_IN_PHASE_DATABASE" });
    }
    const total = included.reduce((sum, item) => sum + item.count, 0);
    if (total < minimumMatches) {
      throw new AlphaPhaseMappingError(`Mazzo di prova insufficiente: ${total} copie corrispondenti; minimo richiesto ${minimumMatches}.`, "INSUFFICIENT_COMMON_CARDS");
    }
    return {
      main_deck: included.flatMap(item => Array(item.count).fill(item.name)),
      included,
      excluded,
      includedCopies: total,
      excludedCopies: excluded.reduce((sum, item) => sum + item.count, 0),
      compatibilityScope: "name-presence-only"
    };
  }

  *#alphaEntries() {
    // The mapper intentionally exposes lookup rather than its internal Map.
    // Catalogue IDs follow the local LEA-001..LEA-NNN sequence.
    for (let index = 1; index <= this.alphaMapper.catalogueSize; index += 1) {
      const id = `LEA-${String(index).padStart(3, "0")}`;
      if (this.alphaMapper.resolveCardId(id)) yield [id];
    }
  }
}
