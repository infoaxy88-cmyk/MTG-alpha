# Phase Compatibility Lab — v0.27

## Obiettivo

Esporre nella pagina Vite il modulo di audit introdotto in v0.26, senza introdurre dipendenze dal runtime Phase o richiedere un backend.

## Flusso utente

1. L'utente seleziona un file JSON Phase dal proprio dispositivo.
2. Il browser legge il file localmente con `File.text()` e lo valida con `AlphaPhaseCompatibility.audit`.
3. L'utente esegue l'audit e visualizza conteggi, carte trovate e carte mancanti.
4. L'utente inserisce ID Alpha (formato `LEA-NNN`, opzionalmente preceduto da quantità) e genera un mazzo comune.
5. Il payload prodotto da `buildCommonCardDeck` può essere esportato come JSON.

## Formato input mazzo

Esempi validi:

```text
4 LEA-002
2 LEA-004
1 LEA-010
```

Sono accettati separatori newline, virgola e punto e virgola. Quantità predefinita: 1.

## Limiti

- Il file Phase è fornito manualmente dall'utente; non viene scaricato da rete.
- Il browser non invia il file a un server.
- La corrispondenza è basata sul nome normalizzato, non sull'identità della stampa.
- Il payload esportato è un artefatto di test del mapper, non prova che Phase possa avviare una partita con esso.
- Questa UI non avvia né compila il runtime WASM.
- Il motore Alpha resta separato e autorevole per le regole storiche.
