@echo off
cd /d "%~dp0"

echo Starting TalentFlow AI Backend (Port 8000)...
start "TalentFlow Backend (8000)" /D "%~dp0backend" cmd /k ".venv\Scripts\uvicorn.exe app.main:app --reload --port 8000"

echo Starting TalentFlow AI Frontend (Port 3000)...
start "TalentFlow Frontend (3000)" /D "%~dp0frontend" cmd /k "npm run dev"

timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"
