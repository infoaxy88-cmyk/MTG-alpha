# Campagna — progressione base v0.43

La v0.43 introduce il primo livello di progressione tra duelli, senza modificare il Rules Engine.

## Profilo persistente

`CampaignProgression` conserva in `localStorage` un profilo versionato con crediti, vittorie, sconfitte e numero di duelli completati. Se lo storage del browser non è disponibile o contiene dati non validi, la partita resta giocabile con un profilo iniziale in memoria.

## Ricompense

- Vittoria del giocatore: +10 crediti.
- Sconfitta: nessuna ricompensa e nessuna perdita di crediti.
- Ogni duello concluso incrementa il contatore dei duelli e il contatore vittorie/sconfitte corrispondente.
- Il risultato viene registrato una sola volta per partita; avviare un nuovo duello non azzera il profilo.

## Interfaccia

La sidebar mostra crediti disponibili, vittorie, sconfitte e duelli completati. Il registro partita riporta la ricompensa o la conservazione dei crediti.

## Limiti

Questa versione non implementa ancora negozio, booster, offerte casuali, collezione, modifica del mazzo o sblocco degli avversari. I crediti sono la base economica per il successivo sistema del negozio. Il salvataggio riguarda il profilo campagna, non lo stato di una partita in corso.
