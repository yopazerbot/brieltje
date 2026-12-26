# The icon "Brieltje game server" on the desktop runs this (Yoshi, 26 Dec 2026: "make it super easy to launch the local
# game server with a simple shortcut on this desktop"). lan/shortcut.ps1 makes the icon and puts a copy of this file in
# %LOCALAPPDATA%\brieltje-lan, beside the copy of the game that it keeps there.
#
# One double-click:
#   1. starts Docker Desktop when it isn't running, and waits for it;
#   2. brings its own copy of the game to the newest version on main, when there is internet (read only: it never sends
#      anything). No internet, or it fails: the version that is there already starts;
#   3. builds that version once, as an image of its own (brieltje-lan:<version>). A version that doesn't build or doesn't
#      start gives way to the last one that did;
#   4. runs lan/start.ps1, which opens the host page and the dashboard once the server answers.
# M in the first seconds shows the choices: stay on this version for the night, go back one, the admin password.
#
# The game runs in its container, but the scripts in lan/ run on Windows itself, as you, and say what the container may
# see. So whoever can put something on main would get this computer with it (supply chain). That is why a version whose
# lan/ is another one than you agreed to asks first; Enter, or nobody there, starts the last version that worked.
param(
  [switch]$Http,
  [ValidateRange(1024, 65535)][int]$Port = 8080,
  [ValidateRange(1024, 65535)][int]$MonitorPort = 3030,
  [int]$StopAfter = 0,
  [switch]$NoMonitor,
  [switch]$NoOpen,
  [switch]$NoUpdate,          # as if there were no internet for the update
  [ValidateSet('', 'stay', 'newest', 'previous')][string]$Version = '', # the choices of the menu, without it
  [switch]$Prepare,           # lan/shortcut.ps1: only make the copy (-From: a repository on this computer, so little is fetched)
  [string]$From = '',
  [switch]$Build              # with -Prepare: build the image too
)
$ErrorActionPreference = 'Stop'
$source = 'https://github.com/yopazerbot/brieltje.git' # public; only ever read
$own = Join-Path $env:LOCALAPPDATA 'brieltje-lan'
$game = Join-Path $own 'game'
$settingsFile = Join-Path $own 'launcher.json'
$log = Join-Path $own 'launch.log'
$interactive = -not [Console]::IsInputRedirected
$env:GIT_TERMINAL_PROMPT = '0' # a public repository: never a question about an account
$env:GCM_INTERACTIVE = 'never'

function Say([string]$text) { Write-Host $text }
function Warn([string]$text) { Write-Host $text -ForegroundColor Yellow }

# A program in the background of this window, its words to a file. Its exit code; -1 when it took longer than $seconds,
# -2 when it could not start. Dots while it runs, when asked.
function Invoke-Program([string]$exe, [string[]]$list, [int]$seconds, [string]$to, [bool]$dots = $false) {
  $quoted = $list | ForEach-Object { if ($_ -match '[\s]') { '"{0}"' -f $_ } else { $_ } }
  try { $p = Start-Process $exe -ArgumentList $quoted -NoNewWindow -PassThru -RedirectStandardOutput $to -RedirectStandardError "$to.err" } catch { return -2 }
  $null = $p.Handle # Windows PowerShell gives no exit code afterwards without this
  $until = (Get-Date).AddSeconds($seconds)
  $next = (Get-Date).AddSeconds(5)
  while (-not $p.WaitForExit(200)) {
    if ($dots -and (Get-Date) -ge $next) { Write-Host -NoNewline '.'; $next = (Get-Date).AddSeconds(5) }
    if ((Get-Date) -ge $until) { taskkill.exe /PID $p.Id /T /F *> $null; return -1 }
  }
  $p.WaitForExit()
  return $p.ExitCode
}

# --------------------------------------------------------------------------------------------- Docker

function Test-Docker { return (Invoke-Program 'docker' @('info') 15 (Join-Path $own 'docker-info.txt')) -eq 0 }

function Start-Docker {
  $docker = Get-Command docker -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $docker) { Warn 'Docker is not installed on this computer. Install Docker Desktop (docker.com), then try again.'; return $false }
  if (Test-Docker) { return $true }
  # ...\Docker\resources\bin\docker.exe: the program itself is two folders up.
  $app = Join-Path (Split-Path (Split-Path (Split-Path $docker.Source))) 'Docker Desktop.exe'
  if (-not (Test-Path $app)) { $app = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe' }
  if (-not (Test-Path $app)) { Warn 'Docker is not running, and Docker Desktop was not found. Start it yourself, then try again.'; return $false }
  Write-Host -NoNewline 'Docker is not running. Starting it (a minute or so)'
  Start-Process $app
  $until = (Get-Date).AddMinutes(5)
  while ((Get-Date) -lt $until) {
    Start-Sleep -Seconds 3
    Write-Host -NoNewline '.'
    if (Test-Docker) { Write-Host ' running.'; return $true }
  }
  Write-Host ''
  Warn 'Docker did not come up in five minutes. Look at its own window: it may ask something. Then try again.'
  return $false
}

# --------------------------------------------------------------------------------------------- the copy of the game

function Invoke-Git([string[]]$list, [int]$seconds = 120, [bool]$dots = $false) {
  # No stored account is ever used or asked for. Under 100 KB a second for 20 seconds: it gives up.
  $all = @('-C', $game, '-c', 'credential.helper=', '-c', 'http.lowSpeedLimit=100000', '-c', 'http.lowSpeedTime=20', '-c', 'advice.detachedHead=false') + $list
  return Invoke-Program 'git' $all $seconds $log $dots
}

# A version's full name, or '' when that name points nowhere.
function Get-Version([string]$name) {
  if ((Invoke-Git @('rev-parse', '--verify', '--quiet', "$name^{commit}")) -ne 0) { return '' }
  return "$(Get-Content $log -TotalCount 1)".Trim()
}

function Set-Version([string]$name, [string]$sha) { $null = Invoke-Git @('update-ref', $name, $sha) }

# "of 26 December, 11:40 (880ec091)"
function Format-Version([string]$sha) {
  if (-not $sha) { return '(none)' }
  $when = ''
  if ((Invoke-Git @('show', '-s', '--format=%ct', $sha)) -eq 0) {
    $when = [DateTimeOffset]::FromUnixTimeSeconds([long](Get-Content $log -TotalCount 1)).LocalDateTime.ToString('d MMMM, HH:mm', [Globalization.CultureInfo]::InvariantCulture) + ' '
  }
  return "of $when($($sha.Substring(0, 8)))"
}

# Whether the place the copy comes from answers: GitHub, or a folder on this computer (lan/test.ps1).
function Test-Source {
  if ((Invoke-Git @('config', 'remote.origin.url')) -ne 0) { return $false }
  $from = [uri]"$(Get-Content $log -TotalCount 1)".Trim()
  if ($from.IsFile) { return Test-Path $from.LocalPath }
  foreach ($try in 1, 2) {
    $t = New-Object Net.Sockets.TcpClient
    try { if ($t.ConnectAsync($from.Host, 443).Wait(4000) -and $t.Connected) { return $true } } catch {} finally { $t.Close() }
  }
  return $false
}

# The newest version on main, one commit deep, into refs/lan/newest. True when it could be asked.
function Get-Newest {
  if ((Invoke-Git @('fetch', '--depth', '1', '--no-tags', '--force', 'origin', '+refs/heads/main:refs/lan/newest') 1800 $true) -ne 0) { return $false }
  return $true
}

# The copy itself, once: only the folders this needs, and nothing of it can be sent back. From a repository on this
# computer when there is one (what that has of GitHub's main), so that only what is newer comes over the internet.
function New-Copy([string]$local) {
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Warn 'Git is not installed on this computer (git-scm.com). It brings the game here.'; return $false }
  Say 'Making a copy of the game for this server, once (about 1 GB on the disk).'
  New-Item -ItemType Directory -Force $game | Out-Null
  if ((Invoke-Git @('init', '--quiet')) -ne 0) { return $false }
  $null = Invoke-Git @('remote', 'add', 'origin', $source)
  $null = Invoke-Git @('config', 'remote.origin.url', $source)
  $null = Invoke-Git @('config', 'remote.origin.pushurl', 'read-only')
  $null = Invoke-Git @('config', 'core.autocrlf', 'false')
  $null = Invoke-Git @('sparse-checkout', 'set', '--no-cone', '/lan/', '/lan.cmd', '/web/')
  if ($local) {
    $uri = 'file:///' + ((Resolve-Path $local).Path -replace '\\', '/')
    foreach ($ref in 'refs/remotes/origin/main', 'refs/heads/main') {
      if ((Invoke-Git @('fetch', '--depth', '1', '--no-tags', '--force', $uri, "+${ref}:refs/lan/newest") 1800 $true) -eq 0) { break }
    }
    Write-Host ''
  }
  return $true
}

# --------------------------------------------------------------------------------------------- a version's image

function Get-ImageName([string]$sha) { return "brieltje-lan:$($sha.Substring(0, 12))" }

function Test-Image([string]$sha) {
  return (Invoke-Program 'docker' @('image', 'inspect', (Get-ImageName $sha)) 60 (Join-Path $own 'docker-info.txt')) -eq 0
}

# Puts the copy's files on $sha and makes sure its image is there. False when it can't be built.
function Use-Version([string]$sha) {
  if ((Invoke-Git @('checkout', '--force', '--detach', $sha) 600) -ne 0) { return $false }
  if (Test-Image $sha) { return $true }
  Write-Host -NoNewline 'Building this version, once (three to six minutes)'
  $code = Invoke-Program 'docker' @('build', '--progress', 'plain', '--tag', (Get-ImageName $sha), '--file', (Join-Path $game 'lan\Dockerfile'), (Join-Path $game 'web')) 3600 (Join-Path $own 'build.log') $true
  Write-Host ''
  return $code -eq 0
}

# Only this server's own images, and never the version that runs or the one before it.
function Remove-OldImages([string[]]$keep) {
  $names = $keep | Where-Object { $_ } | ForEach-Object { Get-ImageName $_ }
  if ((Invoke-Program 'docker' @('image', 'ls', '--format', '{{.Repository}}:{{.Tag}}', 'brieltje-lan') 60 $log) -ne 0) { return }
  foreach ($name in @(Get-Content $log)) {
    if ($name -match '^brieltje-lan:[0-9a-f]{12}$' -and $names -notcontains $name) { $null = Invoke-Program 'docker' @('image', 'rm', $name) 120 $log }
  }
}

# --------------------------------------------------------------------------------------------- the choices

function Read-Settings {
  $s = @{ stay = $false; agreed = @() } # agreed: the lan/ folders (git's name for what is in them) that may run here
  try {
    $j = Get-Content -Raw $settingsFile -ErrorAction Stop | ConvertFrom-Json
    $s.stay = [bool]$j.stay
    $s.agreed = @($j.agreed | Where-Object { $_ -match '^[0-9a-f]{40,64}$' })
  } catch {}
  return $s
}
function Save-Settings { @{ stay = $settings.stay; agreed = @($settings.agreed) } | ConvertTo-Json | Set-Content -Path $settingsFile -Encoding ASCII }

# What is in a version's lan/, as one name: any change in any file there gives another one. '' when it can't be told.
# Also '' when there is a second folder that Windows takes for the same one (LAN beside lan): its files would land on top
# of the ones that were agreed to.
function Get-ScriptsOf([string]$sha) {
  if ((Invoke-Git @('ls-tree', '--name-only', $sha)) -ne 0) { return '' }
  if (@(Get-Content $log | Where-Object { $_ -match '^"?lan\W*$' }).Count -ne 1) { return '' }
  if ((Invoke-Git @('rev-parse', '--verify', '--quiet', "${sha}:lan")) -ne 0) { return '' }
  return "$(Get-Content $log -TotalCount 1)".Trim()
}

function Add-Agreed([string]$sha) {
  $tree = Get-ScriptsOf $sha
  if ($tree -and $settings.agreed -notcontains $tree) { $settings.agreed = @($settings.agreed) + $tree; Save-Settings }
}

# Whether a version's own start scripts may run on this computer: the same as before, or a typed yes. Nobody there: no.
function Confirm-Scripts([string]$sha, [string]$good) {
  $tree = Get-ScriptsOf $sha
  if (-not $tree) { Warn "The start scripts of the version $(Format-Version $sha) can't be checked, so they don't run."; return $false }
  if ($settings.agreed -contains $tree) { return $true }
  $how = 'has start scripts you have not agreed to yet'
  if ($good -and (Invoke-Git @('diff', '--name-only', $good, $sha, '--', 'lan')) -eq 0) { $how = "changes the start scripts themselves (files changed in lan: $(@(Get-Content $log).Count))" }
  Warn "The version $(Format-Version $sha) $how. They run on this computer itself, outside Docker."
  if (-not $interactive) { return $false }
  Say 'What changed: https://github.com/yopazerbot/brieltje/commits/main/lan'
  if ((Read-Host 'Run them? Only say yes when you expected this change. [y/N]') -notmatch '^(y|j)') { return $false }
  Add-Agreed $sha
  return $true
}

# True when M is pressed within $seconds.
function Test-MenuKey([int]$seconds) {
  if (-not $interactive) { return $false }
  Write-Host "Starting. Press M now for choices (stay on this version, go back one, the admin password)."
  $until = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $until) {
    if ([Console]::KeyAvailable) { $k = [Console]::ReadKey($true); if ($k.Key -eq 'M') { return $true } }
    Start-Sleep -Milliseconds 100
  }
  return $false
}

function Show-Menu {
  while ($true) {
    $now = 'follows the newest version'
    if ($settings.stay) { $now = 'stays on one version' }
    Write-Host "`n  Now: $now. Last started: $(Format-Version (Get-Version 'refs/lan/good'))"
    Write-Host '  1  Start'
    if ($settings.stay) { Write-Host '  2  Follow the newest version again' } else { Write-Host '  2  Stay on this version until I change it back (for the night itself)' }
    $before = Get-Version 'refs/lan/previous'
    if ($before) { Write-Host "  3  Go back to the version before it: $(Format-Version $before)" }
    Write-Host '  4  Change the admin password'
    Write-Host '  5  Throw the kept admin password away'
    Write-Host '  6  Start without the dashboards, this time'
    switch (Read-Host '  Number (Enter for 1)') {
      '' { return }
      '1' { return }
      '2' { if ($settings.stay) { Select-Version 'newest' } else { Select-Version 'stay' } }
      '3' { if ($before) { Select-Version 'previous' } }
      '4' { $script:startWith.NewPassword = $true; return }
      '5' { $script:startWith.ForgetPassword = $true; return }
      '6' { $script:NoMonitor = $true; return }
    }
  }
}

function Select-Version([string]$what) {
  $good = Get-Version 'refs/lan/good'
  switch ($what) {
    'stay' {
      $settings.stay = $true
      Say "From now on it stays on the version $(Format-Version $good), also when there is a newer one."
    }
    'newest' {
      $settings.stay = $false
      $null = Invoke-Git @('update-ref', '-d', 'refs/lan/failed')
      Say 'From now on it takes the newest version at every start.'
    }
    'previous' {
      $before = Get-Version 'refs/lan/previous'
      if (-not $before) { Warn 'There is no version before this one here.'; return }
      Set-Version 'refs/lan/previous' $good
      Set-Version 'refs/lan/good' $before
      $settings.stay = $true
      Say "Back to the version $(Format-Version $before). It stays there until you choose the newest again."
    }
  }
  Save-Settings
}

# --------------------------------------------------------------------------------------------- one start

# Runs lan/start.ps1 of the version the copy is on. 0 when the server answered (and was stopped by hand).
function Start-Server([string]$sha) {
  $start = Join-Path $game 'lan\start.ps1'
  $with = @{ Image = (Get-ImageName $sha); MonitorPort = $MonitorPort; Open = -not $NoOpen; Monitor = -not $NoMonitor; StopAfter = $StopAfter } + $script:startWith
  if ($Http) { $with.Http = $true; $with.Port = $Port }
  $script:answered = $false
  $with.OnReady = {
    # It works: this is the version to come back to, and the one before it stays at hand.
    $script:answered = $true
    $good = Get-Version 'refs/lan/good'
    if ($good -ne $sha) {
      if ($good) { Set-Version 'refs/lan/previous' $good }
      Set-Version 'refs/lan/good' $sha
    }
    Remove-OldImages @($sha, (Get-Version 'refs/lan/previous'))
    # This file and the icon's picture follow the game.
    foreach ($f in 'launch.ps1', 'brieltje.ico') {
      $new = Join-Path $game "lan\$f"
      if ((Test-Path $new) -and $sha -eq (Get-Version 'refs/lan/newest')) { Copy-Item -Force $new (Join-Path $own $f) }
    }
  }
  # An older version may not know every option.
  $known = (Get-Command $start).Parameters
  foreach ($k in @($with.Keys)) { if (-not $known.ContainsKey($k)) { $with.Remove($k) } }
  $global:LASTEXITCODE = 0
  & $start @with | Out-Host
  $script:startWith = @{} # a new password is asked for once
  if ($script:answered) { return 0 }
  return [Math]::Max(1, $LASTEXITCODE)
}

function Start-Launcher {
  Write-Host "`nBrieltje game server`n" -ForegroundColor Yellow
  if ($Version) { Select-Version $Version }
  if (Test-MenuKey 3) { Show-Menu }
  if (-not (Start-Docker)) { return }
  if (-not (Test-Path (Join-Path $game '.git')) -and -not (New-Copy '')) { Warn "The copy of the game could not be made. Why: $log.err"; return }

  $good = Get-Version 'refs/lan/good'
  $online = $false
  if ($settings.stay -and $good) {
    Say "Staying on the version $(Format-Version $good), as you chose."
  } else {
    if (-not $NoUpdate) { $online = Test-Source }
    if ($online) {
      Write-Host -NoNewline 'Looking for the newest version'
      if (Get-Newest) { Write-Host '.' } else { Write-Host ''; Warn 'The newest version could not be fetched. Starting the one that is here.' }
    } else { Say 'No internet for an update: starting the version that is here.' }
  }

  # What to start: the newest, unless it is known not to start, or this stays where it is.
  $want = $good
  if (-not $settings.stay -or -not $good) {
    $newest = Get-Version 'refs/lan/newest'
    if ($newest -and $newest -eq (Get-Version 'refs/lan/failed') -and $good) {
      Warn "The newest version $(Format-Version $newest) did not start before. Starting the last one that did. (M at the start, then 2 twice, tries it again.)"
    } elseif ($newest) { $want = $newest }
  }
  if (-not $want) { Warn 'There is no version of the game here yet, and no internet to fetch one. Connect this computer once, then try again.'; return }

  if (-not (Confirm-Scripts $want $good)) {
    if (-not $good -or $good -eq $want -or -not (Confirm-Scripts $good '')) { Warn 'Nothing was started. Make the icon again (lan\shortcut.cmd), or start it yourself and answer y.'; return }
    Say 'Starting the last version that worked.'
    $want = $good
  }
  Say "Version $(Format-Version $want)"
  $code = 3
  if (Use-Version $want) { $code = Start-Server $want } else { Warn "This version could not be built. Why: $(Join-Path $own 'build.log.err')" }
  if ($code -eq 3 -and $good -and $good -ne $want) {
    # Without internet a build can fail for that alone: then it isn't the version's fault.
    if ($online) { Set-Version 'refs/lan/failed' $want }
    Warn "`nStarting the last version that worked instead: $(Format-Version $good)"
    if ((Confirm-Scripts $good '') -and (Use-Version $good)) { $null = Start-Server $good } else { Warn 'That one could not be prepared either. See the folder %LOCALAPPDATA%\brieltje-lan.' }
  }
}

New-Item -ItemType Directory -Force $own | Out-Null
$settings = Read-Settings
$script:startWith = @{}
$script:answered = $false

if ($Prepare) {
  if (-not (Test-Path (Join-Path $game '.git')) -and -not (New-Copy $From)) { Warn "The copy of the game could not be made. Why: $log.err"; exit 1 }
  if (-not $NoUpdate -and (Test-Source)) {
    Write-Host -NoNewline 'Bringing it to the newest version'
    if (Get-Newest) { Write-Host '.' } else { Write-Host ''; Warn "That did not work. Why: $log.err" }
  }
  $sha = Get-Version 'refs/lan/newest'
  if (-not $sha) { Warn 'No version of the game could be fetched.'; exit 1 }
  if ((Invoke-Git @('checkout', '--force', '--detach', $sha) 600) -ne 0) { Warn "The files could not be written. Why: $log.err"; exit 1 }
  Add-Agreed $sha # a person makes the icon, and agrees with that to the scripts that come with it
  Say "The copy is on the version $(Format-Version $sha), in $game"
  if ($Build -and -not ((Start-Docker) -and (Use-Version $sha))) { Warn "It could not be built. Why: $(Join-Path $own 'build.log.err')"; exit 1 }
  exit 0
}

# One at a time: a second start would stop the first one's front door.
$id = -join ([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($own.ToLowerInvariant()))[0..7] | ForEach-Object { $_.ToString('x2') })
$one = New-Object Threading.Mutex($false, "Local\brieltje-lan-$id")
$mine = $false
try { $mine = $one.WaitOne(0) } catch [Threading.AbandonedMutexException] { $mine = $true }
try {
  try { $Host.UI.RawUI.WindowTitle = 'Brieltje game server' } catch {}
  if ($mine) { Start-Launcher } else { Warn 'The game server already runs in another window. Look for "Brieltje game server" in the taskbar.' }
} catch {
  Warn "`nSomething went wrong: $($_.Exception.Message)"
} finally {
  if ($mine) { $one.ReleaseMutex() }
  $one.Dispose()
}
if ($interactive) { $null = Read-Host "`nPress Enter to close this window" }
