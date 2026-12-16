@echo off
rem Starts Citizen Ship straight from this project folder: the newest version, for testing.
rem Close the installed Citizen Ship first. Both use the same saved jobs and settings.
cd /d "%~dp0"
start "" /min cmd /c "npx electron ."
