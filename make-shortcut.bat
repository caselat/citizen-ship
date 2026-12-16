@echo off
rem Makes a "Citizen Ship" shortcut on the Desktop that starts the app from this project folder,
rem with the app's icon. Right-click the shortcut and choose Pin to taskbar.
cd /d "%~dp0"
if not exist "%~dp0node_modules\electron\dist\electron.exe" (
  echo Electron is missing from node_modules. Run build-installer.bat once, or npm install, then try again.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop') + '\Citizen Ship.lnk');" ^
  "$s.TargetPath = '%~dp0node_modules\electron\dist\electron.exe';" ^
  "$s.Arguments = '.';" ^
  "$s.WorkingDirectory = '%~dp0'.TrimEnd('\');" ^
  "$s.IconLocation = '%~dp0assets\icon.ico,0';" ^
  "$s.Description = 'Citizen Ship (latest, from the project folder)';" ^
  "$s.Save()"
echo Made "Citizen Ship" on your Desktop. Right-click it and choose Pin to taskbar.
pause
