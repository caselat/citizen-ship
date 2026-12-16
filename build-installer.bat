@echo off
rem Builds Citizen Ship for sharing: Citizen-Ship.exe (runs on its own) and Citizen-Ship-Setup.exe (installer).
rem Double-click it. When it finishes, the dist folder opens with both in it.
cd /d "%~dp0"
echo Building Citizen Ship. The first time takes a few minutes.
echo.
call npm install --no-audit --no-fund || goto failed
call npm run dist || goto failed
echo.
echo Done. Citizen-Ship.exe and Citizen-Ship-Setup.exe are in the dist folder.
start "" "%~dp0dist"
pause
exit /b 0

:failed
echo.
echo The build failed. Copy the text above and send it to Claude.
pause
exit /b 1
