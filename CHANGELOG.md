# Changelog

## 0.62.1

- Nuovo test automatico `scripts/playthrough-browser.mjs`: un bot gioca partite intere nel browser cliccando i pulsanti come una persona, contro avversari diversi (sfida libera), e segnala partite bloccate, senza azioni disponibili o con errori in console. Gira in CI (5 partite). Nessuna modifica al gioco.

## 0.62.0

- **Combattimento (correzione):** se l'avversario attaccava e invece di dichiarare i bloccanti si premeva «Avanza fase», il combattimento veniva saltato e non si subiva alcun danno. Ora in quella fase si può solo bloccare o «Conferma bloccanti» (anche senza bloccare); lo stesso vale per l'attaccante, che deve «Confermare gli attaccanti» una volta dichiarati. Test nel motore.
- **Numero delle carte:** ogni carta sul campo mostra il suo numero (#N) in basso a sinistra, e i pulsanti diventano «Blocca Hill Giant #23 con Grizzly Bears #31». Le creature che attaccano hanno un contorno rosso e l'etichetta ATTACCA.
- **Vendita delle comuni a 1 credito.** Per evitare che aprire e rivendere un Booster Comuni fosse in guadagno (10 comuni = 10 crediti contro 6 di prezzo), il Booster Comuni passa da 6 a 11 crediti. Tutti gli altri booster restano in perdita anche rivendendo ogni carta.

## 0.61.0

- **Sfida libera:** una casella sotto il menu dell'avversario permette di affrontare qualsiasi avversario, anche non sbloccato, per provare il mazzo. Il duello non assegna crediti, non sblocca nulla e non entra nel registro vittorie/sconfitte; la selezione della scala resta invariata. La scelta della modalità viene ricordata.

## 0.60.0

- **Ultima azione dell'avversario:** una riga sotto la pila dice cosa ha fatto per ultimo (terra giocata, creatura lanciata, attacco, blocco…), con il nome della carta; il registro resta chiuso ma ora le righe sono in italiano.
- **Testi delle carte più leggibili:** nomi, tipi, costi, forza/costituzione e abilità sono più grandi (prima 7–10 px); su telefono le carte occupano metà riga.
- **Riquadro dell'avversario più compatto:** i conteggi di mano e grimorio stanno nell'intestazione e il campo vuoto occupa meno spazio.
- Lo smoke test controlla la riga dell'ultima azione e l'assenza di scorrimento orizzontale su telefono.

## 0.59.1

Rifiniture dell'interfaccia dopo una verifica con screenshot su desktop e telefono:
- Telefono: il selettore dell'avversario e i pulsanti vanno a capo; la pagina non scorre più in orizzontale.
- «È il turno di giocatore» diventa «È il tuo turno»; «1 azioni» diventa «1 azione».
- Pulsante «Vai al negozio» nel riquadro Campagna; sui pulsanti di acquisto disabilitati il suggerimento dice quanti crediti mancano.
- Menu del booster a tema con lo stesso stile degli altri e margine corretto sotto le offerte.

## 0.59.0

- **Booster a tema:** scegli il colore (Bianco, Blu, Nero, Rosso, Verde) o «Artefatti e terre» da un menu e acquista un booster con tutte le carte di quel colore. I cinque colori hanno la stessa composizione del Misto (1 rara, 3 non comuni, 6 comuni) per 18 crediti; «Artefatti e terre» contiene 2 rare e 4 non comuni (non esistono comuni incolori) allo stesso prezzo. Mai terre base né carte bandite, e il valore di rivendita resta ben sotto il prezzo.

## 0.58.0

- Le vittorie ripetute contro un avversario già sconfitto valgono la metà (arrotondata per eccesso), con un minimo di 10 crediti: il primo successo paga il premio pieno, così non si può far crescere l'economia ripetendo l'avversario più ricco.
- Registro vittorie/sconfitte per avversario, mostrato nel menu (ad es. «2V-1S»). La scala passa alla versione 2 del salvataggio; i salvataggi precedenti vengono migrati senza perdere i progressi.
- Esporta/importa il salvataggio (campagna, negozio, scala, mazzo) in un file JSON, con backup automatico dei dati sovrascritti e nessuna scrittura se il file non è valido.
- Pannello «Come si gioca»: aperto alla prima visita, poi chiuso.
- Il testo del riquadro Campagna non parla più di «10 crediti» fissi.

## 0.57.0

- Scala estesa a dieci avversari, con ricompense sempre crescenti (da 10 a 90 crediti): nuovi Arcimago delle Maree, Condottiero Orco, Guardiano Antico, Sommo Paladino e Signore dell'Abisso.
- Dal sesto avversario in poi, vantaggi dichiarati (punti vita iniziali e carte nella mano iniziale), mostrati nel menu e nel riquadro dell'avversario.
- Sempre selezione da menu a tendina; battere un avversario sblocca il successivo.
- Documentata la scala con le percentuali di vittoria simulate (`docs/OPPONENTS.md`); lo script di simulazione ora accetta `ONLY=id1,id2`.
- Lo smoke test nel browser verifica sblocco, selezione, premio e vantaggi.

## 0.56.0

### Campagna e negozio
- Scala di cinque avversari con ricompense crescenti (Custode della Montagna, Mago dell'Isola, Negromante della Palude, Cavaliere della Pianura, Maestro dell'Ombra); l'avversario successivo si sblocca battendo il precedente.
- Cinque booster (Comuni, Non comuni, Rare, Mix, Terre) con prezzi bilanciati; le terre base non escono più nei booster di carte né come offerte singole.
- Vendita delle carte (non comuni e rare) a prezzo ridotto, offerte rinnovate dopo ogni duello, pescate pesate verso le carte non possedute.
- Mazzi degli avversari ribilanciati con simulazioni (`scripts/simulate-opponents.mjs`).

### Gioco
- Passaggio di priorità automatico quando non hai risposte possibili.
- Indicatore della pila (dalla cima) e di chi ha la priorità.
- Se un resolver lancia un errore, lo stato viene ripristinato e l'oggetto difettoso lascia la pila: la partita non si blocca.
- Cliccare «Vendi» non apre più l'anteprima della carta.

### Salvataggi
- Migrazione dei salvataggi versionati; salvataggi più nuovi o illeggibili vengono copiati in `<chiave>.backup`.

### Qualità
- CI su ogni PR: test (391+ casi), build e smoke test nel browser.
- Corretti 14 test obsoleti già falliti su `main`; test di copertura del catalogo (295 record = 285 non base + 10 terre base).
