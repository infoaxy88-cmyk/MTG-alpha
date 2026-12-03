# Artefatti con abilità attivate — v0.54

Questa versione aggiunge due abilità attivate al registry esplicito. Il testo delle carte rimane dato statico: nessuna abilità viene dedotta automaticamente dal testo libero.

## Nevinyrral's Disk (LEA-266)

- Entra TAPpato quando viene risolto come permanente.
- Dopo essere stato STAPpato normalmente, può pagare `{1}` e TAPparsi per attivare l'abilità.
- L'abilità usa la pila.
- Alla risoluzione distrugge tutti gli artefatti, le creature e gli incantesimi sul campo di battaglia, incluso il Disk stesso.
- Non distrugge le terre.
- Le creature passano dal sottosistema `regenerateOrDestroyCreature`: una creatura con uno scudo di rigenerazione viene TAPpata e rimane sul campo.

**Nota sul testo Alpha:** il campo `originalText` importato riporta `{1}: Destroys all creatures, enchantments, and artifacts in play...`; il campo `normalizedText` riporta `{1}, {T}: Destroy all artifacts, creatures, and enchantments.`. Il motore usa il costo con TAP del testo normalizzato, mantenendo la nota di differenza nel database.

## Disrupting Scepter (LEA-242)

- Paga `{3}` e TAP per attivare.
- Può essere attivato soltanto durante il turno del controllore.
- L'abilità usa la pila e bersaglia l'avversario.
- Alla risoluzione, l'avversario scarta una carta.
- Poiché il gioco è single-player e l'avversario è gestito dall'IA, la scelta è simulata con una politica deterministica: scarta la carta con il valore di mana più alto. L'evento registra la politica usata.
- Se l'avversario non ha carte in mano, l'abilità si risolve senza scarto.

**Nota sul testo Alpha:** `originalText` indica `{3}` e che l'avversario sceglie la carta; `normalizedText` esplicita `{3}, {T}`. Il motore usa costo TAP secondo il testo normalizzato. La scelta dell'avversario è una semplificazione necessaria per l'IA attuale.

## Pila e priorità

Le abilità attivate non-mana registrate sono ora offerte anche nelle finestre di priorità, oltre che nelle fasi ordinarie. Le abilità mana restano immediate e non usano la pila.

## Limiti

- La scelta di scarto dell'avversario è euristica, non una scelta strategica completa dell'IA.
- La distruzione globale usa il sottosistema di rigenerazione attuale; non modella ancora tutti gli effetti di sostituzione o le interazioni statiche complesse.
- L'implementazione resta limitata a una partita a due giocatori.
