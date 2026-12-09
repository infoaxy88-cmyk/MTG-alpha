# Negozio: vendita, offerte rinnovabili e meno doppioni

## Booster
Quattro tipi (`BOOSTER_TYPES` in `CampaignShop.js`); `buyBooster(campaign, tipo)` usa `mix` se il tipo manca.

| Booster | Contenuto | Valore a prezzi singoli | Prezzo |
|---------|-----------|------------------------:|-------:|
| Comuni e Terre | 10 comuni (terre base incluse) | 30 | 6 |
| Non comuni | 5 non comuni | 30 | 9 |
| Rare | 2 rare | 24 | 14 |
| Misto | 1 rara, 3 non comuni, 6 comuni (terre incluse) | 48 | 15 |

Logica dei prezzi: ogni booster costa meno della somma delle sue carte come singole (3 / 6 / 12 crediti per comune / non comune / rara), e lo sconto è più forte sui booster di comuni e più debole su quelli che garantiscono rare. Il Misto resta a 15 crediti, come il vecchio booster unico. Un test controlla che ogni prezzo sia sotto la somma delle singole e non superi 15.

Le terre base hanno rarità comune, quindi possono uscire nei booster di comuni e nel Misto. Le carte di un booster sono sempre tutte diverse e il contenuto non esce mai dalla rarità prevista (se un pool fosse esaurito il booster resterebbe più corto, non verrebbe riempito con altre rarità).

## Vendita di carte
- Dalla collezione, il pulsante **Vendi** cede una copia al negozio (`CampaignShop.sellCard`).
- Prezzi (`SELL_PRICES`), volutamente bassi, circa un sesto del prezzo di acquisto: non comune 1 credito, rara 2.
- **Non si vendono** i comuni, le terre base e le carte bandite.
- Le copie presenti nel mazzo non si possono vendere (`keep`): dopo una vendita il mazzo resta valido. Per vendere quelle copie bisogna prima toglierle dal mazzo.

### Perché la rivendita è così bassa
Una rivendita generosa obbligherebbe ad alzare i prezzi dei booster per evitare di guadagnare comprandoli e rivendendoli. Con questi valori il massimo ricavabile da un booster (`getBoosterSellValue`) è 4 crediti per il Rare, 5 per il Non comuni e per il Misto, 0 per il Comuni, contro prezzi da 6 a 15: i booster possono restare economici. I comuni non si vendono proprio, perché i booster ne contengono tanti. Un test verifica che nessun booster renda più di quanto costa: se cambi `SELL_PRICES` o i prezzi, il test ti avvisa.

## Offerte che si rinnovano
- Le tre offerte cambiano **dopo ogni duello completato** (vittoria o sconfitta) oltre che dopo ogni acquisto.
- `CampaignShop.syncWithCampaign(campaign)` confronta i duelli completati con quelli dell'ultimo rinnovo (`refreshedAtMatch`, salvato). Ricaricare la pagina non cambia le offerte; al primo utilizzo, anche con un salvataggio precedente, registra solo il punto di partenza.
- `refreshOffers()` sostituisce le tre offerte evitando, quando possibile, le carte appena rimosse.

## Meno doppioni
Offerte e booster (di tutti i tipi) estraggono le carte con peso `1 / (1 + copie possedute)`: una carta che hai già esce meno spesso, ma non è mai esclusa. Le 20 terre base del mazzo iniziale, ad esempio, escono ormai di rado. Dentro uno stesso booster le carte restano tutte diverse e la composizione di ciascun tipo non cambia.

## Compatibilità
Il formato di salvataggio resta alla versione 1: il solo campo nuovo, `refreshedAtMatch`, è opzionale e i salvataggi precedenti continuano a funzionare. `CampaignProgression` guadagna `addCredits(amount)`.
