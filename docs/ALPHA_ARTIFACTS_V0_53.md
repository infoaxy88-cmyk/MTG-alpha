# Artefatti Alpha — v0.53

## Black Vise (LEA-233)

Il testo Alpha importato recita: “If opponent has more than four cards in hand during upkeep, black vise does 1 damage to opponent for each card in excess of four.” Il motore applica l'effetto durante l'upkeep del giocatore che è avversario del controllore di Black Vise. Il danno è `max(0, carte in mano - 4)`. In una partita a due giocatori non serve registrare una scelta esplicita dell'avversario.

## Howling Mine (LEA-247)

Il testo Alpha importato indica una carta aggiuntiva per ogni giocatore durante la propria draw phase. La regola normalizzata nel database specifica la condizione che l'artefatto sia STAPpato: questa condizione è stata adottata per il comportamento del motore. Ogni copia STAPpata genera una pescata aggiuntiva. Se la libreria è vuota durante una pescata, si applica la normale sconfitta per impossibilità di pescare.

## Meekstone (LEA-260)

Il testo Alpha importato impedisce lo STAP normale alle creature con forza maggiore di 2. Il motore verifica la forza effettiva tramite `getEffectiveStats`, quindi include i modificatori numerici già supportati. L'effetto è globale e si applica alle creature controllate dal giocatore attivo durante la sua fase di untap.

## Limiti

- Gli effetti automatici sono risolti direttamente dal `TurnManager`, non inseriti nella pila.
- Black Vise presuppone il modello a due giocatori e un solo avversario.
- Le regole di Howling Mine si applicano alle copie STAPpate; le interazioni complesse di sostituzione/duplicazione della pescata non sono modellate.
- Meekstone usa i valori di forza e i modificatori numerici già gestiti dal prototipo; effetti statici complessi che cambiano la forza non sono coperti.
