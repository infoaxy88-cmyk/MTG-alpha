# Negozio: vendita, offerte rinnovabili e meno doppioni

## Vendita di carte
- Dalla collezione, il pulsante **Vendi** cede una copia al negozio (`CampaignShop.sellCard`).
- Prezzi (`SELL_PRICES`): non comune 2 crediti, rara 4. Sono meno di un terzo dei prezzi di acquisto (6 e 12).
- **Non si vendono** i comuni, le terre base e le carte bandite.
- Le copie presenti nel mazzo non si possono vendere (`keep`): dopo una vendita il mazzo resta sempre valido. Per vendere quelle copie bisogna prima toglierle dal mazzo.

### Perché i comuni non si vendono
Un booster costa 15 crediti e contiene 11 comuni, 3 non comuni e 1 rara. Se i comuni valessero anche solo 1 credito, rivendere un booster intero renderebbe fino a 21 crediti (11 + 3×2 + 4): conveniente comprare booster solo per rivenderli. Così il massimo è 10 crediti. Un test (`CampaignShopEconomy.test.js`) verifica che vendere un intero booster non possa mai rendere più del suo prezzo; se cambi `SELL_PRICES` o `BOOSTER_PRICE` tienine conto.

## Offerte che si rinnovano
- Le tre offerte cambiano **dopo ogni duello completato** (vittoria o sconfitta) oltre che dopo ogni acquisto.
- `CampaignShop.syncWithCampaign(campaign)` confronta i duelli completati con quelli dell'ultimo rinnovo (`refreshedAtMatch`, salvato). Ricaricare la pagina non cambia le offerte; al primo utilizzo, anche con un salvataggio precedente, registra solo il punto di partenza.
- `refreshOffers()` sostituisce le tre offerte evitando, quando possibile, le carte appena rimosse.

## Meno doppioni
Offerte e booster estraggono le carte con peso `1 / (1 + copie possedute)`: una carta che hai già esce meno spesso, ma non è mai esclusa. Le 20 terre base del mazzo iniziale, ad esempio, escono ormai di rado. Dentro uno stesso booster le carte restano tutte diverse e la composizione (1 rara, 3 non comuni, 11 comuni) non cambia.

## Compatibilità
Il formato di salvataggio resta alla versione 1: il solo campo nuovo, `refreshedAtMatch`, è opzionale e i salvataggi precedenti continuano a funzionare. `CampaignProgression` guadagna `addCredits(amount)`.
