# Phase tabletop view — v0.35

## Obiettivo

Questa versione raggiunge il traguardo di una prima vista visuale di una sessione Phase dentro la Compatibility Lab. Non è ancora una UI completa di gioco né una certificazione di compatibilità Alpha.

## Funzionamento

- `projectPhaseBoard()` accetta la proiezione nativa Phase.
- Se è presente il wrapper `{ state, derived }`, usa `state` e consulta `derived.players` solo se `state.players` non è disponibile.
- I pannelli giocatore mostrano i campi scalari presenti nel record.
- Le proprietà-array con nomi che indicano zone o gruppi (hand, battlefield, graveyard, library, exile, stack e nomi analoghi) vengono mostrate come elementi.
- Gli elementi con `name`, `display_name`, `card_name`, `title` o `label` usano quel valore come etichetta; altrimenti conservano un'etichetta neutra.
- I dati originali restano consultabili nel JSON tecnico.

## Limiti espliciti

La struttura Phase può cambiare tra revisioni e il renderer è intenzionalmente adattivo. Non calcola forza/costituzione, costo, legalità, controller, stato di tapping, ordine di priorità o informazioni nascoste. Non assume che ogni array sia una zona né che ogni elemento sia una carta. La vista usa esclusivamente le proprietà effettivamente restituite.

Per una vera interfaccia carta-per-carta occorre validare la proiezione effettiva del binario WASM della revisione fissata e poi aggiungere un mapper tipizzato sui campi verificati.

## Test

`tests/PhaseBoardRendererV035.test.js` copre wrapper e stato diretto, zone nominate, campi giocatore, immutabilità dell'input e fallback per forme non riconosciute.
