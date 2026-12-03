# Lancio delle magie — milestone v0.3

## Ambito
Questa milestone introduce un percorso tecnico minimo per il lancio di magie, senza fingere di avere già implementato l'intero regolamento Alpha.

Sono supportate esclusivamente le **stregonerie (Sorcery)** per cui esiste un resolver esplicito registrato. Il lancio è disponibile nella fase `main`, se il giocatore è attivo e dispone del mana richiesto.

Non sono ancora supportati:
- istantanei e finestre di risposta;
- creature, artefatti, incantesimi e aure come magie permanenti;
- costi con `{X}`;
- bersagli, scelte modali, costi addizionali e costi alternativi;
- pila/stack o simulazione della priorità;
- effetti delle carte del catalogo non ancora implementati.

## Perché serve un resolver esplicito
Il testo stampato e il testo Oracle sono dati di catalogo, non codice. Una carta non diventa lanciabile solo perché ha un costo di mana: deve avere un resolver registrato in `SpellResolverRegistry`.

Esempio:
```js
const registry = new SpellResolverRegistry();
registry.register("LEA-XYZ", ({ state, casterId }) => {
  // Implementazione verificata dell'effetto della carta.
  return { events: [{ type: "example_effect_resolved", casterId }] };
});
```

Il resolver è sincrono e riceve `{ state, card, instance, casterId, targets }`. Gli handler sono codice fidato del progetto: non devono interpretare liberamente testo esterno.

## Flusso
1. `LegalActionGenerator` controlla giocatore attivo, fase `main`, tipo `Sorcery`, resolver presente e mana pagabile.
2. `GameController.dispatch` accetta solo un'azione presente nell'elenco legale.
3. Il controller paga il costo tramite `ManaManager`.
4. Esegue il resolver registrato.
5. Sposta la carta in cimitero e restituisce gli eventi `spell_cast`, gli eventi prodotti dal resolver e `spell_resolved`.
6. Se il resolver fallisce, ripristina lo snapshot precedente, compresi mana, zone, punti vita e log.

## Nota storica
Il passaggio di risoluzione immediata qui usato è un modello tecnico provvisorio per la sola classe Sorcery: non introduce una pila moderna. Prima di ampliare il supporto a Instant o ad altre finestre di timing, occorre verificare le procedure storiche di Alpha e rappresentare esplicitamente le relative finestre di risposta.
