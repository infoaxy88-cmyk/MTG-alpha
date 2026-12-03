# Abilità di combattimento — v0.8

Questa versione riconosce esclusivamente le etichette già presenti nel campo strutturato `abilities` del catalogo. Non interpreta `originalText` né `normalizedText`.

## Abilità incluse

- **Flying**: una creatura senza Flying non può bloccare una creatura con Flying.
- **First strike**: il danno viene risolto in un passaggio preliminare; le creature con First strike non infliggono nuovamente danno nel passaggio normale. Le creature senza First strike sopravvissute possono infliggere il loro danno nel passaggio normale.
- **Trample**: con un solo bloccante, il danno letale necessario a quel bloccante viene assegnato prima e l'eccesso raggiunge il giocatore difensore.
- **Vigilance**: la creatura non viene tappata quando viene dichiarata attaccante.

## Limiti espliciti aggiornati fino a v0.41

- Più creature possono bloccare lo stesso attaccante; ogni bloccante può essere assegnato a un solo attaccante.
- Non sono implementati Banding e Rampage. Double strike non è incluso nel perimetro di questa iterazione Alpha.
- L’ordine dei bloccanti è quello di dichiarazione e non è ancora modificabile con un controllo dedicato nell’interfaccia.
- Trample gestisce più bloccanti, assegnando prima il danno letale secondo l’ordine registrato e poi l’eccesso al giocatore; non esiste ancora un pannello per assegnare manualmente il danno.
- Le abilità vengono lette dal campo `abilities` del catalogo importato: il campo è stato importato in blocco e non è una verifica storica indipendente carta per carta.

Gli scenari di regressione v0.41 sono descritti in `COMBAT_VALIDATION_V0_41.md`.

Queste sono regole operative del prototipo, non una certificazione completa della conformità al regolamento storico Alpha.

## v0.9 — Defender e protezione (supporto iniziale)

- **Defender**: le creature con l'etichetta strutturata `Defender` non sono offerte tra le azioni legali di dichiarazione degli attaccanti.
- **Protection**: il campo importato `abilities` contiene soltanto l'etichetta generica. Per non dedurre il colore protetto da Oracle o da parsing automatico, il prototipo include una piccola tabella esplicita per White Knight (protezione dal nero) e Black Knight (protezione dal bianco), trascritta dal testo stampato Alpha. La protezione impedisce il blocco da parte di creature del colore protetto e previene il loro danno da combattimento.
- La tabella è intenzionalmente incompleta: altre carte con Protection non vengono considerate supportate finché la qualità protetta non è verificata e registrata.
