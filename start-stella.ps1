# Convenience launcher for STELLA (Backend + Web Frontend)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "Starting STELLA Backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
Start-Sleep -Seconds 2
Write-Host "Starting STELLA Frontend on http://localhost:5173 ..." -ForegroundColor Magenta
Set-Location "$root\frontend"
npm run dev
