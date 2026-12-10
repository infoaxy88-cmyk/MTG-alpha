# Avversari, scala e strategia dell'IA

Il duello non è più fisso contro il Custode della Montagna: gli avversari sono profili in un registro, ordinati in una scala che si sblocca vincendo, e il loro comportamento in combattimento dipende da uno stile.

## Registro (`src/campaign/OpponentRegistry.js`)

Fonte unica per nome, mazzo, stile dell'IA e ricompensa. Ogni profilo ha: `id`, `name`, `shortName`, `initial`, `colorLabel`, `aiStyle`, `reward`, `landName` e `creatures` (coppie nome/copie). Un mazzo è sempre di 40 carte: 20 terre base più 20 creature; `buildOpponentDeck()` lancia un errore se una carta non esiste nel catalogo, è bandita (`BannedCards.js`) o se il totale non è 40.

| # | Avversario | Colore | Stile | Ricompensa |
|---|------------|--------|-------|-----------:|
| 1 | Custode della Montagna | Rosso | aggressivo | 10 |
| 2 | Mago dell'Isola | Blu | prudente | 12 |
| 3 | Negromante della Palude | Nero | aggressivo | 15 |
| 4 | Cavaliere della Pianura | Bianco | prudente | 20 |

Il mazzo del Custode è quello storico del prototipo, invariato. Per aggiungere un avversario basta aggiungere un profilo in fondo al registro: il test `OpponentRegistry.test.js` controlla automaticamente che il mazzo sia legale.

## Scala (`src/campaign/OpponentLadder.js`)

- All'inizio è sbloccato solo il primo avversario.
- Battere l'avversario N sblocca l'avversario N+1. Alla prima vittoria, se stavi per affrontare proprio quell'avversario, il successivo viene selezionato per il duello seguente.
- Il selettore in alto sceglie l'avversario del **prossimo** duello; il duello in corso non cambia.
- I progressi sono salvati in `localStorage` con la chiave `magic-alpha-opponents-v1`, separata dal profilo crediti (`magic-alpha-campaign-v1`) che resta nel formato precedente. Un salvataggio illeggibile, di versione diversa o con id sconosciuti viene ignorato.

## Ricompense

`CampaignProgression.recordMatch({ playerWon, reward })` accetta ora una ricompensa opzionale; senza `reward` vale ancora `victoryReward` (10). Ogni vittoria assegna la ricompensa dell'avversario affrontato, anche se già sconfitto in precedenza.

## Strategia dell'IA (`src/engine/DemoAiStrategy.js`)

La logica che era in `play.js` è ora un modulo importabile e testato. `DemoAiRunner.runDemoAiTurn` accetta due parametri opzionali, `selectAttackers` e `selectBlockers`; senza di essi mantiene il comportamento precedente (attacca con tutto, un bloccante per attaccante).

| Stile | Attacca | Blocca |
|-------|---------|--------|
| `aggressive` | con tutte le creature che possono farlo | quando il bloccante uccide l'attaccante (anche scambiando) |
| `cautious` | solo con creature che nessun bloccante può fermare uccidendole e sopravvivendo | solo se il bloccante sopravvive |

In entrambi gli stili: se il danno non bloccato sarebbe letale, l'IA para anche con blocchi in perdita (prima gli attaccanti più forti, con la creatura meno costosa); se l'attacco è letale attacca con tutto. Il runner garantisce inoltre il progresso del turno quando un effetto impone attacchi o blocchi (ad esempio Siren's Call o Lure).

## Limiti noti

- L'IA usa solo statistiche e abilità di base: ignora attacco improvviso, abilità attivate in combattimento, trucchi con mana aperto e le terre che rendono una creatura inbloccabile (passa-terre).
- In fase principale l'IA gioca solo terre, mana e permanenti: non lancia istantanei né stregonerie, quindi i mazzi avversari sono fatti di creature.
- Rigiocare un avversario già sconfitto rende la ricompensa piena: la scala è ripetibile a piacere.
- La difficoltà dipende dalle creature disponibili in Alpha e non è stata calibrata su giocatori reali.

## Bilanciamento

`node scripts/simulate-opponents.mjs [partite]` fa giocare ogni avversario contro un mazzo base verde (IA aggressiva e prudente, 100 partite per coppia) e segnala errori o partite bloccate. `ONLY=id1,id2` limita la simulazione ad alcuni avversari.

Dal sesto avversario in poi la difficoltà cresce anche con dei **vantaggi dichiarati**: `startingLife` (punti vita iniziali, default 20) e `openingHand` (carte nella mano iniziale, default 7). L'interfaccia li mostra nel menu a tendina e nel riquadro dell'avversario.

Scala completa (vittorie dell'avversario nelle simulazioni, 150 partite per IA del giocatore):

| # | Avversario | Ricompensa | Vantaggi | Vittorie avversario |
| --- | --- | --- | --- | --- |
| 1 | Custode della Montagna | 10 | — | ~41% |
| 2 | Mago dell'Isola | 12 | — | ~44% |
| 3 | Negromante della Palude | 15 | — | ~46% |
| 4 | Cavaliere della Pianura | 20 | — | ~62% |
| 5 | Maestro dell'Ombra | 25 | — | ~63% |
| 6 | Arcimago delle Maree | 35 | 24 PV · 8 carte | ~69% |
| 7 | Condottiero Orco | 45 | 28 PV · 8 carte | ~71% |
| 8 | Guardiano Antico | 55 | 46 PV · 10 carte | ~74% |
| 9 | Sommo Paladino | 70 | 30 PV · 8 carte | ~78% |
| 10 | Signore dell'Abisso | 90 | 30 PV · 9 carte | ~81% |

Il mazzo base del giocatore è verde e molto efficiente contro mazzi con molti doppi costi del colore (rosso, verde): per questo i mazzi rosso e verde da soli restano deboli e hanno bisogno dei vantaggi. I primi tre avversari sono quasi alla pari (41-46%): la differenza tra loro non è significativa con questo campione.


## Priorità e pila
Il motore mantiene aperta la finestra di priorità dopo ogni risoluzione, come nelle regole di Magic. Per non costringere a cliccare «Passa priorità» più volte, l'interfaccia passa al posto del giocatore quando l'unica azione legale è passare (nessuna istantanea o abilità utilizzabile). Se hai una risposta possibile, la finestra resta in attesa di te. L'indicatore della pila elenca gli oggetti dalla cima.

## Salvataggi
`SaveMigration.readSave` legge i salvataggi versionati: li migra se la versione è più vecchia, e se sono più nuovi o illeggibili li copia in `<chiave>.backup` prima che il gioco li sovrascriva.

## Ricompense ripetute e registro
La prima vittoria contro un avversario paga `reward`; le successive ne pagano la metà (`getVictoryReward`, arrotondata per eccesso) con un minimo di 10 crediti, mai più del premio pieno. Il menu mostra il registro vittorie/sconfitte (`2V-1S`). Il registro è nel salvataggio della scala (versione 2; la versione 1 viene migrata con registro vuoto).

## Esporta e importa
I pulsanti «Esporta salvataggio» e «Importa salvataggio» del riquadro Campagna scaricano/ricaricano un file con i quattro salvataggi (`SaveBackup.js`). L'importazione controlla tutto prima di scrivere e copia i dati sovrascritti in `<chiave>.backup`.

## Sfida libera
Con la casella «Sfida libera» attiva il menu elenca tutti gli avversari (anche i bloccati) e i duelli non hanno effetti sulla campagna: niente crediti, sblocchi o registro. Serve per provare un mazzo contro un avversario più forte senza rischiare la progressione; la scelta della scala non cambia.
