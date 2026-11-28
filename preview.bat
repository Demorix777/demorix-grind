@echo off
chcp 65001 >nul
rem Предпросмотр сайта: http://localhost:8765/
setlocal
cd /d "%~dp0"
start "" http://localhost:8765/
python -m http.server 8765
