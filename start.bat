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
  echo  Node.js est introuvable.
  echo  Solution sans installation : telechargez "Windows Binary (.zip)" sur
  echo  https://nodejs.org/en/download , ouvrez le zip et copiez node.exe
  echo  dans ce dossier, a cote de start.bat. Puis relancez.
  echo.
  pause
  exit /b 1
)

if exist "%~dp0update.js" "%NODE%" "%~dp0update.js" --auto

start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3000/wall & start http://localhost:3000/admin"

"%NODE%" server.js
echo.
echo  Le serveur s'est arrete.
pause
