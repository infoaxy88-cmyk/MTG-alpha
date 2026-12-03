# v0.17 — Stregonerie e permanenti sulla pila

## Modifiche

- Le stregonerie con resolver esplicito non si risolvono più immediatamente: dopo il pagamento del costo vengono inserite nella pila come `sorcery_spell`.
- Creature, artefatti e incantesimi non-Aura supportati vengono inseriti nella pila come `permanent_spell`.
- Un permanente resta in mano mentre è sulla pila ed entra nel campo di battaglia soltanto quando il relativo elemento si risolve.
- Le stregonerie vengono spostate nel cimitero dopo la risoluzione.
- `Counterspell` può ora bersagliare gli elementi avversari `instant_spell`, `sorcery_spell` e `permanent_spell`.
- La pila continua a usare resolver sincroni espliciti e risoluzione LIFO.

## Flusso attuale

Il lancio di una stregoneria o di un permanente in fase principale apre una finestra tecnica `spell_resolution`, inserisce la magia nella pila e assegna la priorità all'avversario. Due passaggi consecutivi risolvono la magia. La finestra resta aperta dopo la risoluzione, così possono essere lanciate altre magie istantanee prima che la finestra si chiuda.

## Limiti noti

- Questa è una modellazione tecnica incrementale, non una certificazione della sequenza di priorità storica Alpha.
- Non sono ancora supportate abilità innescate, copie, costi alternativi, costi addizionali, bersagli per stregonerie o permanenti, né tutti i tipi di permanente.
- Aura e incantesimi Aura restano esclusi dal lancio supportato.
- Le azioni per lanciare stregonerie e permanenti sono offerte soltanto nella fase principale e quando non esiste già una pila/finestra aperta.
- Counterspell continua ad avere il proprio resolver esplicito e neutralizza solo oggetti spell conosciuti dal motore.

## Test aggiunti

- Stregoneria inserita e risolta dalla pila.
- Creatura che entra nel campo solo alla risoluzione.
- Counterspell che neutralizza una magia creatura.
