@echo off
chcp 65001 >nul
title Mur photo
cd /d "%~dp0"

rem Utilise node.exe place a cote de ce fichier (version portable), sinon Node.js installe
set "NODE=node"
if exist "%~dp0node.exe" set "NODE=%~dp0node.exe"

"%NODE%" --version >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js est introuvable : telechargement automatique...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0telecharger-node.ps1"
  if exist "%~dp0node.exe" set "NODE=%~dp0node.exe"
)
"%NODE%" --version >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Impossible d'obtenir Node.js. Telechargez "Windows Binary (.zip)" sur
  echo  https://nodejs.org/en/download , copiez node.exe dans ce dossier, puis relancez.
  echo.
  pause
  exit /b 1
)

if exist "%~dp0update.js" "%NODE%" "%~dp0update.js" --auto

start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3000/wall & start http://localhost:3000/admin"

rem Le serveur redemarre tout seul s'il s'arrete de facon imprevue (fermez cette fenetre pour quitter)
set /a RUNS=0
:run
set /a RUNS+=1
"%NODE%" server.js
if %RUNS% GEQ 12 (
  echo.
  echo  Le serveur n'arrete pas de s'arreter : verifiez le message ci-dessus.
  pause
  exit /b 1
)
echo.
echo  Le serveur s'est arrete. Redemarrage dans 3 secondes... (fermez la fenetre pour quitter)
ping -n 4 127.0.0.1 >nul
goto run
