# Windows only: makes "Citizen Ship.exe", the app as its own program with its own name and icon,
# plus shortcuts on the Desktop and in the Start menu. Run once from the project folder, online:
#
#   powershell -ExecutionPolicy Bypass -File scripts\make-windows-app.ps1
#
# How it works: the app runtime (Electron) is copied to
#   %LOCALAPPDATA%\Programs\Citizen Ship
# and renamed "Citizen Ship.exe", with the Citizen Ship icon and name written into it.
# Its "app" folder is a link back to this project folder, so the program always runs the
# files here. Changes to the project need no rebuild. Saved data is unchanged (it lives in
# AppData\Roaming\citizen-ship either way).
#
# Run again after moving or renaming this project folder, or after "npm install" updates Electron.

$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$runtime = Join-Path $project 'node_modules\electron\dist'
$icon = Join-Path $project 'assets\icon.ico'
$target = Join-Path $env:LOCALAPPDATA 'Programs\Citizen Ship'
$exe = Join-Path $target 'Citizen Ship.exe'

if (-not (Test-Path (Join-Path $runtime 'electron.exe'))) { throw 'The app runtime is missing. Run "npm install" in the project folder first.' }
if (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) { throw 'Citizen Ship is open. Close it and run this again.' }

# 1. A fresh copy of the runtime, renamed.
if (Test-Path $target) {
    # Remove the link to the project first, on its own (rmdir removes a link, never what it
    # points at), and stop if it is still there, so the delete below can never reach the project.
    $oldLink = Join-Path $target 'resources\app'
    if (Test-Path $oldLink) { & cmd.exe /c ('rmdir "' + $oldLink + '"') | Out-Null }
    if (Test-Path $oldLink) { throw ('Could not remove the old link at ' + $oldLink + '. Nothing else was changed.') }
    Remove-Item -Recurse -Force $target
}
Write-Host 'Copying the app runtime...'
Copy-Item -Recurse $runtime $target
Rename-Item (Join-Path $target 'electron.exe') 'Citizen Ship.exe'
$defaultApp = Join-Path $target 'resources\default_app.asar'
if (Test-Path $defaultApp) { Remove-Item -Force $defaultApp }

# 2. The program's "app" folder points at this project folder.
New-Item -ItemType Junction -Path (Join-Path $target 'resources\app') -Target $project | Out-Null

# 3. Icon and name inside the program, so Windows shows Citizen Ship, not Electron.
#    rcedit is a small tool used only here; --no-save keeps it out of package.json.
$rcedit = Join-Path $project 'node_modules\rcedit\bin\rcedit-x64.exe'
if (-not (Test-Path $rcedit)) {
    Write-Host 'Downloading the icon tool (rcedit)...'
    Push-Location $project
    try { & cmd.exe /c 'npm install --no-save rcedit@4' | Out-Null } finally { Pop-Location }
}
if (-not (Test-Path $rcedit)) { throw 'Could not get the icon tool (rcedit). Check the internet connection and run this again.' }
& $rcedit $exe --set-icon $icon `
    --set-version-string 'FileDescription' 'Citizen Ship' `
    --set-version-string 'ProductName' 'Citizen Ship' `
    --set-version-string 'CompanyName' 'Citizen Ship' `
    --set-version-string 'OriginalFilename' 'Citizen Ship.exe' `
    --set-version-string 'InternalName' 'Citizen Ship'
if ($LASTEXITCODE -ne 0) { throw 'The icon tool could not write the icon into Citizen Ship.exe.' }

# 4. Shortcuts. Older ones from make-shortcut.ps1 are replaced.
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
    $file = Join-Path $folder 'Citizen Ship.lnk'
    if (Test-Path $file) { Remove-Item -Force $file }
    $link = $shell.CreateShortcut($file)
    $link.TargetPath = $exe
    $link.WorkingDirectory = $project
    $link.IconLocation = $exe + ',0'
    $link.Description = 'Citizen Ship'
    $link.Save()
    Write-Host ('Made ' + $file)
}

Write-Host ''
Write-Host ('Done. Citizen Ship is in ' + $target)
Write-Host 'If the Desktop icon still looks like the old one, that is the Windows icon cache. It catches up after a restart.'
Write-Host 'To pin it, open Citizen Ship, then right-click its taskbar button and choose Pin to taskbar.'
