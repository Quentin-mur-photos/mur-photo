@echo off
chcp 65001 >nul
title Mur photo - mode Internet
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-internet.ps1"
echo.
pause
