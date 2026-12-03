# Rigenerazione — v0.20

## Carta supportata

- **Death Ward (LEA-017)** — testo Alpha importato: `Regenerates target creature.`; costo `{W}`; istantaneo.

Death Ward assegna uno scudo di rigenerazione alla creatura bersaglio. Lo scudo viene consumato quando quella creatura sta per essere distrutta da un effetto di distruzione, danno letale da magia/abilità o danno da combattimento.

La sostituzione implementata TAPpa la creatura, rimuove la creatura dal combattimento e rimuove tutto il danno marcato. Se non esistono scudi, la creatura viene spostata nel cimitero.

## Integrazioni

- Royal Assassin e l’effetto generico `EffectEngine.destroy`: la distruzione viene sostituita da rigenerazione se il bersaglio ha uno scudo.
- Danni letali da abilità attivate, Lightning Bolt e combattimento: consultano gli scudi prima di spostare la creatura nel cimitero.
- Gli scudi sono proprietà dell'istanza e fanno parte degli snapshot di partita.

## Limiti noti

- Gli effetti di danno generici di `EffectEngine` non eseguono ancora automaticamente le azioni basate sullo stato; il controllo dei danni letali è integrato nei percorsi Lightning Bolt, abilità attivate e combattimento.
- La carta Aura **Regeneration (LEA-213)** non è ancora implementata: il motore non supporta ancora il lancio/attaccamento delle Aura né le abilità attivate degli incantesimi Aura.
- La rigenerazione non sostituisce sacrifici, esilio o azioni basate su toughness pari o inferiore a zero.
- Il motore mantiene la propria semplificazione attuale delle azioni basate sullo stato; la gestione completa delle regole storiche Alpha richiede un passaggio dedicato.
- Il testo stampato di Death Ward è conservato separatamente dal testo Oracle; non viene effettuato parsing automatico.
