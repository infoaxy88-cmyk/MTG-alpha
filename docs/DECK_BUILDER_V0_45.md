# Deck builder v0.45

La v0.45 collega la collezione del negozio al mazzo utilizzato dal giocatore nei duelli.

## Regole dell'editor

- Il mazzo del giocatore deve contenere esattamente 40 carte per avviare un nuovo duello.
- È possibile inserire solo copie effettivamente presenti nella collezione.
- Le carte non-terra base sono limitate a quattro copie per nome/carta.
- Le terre base non hanno il limite di quattro copie, ma restano limitate alla quantità posseduta.
- Le modifiche vengono salvate in `localStorage` e si applicano dal duello successivo.
- Il mazzo iniziale verde demo viene registrato nella collezione una sola volta per i profili esistenti, così da rendere legittima la sua modifica nell'editor.

## Interfaccia

La sezione **Costruisci il tuo mazzo** mostra il mazzo attuale, la quantità posseduta, un filtro per nome/tipo e i controlli per aggiungere o rimuovere copie. Il contatore e la barra di avanzamento indicano quante carte mancano al totale di 40. Il pulsante **Nuovo duello** impedisce l'avvio se il mazzo non è completo.

## Persistenza

- Collezione: `magic-alpha-shop-v1`.
- Mazzo: `magic-alpha-deck-v1`.

Il mazzo dell'avversario resta quello dimostrativo rosso e non è modificabile in questa versione.
