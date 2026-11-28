@echo off
rem Локальное обновление данных. Ключ Steam читается из .secrets\steam_key.txt
rem (папка в .gitignore). На GitHub это делает workflow, там ключ в Secrets.
setlocal
cd /d "%~dp0"

if not exist ".secrets\steam_key.txt" (
  echo Не найден .secrets\steam_key.txt
  echo Создай папку .secrets и положи в файл steam_key.txt сам ключ одной строкой.
  pause
  exit /b 1
)

set /p STEAM_API_KEY=<.secrets\steam_key.txt
python tools\fetch_data.py %*
echo.
pause
