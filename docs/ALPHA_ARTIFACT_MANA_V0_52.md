# v0.52 — Basalt Monolith e Mana Vault

Questa versione amplia il registro esplicito delle abilità degli artefatti usando il campo `originalText` presente nel database Alpha.

## Basalt Monolith (LEA-231)
- `{T}`: aggiunge tre mana incolori.
- Non si STAPpa durante la normale fase di untap.
- `{3}`: si STAPpa.

## Mana Vault (LEA-259)
- `{T}`: aggiunge tre mana incolori.
- Non si STAPpa durante la normale fase di untap.
- `{4}`: si STAPpa.
- Se è ancora TAP durante il proprio upkeep, infligge 1 danno al controllore.

## Note di implementazione
- Le abilità di produzione mana sono abilità mana e si risolvono immediatamente.
- Le abilità `{3}` / `{4}` per STAPpare sono offerte tra le azioni legali quando l'artefatto è TAP e il controllore può pagare. In questa versione si risolvono immediatamente, senza passaggio in pila: semplificazione dichiarata del motore.
- Il danno di Mana Vault segue il testo Alpha `originalText` importato nel database, che lo colloca durante l'upkeep. Non è stato sostituito con il testo Oracle moderno presente in `normalizedText`.
- La regola di mancato STAP è applicata al singolo artefatto; Stasis continua invece a impedire lo STAP di tutti i permanenti durante la fase di untap.
- La gestione dell'ordine di risposta a trigger di upkeep e l'interazione di Mana Vault con effetti che modificano o impediscono il danno restano semplificate.

## Test aggiunti
`tests/AlphaArtifactManaV052.test.js` copre produzione mana, pagamento dei costi di STAP, mancato STAP automatico e danno di upkeep condizionato allo stato TAP.
