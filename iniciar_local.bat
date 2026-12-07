@echo off
chcp 65001 >nul
title Datalytics Elis - Inicializador Localhost
echo ========================================================
echo   DATALYTICS ELIS - INICIANDO AMBIENTE LOCALHOST
echo ========================================================
echo.

REM 1. Inicia servidor dos slides do Pitch (porta 8090)
echo [1/3] Iniciando Pitch Executivo em http://localhost:8090/pitch/index.html ...
start "Datalytics - Pitch (8090)" cmd /k "cd /d "%~dp0" && python -m http.server 8090"

REM 2. Inicia Backend Python (porta 3001 - usa Supabase se houver .env, ou banco local SQLite automatico!)
echo [2/3] Iniciando API FastAPI na porta 3001...
start "Datalytics - API FastAPI (3001)" cmd /k "cd /d "%~dp0backend-python" && python -m uvicorn main:app --reload --port 3001"

REM 3. Inicia Frontend React/Vite (porta 5173)
echo [3/3] Iniciando Sistema Frontend em http://localhost:5173 ...
start "Datalytics - Frontend (5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

timeout /t 3 >nul
start "" "http://localhost:5173/login"
start "" "http://localhost:8090/pitch/index.html"

echo.
echo Pronto! Navegador aberto no Sistema (5173) e nos Slides (8090).
pause
