# Permanenti — incremento v0.5

## Supporto implementato
- Lancio dalla mano di creature, artefatti ed incantesimi non-Aura durante la fase `main` del giocatore attivo.
- Pagamento del costo di mana, trasferimento sul campo di battaglia e assegnazione del controllore.
- Le creature ricevono statistiche base lette dai campi `power` e `toughness` del catalogo.
- `getEffectiveStats()` somma esclusivamente modificatori numerici già registrati sull'istanza.
- Tappare una creatura è disponibile come azione esplicita solo dal turno successivo a quello in cui è entrata sul campo.

## Limiti intenzionali
- Le Aure sono escluse perché non esiste ancora un sistema di bersagli/assegnazione.
- Il testo delle carte permanenti non viene interpretato. Abilità statiche, innescate e attivate non sono implementate automaticamente.
- Il controllo dei permanenti resta limitato: la zona è ancora organizzata per proprietario e non esiste un sistema completo di cambio controllo.
- Non sono implementati combattimento, dichiarazione attaccanti/bloccanti, danno da combattimento, distruzione automatica per danno letale, rigenerazione, prevenzione o azioni basate sullo stato.
- Non esiste ancora una procedura generale di STAP automatico: l'azione di tap è una base tecnica, non un ciclo di combattimento completo.
- La regola temporale usata per impedire il tap nel turno d'ingresso è una semplificazione provvisoria da verificare sulla documentazione storica Alpha prima di dichiararla definitiva.

Questo incremento non certifica la completezza storica delle regole. I campi del catalogo sono importati e richiedono ancora verifica carta per carta.
