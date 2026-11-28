@echo off
chcp 65001 >nul
rem Обновление данных с этого ПК: Steam + PSN, затем коммит и пуш в GitHub.
rem Ключ Steam читается из .secrets\steam_key.txt (папка в .gitignore).
rem Локальный запуск нужен именно для PSN: psnprofiles блокирует IP GitHub Actions.
setlocal
cd /d "%~dp0"

if not exist ".secrets\steam_key.txt" (
  echo Не найден .secrets\steam_key.txt
  echo Создай папку .secrets и положи в файл steam_key.txt сам ключ одной строкой.
  pause
  exit /b 1
)

set /p STEAM_API_KEY=<.secrets\steam_key.txt
echo.
python tools\fetch_data.py %*
echo.

git add data
git diff --cached --quiet
if %errorlevel%==0 (
  echo Данные не изменились — пушить нечего.
  pause
  exit /b 0
)

git -c user.name="Daniil" -c user.email="demorix777@users.noreply.github.com" commit -m "data: обновление с ПК"
git push
echo.
echo Готово. GitHub Pages пересоберётся за минуту.
pause
