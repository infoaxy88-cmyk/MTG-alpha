# Negozio e collezione — v0.44

La v0.44 aggiunge il primo negozio della campagna, separato dal Rules Engine e dal controller del duello.

## Carte singole

Il negozio propone tre offerte casuali distinte. Dopo l'acquisto, l'offerta viene rimossa e sostituita da una nuova carta. Prezzi attuali:

- Comune: 3 crediti.
- Non comune: 6 crediti.
- Rara: 12 crediti.

## Booster

Un booster costa 15 crediti e contiene 15 carte casuali: 1 rara, 3 non comuni e 11 comuni. Le carte estratte vengono aggiunte alla collezione; all'interno del singolo booster non vengono ripetute finché il catalogo della rarità disponibile lo consente.

## Collezione e persistenza

La collezione registra il numero di copie possedute per ogni carta Alpha. Offerte e collezione vengono salvate in `localStorage` con la chiave `magic-alpha-shop-v1`, separata dal profilo crediti della campagna (`magic-alpha-campaign-v1`).

## Interfaccia e limiti

Il pannello negozio mostra il portafoglio, l'acquisto booster, le offerte singole e la collezione. L'acquisto aggiorna i crediti e impedisce spese superiori al saldo disponibile.

Le carte acquistate sono raccolte nel profilo, ma in questa versione non vengono ancora inserite nel mazzo del duello: il mazzo demo rimane fisso. Il prossimo passo è l'editor del mazzo, con selezione delle carte dalla collezione e validazione della lista prima del duello.
