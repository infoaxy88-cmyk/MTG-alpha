# v0.16 — Bersagli e Counterspell

## Carte incluse

- **Lightning Bolt (LEA-161)**: costo `{R}`; infligge 3 danni a un giocatore o a una creatura bersaglio. Le creature con danno marcato pari o superiore alla resistenza vengono spostate nel cimitero.
- **Counterspell (LEA-054)**: costo `{U}{U}`; può scegliere come bersaglio una magia istantaneo avversaria attualmente presente nella pila. Alla risoluzione, la magia bersaglio viene rimossa dalla pila e spostata nel cimitero; Counterspell stesso viene poi spostato nel cimitero dal resolver generale.
- **Dark Ritual (LEA-098)** resta supportata senza bersaglio.

## Regole tecniche

- Le azioni di lancio sono generate una volta per ogni bersaglio legale disponibile.
- Il bersaglio viene salvato nel payload serializzabile dell'elemento in pila.
- La legalità del bersaglio viene ricontrollata dal resolver al momento della risoluzione.
- I resolver restano espliciti e sincroni: il testo delle carte non viene interpretato come codice.
- I bersagli di Counterspell sono limitati alle magie `instant_spell` supportate in questa versione; il sistema non dichiara ancora supportati tutti i tipi di magia Alpha.

## Limiti noti

- Non è ancora implementata una verifica generale dei bersagli che diventano illegali, né la regola completa di risoluzione quando tutti i bersagli sono illegali.
- Lightning Bolt usa il danno marcato e una distruzione semplificata; non sono ancora modellati prevenzione generica, assegnazione sostitutiva, danno non letale con effetti aggiuntivi o tutte le interazioni con protezione.
- La scelta dei bersagli per Lightning Bolt interpreta il testo Alpha importato (“one target”) come giocatore o creatura. Questa interpretazione va verificata contro la documentazione/regole del periodo prima di dichiarare la piena fedeltà storica.
- Counterspell può neutralizzare solo istantanei presenti nella pila, perché gli altri tipi di magia non sono ancora lanciati attraverso la pila.

## Test

Aggiunti test per danno al giocatore, distruzione di creatura e neutralizzazione di Lightning Bolt prima della sua risoluzione.
