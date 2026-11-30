@echo off
cd /d "%~dp0"

echo Starting TalentFlow AI Backend (Port 8001)...
start "TalentFlow Backend (8001)" /D "%~dp0backend" cmd /k ".venv\Scripts\uvicorn.exe app.main:app --reload --port 8001"

echo Starting TalentFlow AI Frontend (Port 3000)...
start "TalentFlow Frontend (3000)" /D "%~dp0frontend" cmd /k "npm run dev"

timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"
