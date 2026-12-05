@echo off
cd /d "%~dp0"
set PATH=C:\Program Files\nodejs;%PATH%
start "" http://localhost:5173/
"C:\Program Files\nodejs\npx.cmd" vite --port 5173 --host
pause
