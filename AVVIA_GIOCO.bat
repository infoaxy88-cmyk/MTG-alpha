@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 o successivo non trovato. Installalo da https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules\vite (
  echo Installazione dipendenze del gioco...
  call npm install
  if errorlevel 1 (
    echo Installazione non riuscita.
    pause
    exit /b 1
  )
)
echo Avvio Magic Alpha. Apri l'indirizzo locale mostrato qui sotto.
call npm run dev -- --host 127.0.0.1
pause
