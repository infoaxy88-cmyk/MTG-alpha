# Alpha artifacts v0.55 — Winter Orb e Forcefield

## Winter Orb (LEA-275)

Il database conserva il testo stampato Alpha: “Players can untap only one land each during untap phase. Creatures and artifacts are untapped as normal.” La versione normalizzata della carta specifica che la restrizione si applica finché Winter Orb è STAPpato. Il motore segue questa condizione normalizzata: se almeno un Winter Orb sul campo è STAPpato, ogni giocatore STAPpa al massimo una terra durante la propria fase di STAP; creature e altri permanenti seguono le normali regole. Se Winter Orb è TAPpato, non applica la restrizione. L'ordine delle terre è deterministico in base all'ordine delle istanze nel campo di battaglia.

## Forcefield (LEA-243)

Il testo Alpha nel database è “{1}: Lose only 1 life to an unblocked creature.” L'implementazione interpreta il testo come un'attivazione da {1} nella finestra dopo la dichiarazione dei bloccanti. Il controllore sceglie una creatura attaccante non bloccata; il prossimo danno da combattimento che quella creatura infliggerebbe al controllore di Forcefield in quel turno viene ridotto a 1. Il prevenuto è pari al danno eccedente 1. L'effetto è consumato una sola volta.

## Limiti espliciti

- La riduzione Forcefield si applica al danno da combattimento verso il giocatore, non al danno assegnato a creature.
- L'attivazione viene gestita come effetto immediato nella finestra di priorità, non come oggetto in pila.
- Se la creatura scelta non infligge danno al giocatore (per esempio viene rimossa dal combattimento), lo scudo non trova applicazione; resta disponibile fino alla fine del turno ma è vincolato a quella fonte.
- La selezione della terra di Winter Orb è deterministica e non offre scelta manuale.
