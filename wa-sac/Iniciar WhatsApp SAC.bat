@echo off
chcp 65001 >nul
title WhatsApp do SAC
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js (versao 20 ou mais) em https://nodejs.org e abra este arquivo de novo.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Preparando o programa pela primeira vez...
  call npm install --omit=dev
)
if not exist .env if not exist ..\.env (
  echo Falta o arquivo .env com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nesta pasta.
  pause
  exit /b 1
)
echo.
echo WhatsApp do SAC ligado. Deixe esta janela aberta.
echo No Jarvis: Feedback de Faltas - Visao geral - Conectar pelo QR code.
echo.
node server.js
pause
