# Abilità attivate Alpha — v0.19

Questa versione estende il registro esplicito delle abilità attivate. Il motore non interpreta automaticamente il testo delle carte: ogni effetto è registrato per identificativo LEA e risolto da codice verificabile.

## Carte aggiunte

| Carta | ID LEA | Costo | Effetto implementato |
|---|---|---|---|
| Royal Assassin | LEA-123 | TAP | Distrugge una creatura già TAP scelta come bersaglio |
| Icy Manipulator | LEA-248 | {1}, TAP | TAPpa un artefatto, una creatura o una terra |
| Rod of Ruin | LEA-268 | {3}, TAP | Infligge 1 danno a un giocatore o a una creatura |

Il catalogo conserva separatamente il testo Alpha importato (`originalText`) e il testo Oracle (`normalizedText`). In particolare, per Icy Manipulator e Rod of Ruin il testo originale Alpha non esplicita il costo TAP come fa il testo Oracle corrente. Questa implementazione adotta il costo TAP previsto dalla formulazione Oracle moderna per rendere utilizzabile l'oggetto come abilità attivata ripetibile, ma la discrepanza resta documentata e richiede una verifica storico-regolistica prima di dichiarare la piena fedeltà al funzionamento Alpha.

## Validazione e risoluzione

- I costi generici di mana vengono verificati prima di offrire l'azione e pagati in modo atomico con il costo TAP.
- Il costo TAP della fonte viene pagato all'attivazione.
- Royal Assassin offre soltanto creature attualmente TAP; la condizione viene ricontrollata alla risoluzione. Se la creatura si STAPpa o lascia il campo, l'abilità fizzla.
- Icy Manipulator può scegliere permanenti di entrambi i giocatori; il permanente deve ancora trovarsi sul campo alla risoluzione.
- Rod of Ruin usa il percorso danni già presente, inclusi controllo della protezione e ricalcolo della costituzione effettiva.
- Le abilità non-mana sono messe in pila e risolte dopo i normali passaggi di priorità.
- Le abilità degli artefatti non subiscono il controllo di debolezza da evocazione applicato alle creature con costo TAP.

## Limiti noti

1. La differenza fra `originalText` e `normalizedText` per le due carte artefatto richiede una verifica con fonti regolistiche e carte Alpha originali. La registrazione attuale è una scelta provvisoria e non prova da sola la storicità del costo TAP.
2. Icy Manipulator supporta soltanto artefatti, creature e terre, come richiesto dal testo; non supporta altri tipi di permanente.
3. Rod of Ruin supporta giocatori e creature; non esistono planeswalker nel contesto Alpha.
4. Royal Assassin non implementa eccezioni o sostituzioni alla distruzione, né rigenerazione.
5. Il modello di priorità e pila resta quello incrementale del progetto; non si dichiara ancora una simulazione completa di tutte le finestre temporali storiche di Alpha.
