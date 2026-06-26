@echo off
setlocal
cd /d "%~dp0"

if "%~1"=="" (
  echo Usage: run_ozon_dom.bat SKU [more npm args]
  echo Example: run_ozon_dom.bat 2615072197 --dry-run
  exit /b 1
)

if not exist "node_modules\playwright" (
  echo Installing Node dependencies...
  npm install
  if errorlevel 1 exit /b 1
)

npm run ozon:collect -- %*
