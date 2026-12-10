# Negozio: vendita, offerte rinnovabili e meno doppioni

## Booster
Cinque tipi (`BOOSTER_TYPES` in `CampaignShop.js`); `buyBooster(campaign, tipo)` usa `mix` se il tipo manca.

| Booster | Contenuto | Valore a prezzi singoli | Prezzo |
|---------|-----------|------------------------:|-------:|
| Comuni | 10 comuni | 30 | 11 |
| Non comuni | 5 non comuni | 30 | 9 |
| Rare | 2 rare | 24 | 14 |
| Misto | 1 rara, 3 non comuni, 6 comuni | 48 | 15 |
| Terre | 15 terre base casuali | 45 | 5 |

Logica dei prezzi: ogni booster di carte costa meno della somma delle sue carte come singole (3 / 6 / 12 crediti per comune / non comune / rara), e lo sconto è più forte sui booster di comuni e più debole su quelli che garantiscono rare. Il Misto resta a 15 crediti, come il vecchio booster unico. Il booster Terre costa poco perché le terre base si hanno già in abbondanza e non si possono rivendere. Un test controlla che ogni prezzo sia sotto la somma delle singole e non superi 15.

**Le terre base non escono nei booster di carte** (Comuni, Non comuni, Rare, Misto): hanno un booster tutto loro. In quelli di carte le carte sono sempre tutte diverse e il contenuto non esce mai dalla rarità prevista (se un pool fosse esaurito il booster resterebbe più corto, non verrebbe riempito con altre rarità).

**Booster Terre.** Pesca 15 terre base, ognuna con la stessa probabilità, **senza** il peso dei doppioni. Nel catalogo le terre base sono solo 10 carte (5 tipi, 2 versioni ciascuno), quindi le ripetizioni sono inevitabili. Le terre che hai già non escono meno spesso: se vuoi riequilibrare i colori basta guardare la collezione.

## Vendita di carte
- Dalla collezione, il pulsante **Vendi** cede una copia al negozio (`CampaignShop.sellCard`).
- Prezzi (`SELL_PRICES`), volutamente bassi, circa un sesto del prezzo di acquisto: comune 1 credito, non comune 1 credito, rara 2.
- **Non si vendono** le terre base e le carte bandite. I comuni si vendono a 1 credito.
- Le copie presenti nel mazzo non si possono vendere (`keep`): dopo una vendita il mazzo resta valido. Per vendere quelle copie bisogna prima toglierle dal mazzo.

### Perché la rivendita è così bassa
Una rivendita generosa obbligherebbe ad alzare i prezzi dei booster per evitare di guadagnare comprandoli e rivendendoli. Con questi valori il massimo ricavabile da un booster (`getBoosterSellValue`) è 4 crediti per il Rare, 5 per il Non comuni, 10 per il Comuni e 11 per il Misto, contro prezzi da 5 a 18. Poiché i comuni si vendono a 1 credito, il Booster Comuni costa 11 crediti (prima 6): con 6 si guadagnavano 4 crediti aprendolo e rivendendo tutto. Un test verifica che nessun booster renda più di quanto costa: se cambi `SELL_PRICES` o i prezzi, il test ti avvisa.

## Offerte che si rinnovano
- Le tre offerte cambiano **dopo ogni duello completato** (vittoria o sconfitta) oltre che dopo ogni acquisto.
- `CampaignShop.syncWithCampaign(campaign)` confronta i duelli completati con quelli dell'ultimo rinnovo (`refreshedAtMatch`, salvato). Ricaricare la pagina non cambia le offerte; al primo utilizzo, anche con un salvataggio precedente, registra solo il punto di partenza.
- `refreshOffers()` sostituisce le tre offerte evitando, quando possibile, le carte appena rimosse.

## Meno doppioni
Offerte e booster di carte estraggono le carte con peso `1 / (1 + copie possedute)`: una carta che hai già esce meno spesso, ma non è mai esclusa. Dentro uno stesso booster le carte restano tutte diverse e la composizione di ciascun tipo non cambia.

## Compatibilità
Il formato di salvataggio resta alla versione 1: il solo campo nuovo, `refreshedAtMatch`, è opzionale e i salvataggi precedenti continuano a funzionare. `CampaignProgression` guadagna `addCredits(amount)`.

## Booster a tema
Il negozio ha una sesta riga, «Booster a tema», con un menu per scegliere il colore (`THEMES` in `CampaignShop.js`). `buyBooster(campaign, "theme", { theme })`:
- Bianco, Blu, Nero, Rosso, Verde: 1 rara, 3 non comuni e 6 comuni, tutte del colore scelto; 18 crediti (il Misto costa 15: la differenza paga la scelta).
- Artefatti e terre (carte senza colore, terre base escluse): 2 rare e 4 non comuni, 18 crediti.
- Il valore di rivendita massimo (5 crediti i colori, 8 gli artefatti) resta molto sotto il prezzo. Un tema o un'opzione sconosciuti vengono rifiutati senza spendere crediti.
