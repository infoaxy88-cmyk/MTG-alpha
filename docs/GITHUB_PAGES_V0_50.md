# GitHub Pages — v0.50

## Architettura

Il progetto viene distribuito come sito statico. Vite compila HTML, CSS, JavaScript e il catalogo JSON locale in `dist/`; GitHub Actions carica questa cartella come artifact Pages e la pubblica. Il motore continua a girare interamente nel browser.

La configurazione `base: "./"` in `vite.config.js` mantiene relativi i percorsi degli asset, così il gioco funziona anche nel classico URL di progetto `https://utente.github.io/repository/`.

## Attivazione

1. Caricare il contenuto del progetto in un repository GitHub, includendo `.github/workflows/deploy-pages.yml`.
2. Impostare il branch predefinito su `main` (oppure `master`).
3. In **Settings → Pages**, scegliere **GitHub Actions** come sorgente di pubblicazione.
4. Eseguire un push sul branch oppure avviare manualmente il workflow dalla scheda **Actions**.
5. Aprire l'URL mostrato dal job di deploy.

## Aggiornamenti

Ogni push su `main` o `master` avvia automaticamente installazione dipendenze, build Vite e deploy. Il workflow può anche essere avviato manualmente.

## Limiti

- Nessun backend o database remoto.
- `localStorage` conserva i progressi soltanto nel browser/dispositivo utilizzato.
- Non sono previsti account, sincronizzazione cloud o backup automatico.
- `lab.html` viene incluso nella build come pagina sperimentale separata.
