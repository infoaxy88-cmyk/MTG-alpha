# Changelog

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
