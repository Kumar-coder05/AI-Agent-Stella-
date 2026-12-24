@echo off
title STELLA Launcher
set "ROOT=%~dp0"

echo Starting STELLA Backend (http://127.0.0.1:8000)...
start "STELLA Backend" cmd /k "cd /d "%ROOT%backend" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

timeout /t 2 /nobreak >nul

echo Starting STELLA Frontend (http://localhost:5173)...
start "STELLA Frontend" cmd /k "cd /d "%ROOT%frontend" && npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"
