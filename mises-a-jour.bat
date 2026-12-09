@echo off
chcp 65001 >nul
title Mur photo - mises a jour
cd /d "%~dp0"
set "NODE=node"
if exist "%~dp0node.exe" set "NODE=%~dp0node.exe"
:menu
cls
echo.
"%NODE%" update.js --status
echo.
echo  1. Verifier et installer les mises a jour maintenant
echo  2. Revenir a la version precedente (en cas de probleme)
echo  3. Activer / desactiver les mises a jour automatiques (figer la version)
echo  4. Definir le depot GitHub (ex : pseudo/mur-photo)
echo  5. Quitter
echo.
set "c="
set /p c= Votre choix : 
if "%c%"=="1" ("%NODE%" update.js --check & pause & goto menu)
if "%c%"=="2" ("%NODE%" update.js --rollback & pause & goto menu)
if "%c%"=="3" ("%NODE%" update.js --toggle & pause & goto menu)
if "%c%"=="4" (set /p r= Depot GitHub : & call "%NODE%" update.js --repo "%r%" & pause & goto menu)
if "%c%"=="5" exit /b
goto menu
