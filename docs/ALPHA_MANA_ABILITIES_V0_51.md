# Abilità di mana Alpha — v0.51

## Nuove carte supportate

- **Birds of Paradise (LEA-186):** TAP, aggiungi un mana di uno dei cinque colori. La debolezza da evocazione impedisce l'attivazione nel turno in cui entra sotto il controllo del giocatore.
- **Terre doppie Alpha (LEA-277–LEA-285):** TAP, scegli uno dei due colori indicati dal testo storico. Il registro include Badlands, Bayou, Plateau, Savannah, Scrubland, Taiga, Tropical Island, Tundra e Underground Sea.
- **Celestial Prism (LEA-234):** paga `{2}`, TAP, aggiungi un mana di qualsiasi colore. L'azione è offerta solo se il costo è pagabile; il costo viene pagato prima di TAP e produzione.

## Regole di implementazione

Le abilità di mana si risolvono immediatamente senza pila. Il registro rimane esplicito: il testo delle carte non viene interpretato automaticamente. Per le scelte limitate a più colori si usa `effect.colors`; per una scelta tra i cinque colori si usa `effect.color: "any_color"`. I costi di mana delle abilità mana sono verificati dal generatore di azioni legali e pagati dal controller.

## Limiti mantenuti

Basalt Monolith e Mana Vault richiedono anche abilità di STAP e/o trigger di mantenimento che non sono inclusi in questa versione. Sono quindi lasciati fuori da questa estensione, per evitare di implementare solo una parte del loro comportamento senza dichiararlo.
