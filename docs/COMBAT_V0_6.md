# Combattimento base — v0.6

## Funzioni
- Fasi esplicite `declare_attackers`, `declare_blockers`, `combat_damage` nella sequenza predefinita.
- Il giocatore attivo dichiara creature attaccanti; queste vengono tappate.
- Il difensore può assegnare al massimo un bloccante a ciascun attaccante e ogni creatura può bloccare al massimo un attaccante.
- Il danno di creature bloccate viene calcolato simultaneamente.
- Gli attaccanti non bloccati infliggono danno al giocatore difensore.
- Dopo l'assegnazione, le creature con danno marcato pari o superiore alla costituzione effettiva, o costituzione effettiva non positiva, vengono messe nel cimitero.

## Limiti intenzionali
Questa è una prima simulazione giocabile, non una copertura completa delle regole storiche Alpha. Non sono supportati: più bloccanti sullo stesso attaccante, assegnazione del danno tra più creature, travolgere, attacco improvviso, prevenzione, rigenerazione, effetti sostitutivi, abilità che modificano il combattimento, effetti di combattimento e creature con statistiche non numeriche. Non vengono ancora gestiti i passaggi automatici tra sottofasi né una fase di combattimento completa in UI.

Il controllo temporale per attaccare usa il turno di ingresso sul campo; va considerato un vincolo operativo da confrontare con la documentazione storica prima di dichiarare la piena fedeltà Alpha. Non è stato aggiunto stack o sistema di priorità.

## Interfaccia delle azioni
- `declare_attacker` con `instanceId`
- `finish_attackers`
- `declare_blocker` con `attackerInstanceId` e `blockerInstanceId`
- `finish_blockers` per risolvere il danno

Il difensore è autorizzato a compiere azioni solo durante `declare_blockers`. Tutte le azioni passano dal `LegalActionGenerator` e dal `GameController`.
