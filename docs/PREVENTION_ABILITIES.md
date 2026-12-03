# Abilità di prevenzione — v0.12

## Carte abilitate

Sono registrati esplicitamente i quattro Circle of Protection di Alpha:

- LEA-010 — Circle of Protection: Blue
- LEA-011 — Circle of Protection: Green
- LEA-012 — Circle of Protection: Red
- LEA-013 — Circle of Protection: White

La registrazione segue `originalText` del catalogo fornito: costo `{1}` e prevenzione del danno proveniente da una singola fonte del colore indicato.

## Modello implementato

Durante la fase di dichiarazione dei bloccanti, il difensore può scegliere una fonte avversaria sul campo di battaglia del colore richiesto e pagare `{1}`. Il motore registra uno scudo collegato a quella specifica istanza. Il primo evento di danno da combattimento che quella fonte infligge al giocatore protetto nello stesso turno viene prevenuto integralmente.

## Limiti dichiarati

- La finestra è limitata alla fase di dichiarazione dei bloccanti: non esiste ancora un sistema generale di priorità/risposte.
- Lo scudo attuale previene un singolo evento di danno. Il testo Alpha prevede un nuovo pagamento di `{1}` se la stessa fonte infligge danno più volte nel turno; il pagamento ripetuto e la scelta interattiva non sono ancora modellati.
- La prevenzione è collegata al danno da combattimento al giocatore. Non si applica ancora ai danni da effetti o ai danni alle creature.
- I Circle non sono ancora lanciabili attraverso il sottosistema Aura/Enchantment completo? I quattro Circle registrati sono incantesimi non Aura e possono essere giocati se il loro normale costo è pagabile.
- Nessuna interpretazione automatica del testo delle carte.

Le altre carte con effetti di prevenzione restano `catalog_only`.
