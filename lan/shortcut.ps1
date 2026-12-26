# Makes the icon "Brieltje game server" on this Windows account's desktop (double-click lan\shortcut.cmd). Run it again
# at any time: it brings the icon and its launcher up to date and leaves the passwords and the players' data alone.
#
#   lan\shortcut.cmd            the icon, and this server's own copy of the game in %LOCALAPPDATA%\brieltje-lan\game
#   lan\shortcut.cmd -Build     builds the game too, so that the first double-click starts at once
#   lan\shortcut.cmd -Remove    takes the icon off the desktop again (the copy and the data stay)
#   lan\shortcut.cmd -Desktop <folder>   puts it somewhere else
param([switch]$Build, [switch]$Remove, [switch]$NoCopy, [string]$Desktop = [Environment]::GetFolderPath('Desktop'))
$ErrorActionPreference = 'Stop'
$own = Join-Path $env:LOCALAPPDATA 'brieltje-lan'
$link = Join-Path $Desktop 'Brieltje game server.lnk'

if ($Remove) {
  if (Test-Path $link) { Remove-Item -Force $link; Write-Host 'The icon is off the desktop.' } else { Write-Host 'There is no icon on the desktop.' }
  exit 0
}

# The launcher and the picture live outside the copy of the game: that copy changes with every version.
New-Item -ItemType Directory -Force $own | Out-Null
foreach ($f in 'launch.ps1', 'brieltje.ico') { Copy-Item -Force (Join-Path $PSScriptRoot $f) (Join-Path $own $f) }
$launcher = Join-Path $own 'launch.ps1'

if (-not $NoCopy) {
  # The repository this file is in, when it is one: then only what is newer comes over the internet.
  $from = ''
  $up = Split-Path $PSScriptRoot
  if (Test-Path (Join-Path $up '.git')) { $from = $up }
  & $launcher -Prepare -From $from -Build:$Build
  if ($LASTEXITCODE -ne 0) { Write-Host 'The icon is made all the same: its first start tries again.' }
}

$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$launcher`""
$s.WorkingDirectory = $own
$s.IconLocation = "$(Join-Path $own 'brieltje.ico'),0"
$s.Description = 'Starts the local Brieltje game server for a game night'
$s.Save()
Write-Host "The icon is made: $link"
