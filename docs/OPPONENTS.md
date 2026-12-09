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
