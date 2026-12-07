@echo off
rem Liga a ponte do escritório e abre a página no navegador. Feche esta janela para desligar.
title Escritorio ao vivo (ponte local)
cd /d "%~dp0"
node ponte.mjs --abrir
pause
