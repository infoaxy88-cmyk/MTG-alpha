# UI abilità carte — v0.40

## Obiettivo
Rendere immediatamente riconoscibili le abilità delle carte senza cambiare le regole o la risoluzione del combattimento.

## Modifiche
- Le abilità presenti nel campo `abilities` di `cards-alpha.json` vengono mostrate come etichette sulle carte in mano e sui permanenti sul campo.
- Le etichette sono localizzate in italiano dove è disponibile una traduzione.
- Il passaggio del puntatore sull'etichetta mostra una breve spiegazione.
- Le abilità non riconosciute mantengono il nome originale, senza essere nascoste.

## Ambito
Solo interfaccia. Nessuna modifica a GameController, Combat, CombatStats o alle regole di assegnazione dei danni.
