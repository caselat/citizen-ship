# Windows only: makes a "Citizen Ship" shortcut on the Desktop and in the Start menu,
# so the app opens with a double-click, no PowerShell window. Run once from the project folder:
#
#   powershell -ExecutionPolicy Bypass -File scripts\make-shortcut.ps1
#
# The shortcut starts the app straight from this project folder (the same as "npm start").
# If you move or rename the folder, run this again. Needs "npm install" to have been run.

$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$electron = Join-Path $project 'node_modules\electron\dist\electron.exe'
$icon = Join-Path $project 'assets\icon.ico'
if (-not (Test-Path $electron)) { throw 'The app runtime is missing. Run "npm install" in the project folder first.' }

$shell = New-Object -ComObject WScript.Shell
$places = @(
    [Environment]::GetFolderPath('Desktop'),
    [Environment]::GetFolderPath('Programs')
)
foreach ($folder in $places) {
    $file = Join-Path $folder 'Citizen Ship.lnk'
    $link = $shell.CreateShortcut($file)
    $link.TargetPath = $electron
    $link.Arguments = '"' + $project + '"'
    $link.WorkingDirectory = $project
    $link.IconLocation = $icon + ',0'
    $link.Description = 'Citizen Ship'
    $link.Save()
    Write-Host ('Made ' + $file)
}
Write-Host ''
Write-Host 'Done. To pin it to the taskbar, right-click the Desktop shortcut, choose Show more options, then Pin to taskbar.'
