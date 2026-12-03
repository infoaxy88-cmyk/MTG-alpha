/**
 * Maps the local LEA catalogue to Phase's name-based deck ingress.
 *
 * This intentionally does NOT synthesize Phase card-data.json. The LEA file is
 * a historical catalogue with partially unverified rules text, while Phase's
 * database is a separate MTGJSON-derived rules corpus. Phase must be loaded
 * with its own compatible card-data.json before these names are submitted.
 */
export class AlphaPhaseMappingError extends Error {
  constructor(message, code = "ALPHA_PHASE_MAPPING_ERROR") {
    super(message);
    this.name = "AlphaPhaseMappingError";
    this.code = code;
  }
}

function assertCard(card) {
  if (!card || typeof card !== "object" || typeof card.id !== "string" ||
      typeof card.name !== "string" || !card.id.trim() || !card.name.trim()) {
    throw new AlphaPhaseMappingError("Record Alpha non valido: richiesti id e name.", "INVALID_ALPHA_CARD");
  }
}

function normalizeEntries(entries, label, cardsById) {
  if (!Array.isArray(entries)) {
    throw new AlphaPhaseMappingError(`${label} deve essere un array di carte Alpha.`, "INVALID_DECK_ENTRIES");
  }
  const names = [];
  for (const entry of entries) {
    const cardId = typeof entry === "string" ? entry : entry?.cardId;
    const count = typeof entry === "string" ? 1 : entry?.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 250) {
      throw new AlphaPhaseMappingError(`Quantità non valida per ${String(cardId)}.`, "INVALID_CARD_COUNT");
    }
    const card = cardsById.get(cardId);
    if (!card) throw new AlphaPhaseMappingError(`Carta Alpha sconosciuta: ${String(cardId)}.`, "UNKNOWN_ALPHA_CARD");
    for (let i = 0; i < count; i += 1) names.push(card.name);
  }
  return names;
}

export class AlphaPhaseCardMapper {
  constructor(alphaDatabase) {
    if (!alphaDatabase || !Array.isArray(alphaDatabase.cards)) {
      throw new AlphaPhaseMappingError("Database Alpha non valido: atteso cards[].", "INVALID_ALPHA_DATABASE");
    }
    this.cardsById = new Map();
    this.cardsByName = new Map();
    for (const card of alphaDatabase.cards) {
      assertCard(card);
      if (this.cardsById.has(card.id)) {
        throw new AlphaPhaseMappingError(`ID Alpha duplicato: ${card.id}.`, "DUPLICATE_ALPHA_ID");
      }
      this.cardsById.set(card.id, card);
      const matches = this.cardsByName.get(card.name.toLocaleLowerCase("en")) ?? [];
      matches.push(card);
      this.cardsByName.set(card.name.toLocaleLowerCase("en"), matches);
    }
    this.catalogueSize = this.cardsById.size;
  }

  resolveCardId(cardId) {
    const card = this.cardsById.get(cardId);
    return card ? { alphaId: card.id, phaseCardName: card.name, setCode: card.set ?? "LEA" } : null;
  }

  resolveName(name) {
    return [...(this.cardsByName.get(String(name).trim().toLocaleLowerCase("en")) ?? [])]
      .map(card => ({ alphaId: card.id, phaseCardName: card.name, setCode: card.set ?? "LEA" }));
  }

  /**
   * Build Phase's DeckList wire shape verified in the pinned deck_loading.rs.
   * PlayerDeckList sections contain card-name arrays; commander and companion
   * are arrays (not scalar strings). The payload still requires Phase card data.
   */
  buildNameDeckList({ player, opponent, aiDecks = [] } = {}) {
    if (!player || !opponent) {
      throw new AlphaPhaseMappingError("Sono richiesti i mazzi player e opponent.", "MISSING_DECKS");
    }
    if (!Array.isArray(aiDecks)) {
      throw new AlphaPhaseMappingError("aiDecks deve essere un array.", "INVALID_AI_DECKS");
    }
    const mapDeck = (deck, label) => ({
      main_deck: normalizeEntries(deck.mainDeck ?? deck.main_deck ?? [], `${label}.mainDeck`, this.cardsById),
      sideboard: normalizeEntries(deck.sideboard ?? [], `${label}.sideboard`, this.cardsById),
      commander: deck.commander ? normalizeEntries([deck.commander], `${label}.commander`, this.cardsById) : [],
      companion: deck.companion ? normalizeEntries([deck.companion], `${label}.companion`, this.cardsById) : [],
      attraction_deck: normalizeEntries(deck.attractionDeck ?? deck.attraction_deck ?? [], `${label}.attractionDeck`, this.cardsById),
      planar_deck: normalizeEntries(deck.planarDeck ?? deck.planar_deck ?? [], `${label}.planarDeck`, this.cardsById),
      scheme_deck: normalizeEntries(deck.schemeDeck ?? deck.scheme_deck ?? [], `${label}.schemeDeck`, this.cardsById),
      contraption_deck: normalizeEntries(deck.contraptionDeck ?? deck.contraption_deck ?? [], `${label}.contraptionDeck`, this.cardsById),
      sticker_sheets: [...(deck.stickerSheets ?? deck.sticker_sheets ?? [])],
      signature_spell: deck.signatureSpell || deck.signature_spell
        ? normalizeEntries([deck.signatureSpell ?? deck.signature_spell], `${label}.signatureSpell`, this.cardsById)
        : [],
      bracket_tier: deck.bracketTier ?? deck.bracket_tier ?? null,
      printings: []
    });
    const mappedAiDecks = aiDecks.map((deck, index) => mapDeck(deck, `aiDecks[${index}]`));
    return {
      player: mapDeck(player, "player"),
      opponent: mapDeck(opponent, "opponent"),
      ai_decks: mappedAiDecks,
      ai_difficulties: [],
      draft_set_codes: []
    };
  }

  #singleName(entry, label) {
    const names = normalizeEntries([entry], label, this.cardsById);
    return names[0];
  }

  getMappingReport() {
    return {
      alphaCatalogueCards: this.catalogueSize,
      mappingStrategy: "alpha-id-to-printed-name",
      phaseCardDatabaseGenerated: false,
      rulesTextTransferred: false,
      note: "Il database LEA locale non sostituisce card-data.json di Phase. I nomi sono risolti da Phase solo se presenti nel suo database caricato."
    };
  }
}
