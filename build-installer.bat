@echo off
rem Builds the Citizen Ship installer for sending to friends.
rem Double-click it. When it finishes, the dist folder opens with Citizen-Ship-Setup-<version>.exe in it.
cd /d "%~dp0"
echo Building the Citizen Ship installer. The first time takes a few minutes.
echo.
call npm install --no-audit --no-fund || goto failed
call npm run dist || goto failed
echo.
echo Done. The installer is in the dist folder.
start "" "%~dp0dist"
pause
exit /b 0

:failed
echo.
echo The build failed. Copy the text above and send it to Claude.
pause
exit /b 1
