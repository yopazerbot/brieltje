# A LAN night on this computer (lan.cmd runs this; lan/compose.yaml, lan/Dockerfile, lan/Caddyfile, lan/network.ps1).
# Finds the network the players are on, fixes what in Windows would keep them out, takes the admin password (asked once,
# not shown, kept encrypted for this Windows account when you say so), starts the game's container and Caddy in front of
# it, and shows the address players type. While it runs it keeps an eye on the network: a new address (another network, a
# new lease) moves the name along, and it keeps this computer awake. Enter twice stops it. Tonight's data stays in a
# Docker volume. The icon on the desktop (lan/shortcut.ps1, lan/launch.ps1) runs this too.
#
#   lan.cmd                          https://lan.brieltje.be: a certificate from Let's Encrypt, the name in Cloudflare
#   lan.cmd -Address 192.168.1.10    the address the name points at, instead of the one it picks
#   lan.cmd -Domain spel.brieltje.be another name under brieltje.be
#   lan.cmd -NewToken                type the Cloudflare token again
#   lan.cmd -Staging                 Let's Encrypt's test service (browsers don't trust it: only for trying out)
#   lan.cmd -Http [-Port 8090]       plain http on this computer's address: no name, no certificate
#   lan.cmd -NewPassword             ask for the admin password again, and keep the new one
#   lan.cmd -ForgetPassword          throw the kept admin password away, then ask for one
#   lan.cmd -Open                    open the host page (and the dashboard) in the browser once the server answers
#   lan.cmd -Image brieltje-lan:x    start an image that is there already: nothing is built or fetched (lan/launch.ps1)
#   lan.cmd -StopAfter 30            stop by itself after so many minutes (a test run)
#   lan.cmd -Monitor [-MonitorPort 3030]  also Prometheus and Grafana: the server's dashboards at http://localhost:3030,
#                                    on this computer only (lan/monitor/README.md)
#
# Without internet it uses the certificate it has; without one either, it offers plain http (never by itself).
# A test run beside a real one: COMPOSE_PROJECT_NAME (its own containers and volumes), LAN_GAME_PORT (the game's port),
# LOCALAPPDATA (its own passwords and logs) and LAN_CADDY (a Caddy that is built already).
param(
  [string]$Domain = 'lan.brieltje.be',
  [string]$Address = '',
  [switch]$Http,
  [int]$Port = 8080,
  [switch]$NewToken,
  [switch]$Staging,
  [int]$StopAfter = 0,
  [switch]$Monitor,
  [ValidateRange(1024, 65535)][int]$MonitorPort = 3030,
  [switch]$NewPassword,
  [switch]$ForgetPassword,
  [switch]$Open,
  [string]$Image = '',
  [scriptblock]$OnReady = $null # lan/launch.ps1: run once the server answers
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
. (Join-Path $PSScriptRoot 'network.ps1')
. (Join-Path $PSScriptRoot 'screen.ps1')
. (Join-Path $PSScriptRoot 'ready.ps1')
if ($Monitor) { . (Join-Path $PSScriptRoot 'pc.ps1') }
$compose = Join-Path $PSScriptRoot 'compose.yaml'
$gamePort = 18080 # the game's own port, open to this computer only (compose.yaml); players come in through Caddy
if ($env:LAN_GAME_PORT -match '^\d{4,5}$') { $gamePort = [int]$env:LAN_GAME_PORT }
# Caddy with its Cloudflare add-on, built from these versions in Docker on the first start and kept in $own (outside
# the repository). Go checks every module it fetches against its public checksum database.
$caddyVersion = '2.11.9'
$cloudflareVersion = '0.2.4'
$builder = 'caddy:2.11.9-builder@sha256:1b828679ae08622c534d8e83ed80c6c25d343202f0586fe3b52d8e0ce33413b9'
$own = Join-Path $env:LOCALAPPDATA 'brieltje-lan'
$arch = 'amd64'
if ($env:PROCESSOR_IDENTIFIER -match '^ARM') { $arch = 'arm64' } # e.g. "ARMv8 (64-bit) Family 8 ..."
$caddy = Join-Path $own "caddy-$caddyVersion-cloudflare-$cloudflareVersion-$arch.exe"
if ($env:LAN_CADDY -and (Test-Path $env:LAN_CADDY)) { $caddy = $env:LAN_CADDY }
$tokenFile = Join-Path $own 'cloudflare-token.dpapi'
$passwordFile = Join-Path $own 'admin-password.dpapi'
$pausedFile = Join-Path $own 'paused-service.txt'
$script:paused = $false
$caddyData = Join-Path $own 'caddy'
$caddyLog = Join-Path $own 'caddy.log'
$monitorLog = Join-Path $own 'monitor.log'
$pcFolder = Join-Path $own 'pc' # this PC's own numbers for Prometheus (pc.ps1), one file; Caddy serves it on 127.0.0.1
$dashboard = "http://localhost:$MonitorPort/d/brieltje-game-night?kiosk"
$interactive = -not [Console]::IsInputRedirected
$line = '-' * 64

function Get-Plain([Security.SecureString]$s) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

# The admin password: kept encrypted for this Windows account on this computer (DPAPI, as the Cloudflare token), so a
# start needs nobody at the keyboard. $null when none is kept or this account can't read it (another account, a reset).
function Get-KeptPassword {
  if (-not (Test-Path $passwordFile)) { return $null }
  try {
    $kept = Get-Content $passwordFile | ConvertTo-SecureString -ErrorAction Stop
    if ($kept.Length -ge 8) { return $kept }
  } catch {}
  return $null
}

# Asked twice: nothing shows while typing, and a typing mistake would be kept for weeks.
function Read-NewPassword {
  Write-Host "`nThe admin password: you log in with it as admin on the host page. Take another one than on brieltje.be."
  while ($true) {
    $first = Read-Host -AsSecureString 'The admin password (at least 8 characters, not shown)'
    if ($first.Length -lt 8) { Write-Host 'Too short. Try again.'; continue }
    $second = Read-Host -AsSecureString 'The same again'
    if ((Get-Plain $first) -cne (Get-Plain $second)) { Write-Host 'Those two were not the same. Try again.'; continue }
    break
  }
  $keep = Read-Host 'Keep it for the next start, encrypted for this Windows account? [Y/n]'
  if (-not $keep -or $keep -match '^(y|j)') {
    $first | ConvertFrom-SecureString | Set-Content -Path $passwordFile -Encoding ASCII
    Write-Host 'Kept. To change it or throw it away: press M when the icon starts (or lan.cmd -NewPassword, -ForgetPassword).'
  } elseif (Test-Path $passwordFile) {
    Remove-Item -Force $passwordFile
    Write-Host 'Not kept, and the old one is thrown away.'
  }
  return $first
}

# The game's container, over https (secure cookies) or plain http. The password reaches only the container.
function Start-Game([bool]$overHttp) {
  $env:ADMIN_PASSWORD = Get-Plain $script:password
  $env:LAN_GAME_PORT = "$gamePort"
  if ($overHttp) { $env:LAN_NODE_ENV = '' } else { $env:LAN_NODE_ENV = 'production' }
  $env:LAN_METRICS_PORT = ''
  if ($Monitor) { $env:LAN_METRICS_PORT = '9464'; $env:LAN_GRAFANA_PORT = "$MonitorPort" }
  $how = @('--build')
  $words = 'auto'
  if ($script:Image) { $env:LAN_IMAGE = $script:Image; $how = @('--no-build', '--pull', 'never'); $words = 'quiet' }
  try {
    # Only the game: the dashboards come after it, on their own (Start-Monitor).
    docker compose --progress $words -f $compose up @how --detach --wait game
    return $LASTEXITCODE -eq 0
  } finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
  }
}

# -Monitor: Prometheus and Grafana (compose.yaml, the profile `monitor`), in a process of their own once the game
# answers. The game, the players' address and the host page never wait for them, and never fail with them.
function Start-Monitor {
  $env:ADMIN_PASSWORD = Get-Plain $script:password
  $pull = 'missing'
  if (-not $online) { $pull = 'never' } # their images are on this computer after the first time
  try {
    $p = Start-Process docker -NoNewWindow -PassThru -RedirectStandardOutput "$monitorLog.out" -RedirectStandardError $monitorLog -ArgumentList @(
      'compose', '-f', "`"$compose`"", '--profile', 'monitor', 'up', '--pull', $pull, '--detach', '--wait', '--wait-timeout', '180', 'prometheus', 'grafana')
    $null = $p.Handle # Windows PowerShell gives no exit code afterwards without this
    return $p
  } catch { return $null } finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
  }
}

# Once those two are up: Grafana's admin takes the same password as the game's (its first start took it from the
# environment; later starts keep the old one in their volume). Handed over on stdin, never on a command line, in a file
# or on the screen. Then the dashboard opens. One line when it didn't work; the game goes on either way.
function Complete-Monitor($proc) {
  if (-not $proc -or $proc.ExitCode -ne 0) {
    Write-Host "$(Get-Date -Format HH:mm) The dashboards did not start. The game does not need them. (Why: $monitorLog)"
    return
  }
  $env:ADMIN_PASSWORD = Get-Plain $script:password
  $OutputEncoding = [Text.UTF8Encoding]::new($false)
  $ErrorActionPreference = 'Continue' # its chatter on stderr is no error (Windows PowerShell would make it one)
  try {
    $env:ADMIN_PASSWORD | docker compose -f $compose --profile monitor exec -T grafana grafana cli admin reset-admin-password --password-from-stdin *> $null
    if ($LASTEXITCODE -ne 0) { Write-Host 'Grafana kept its old admin password (setting this one did not work).' }
  } finally { Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue }
  Write-Host "$(Get-Date -Format HH:mm) The dashboards are up: $dashboard  (this computer only; admin, the same password)"
  if ($Open) { Start-Process $dashboard }
}

# Stops the game and the dashboards. Compose reads the whole file for that too, and refuses it without a password: any
# word will do, nothing starts with it.
function Stop-Game {
  $env:ADMIN_PASSWORD = 'only-to-stop'
  $ErrorActionPreference = 'Continue'
  try {
    docker compose --progress quiet -f $compose --profile monitor stop
    return $LASTEXITCODE -eq 0
  } finally { Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue }
}

# The server takes back the last evening it kept, however old: after a crash that is what you want, but a rehearsal's
# points would stand on the night's scoreboard too. So one line says it, with how to clear it.
function Show-OldEvening {
  $env:ADMIN_PASSWORD = 'only-to-look'
  $ErrorActionPreference = 'Continue'
  try { $said = @(docker compose -f $compose logs --no-color --no-log-prefix --since 10m game 2>$null | Where-Object { $_ -match '"host_evening_restored"' })[-1] }
  finally { Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue }
  if ("$said" -match '"players":(\d+),"games":(\d+)' -and ([int]$Matches[1] + [int]$Matches[2]) -gt 0) {
    Write-Host "An earlier evening's teams and points are back (players with points: $($Matches[1]), games: $($Matches[2])). A clean start: `"Start a new evening`" on the host page." -ForegroundColor Yellow
  }
}

# Caddy on Windows itself: it sees each player's own address (Docker Desktop would show the game one for all).
function Start-Caddy([bool]$overHttp) {
  $env:LAN_CADDY_DATA = $caddyData -replace '\\', '/'
  # This PC's own numbers, only with the dashboards and only when nothing else has their port: Caddy would not start at
  # all otherwise, and the game never waits for a dashboard.
  Remove-Item Env:LAN_PC_SITE -ErrorAction SilentlyContinue
  if ($Monitor) {
    $other = @(Get-PortUsers @(9182) $caddy | Where-Object { -not $_.Ours })[0]
    if ($other) { Write-Host "Port 9182 is used by $($other.Name): the dashboards go without this computer's own numbers." -ForegroundColor Yellow }
    else { $env:LAN_PC_DIR = $pcFolder -replace '\\', '/'; $env:LAN_PC_SITE = "$PSScriptRoot/monitor/pc.caddy" -replace '\\', '/' }
  }
  $env:LAN_GAME_PORT = "$gamePort"
  if ($overHttp) {
    $env:LAN_PORT = "$Port"
    $config = Join-Path $PSScriptRoot 'Caddyfile.http'
  } else {
    $env:LAN_DOMAIN = $Domain
    $env:CF_API_TOKEN = Get-Plain $script:token
    if ($Staging) { $env:LAN_ACME_CA = 'https://acme-staging-v02.api.letsencrypt.org/directory' }
    $config = Join-Path $PSScriptRoot 'Caddyfile'
  }
  try {
    return Start-Process -FilePath $caddy -ArgumentList @('run', '--config', "`"$config`"", '--adapter', 'caddyfile') `
      -NoNewWindow -PassThru -RedirectStandardError $caddyLog -RedirectStandardOutput "$caddyLog.out"
  } finally {
    Remove-Item Env:CF_API_TOKEN -ErrorAction SilentlyContinue # only Caddy keeps it
  }
}

# Waits until Caddy answers on this computer's own address on the network, not only inside it. True when it does.
function Wait-Caddy($proc, [bool]$overHttp, [int]$seconds) {
  if ($overHttp) { $url = "http://$($net.Address):$Port/"; $resolve = @() }
  else { $url = "https://$Domain/"; $resolve = @('--resolve', "${Domain}:443:$($net.Address)") }
  $insecure = @()
  if ($Staging) { $insecure = @('-k') }
  $deadline = (Get-Date).AddSeconds($seconds)
  do {
    Start-Sleep -Seconds 2
    Write-Host -NoNewline '.'
    if ($proc.HasExited) { break }
    $code = & curl.exe -s --ssl-no-revoke -o NUL -w '%{http_code}' --max-time 5 @resolve @insecure $url
    if ($code -eq '200') { Write-Host ''; return $true }
    # A refused token won't come right by waiting (other failures may: Caddy tries again).
    if (-not $overHttp -and "$(Get-CertificateTrouble $caddyLog)" -match 'refused') { break }
  } while ((Get-Date) -lt $deadline)
  Write-Host ''
  return $false
}

# Plain http only on a typed yes: the admin's and players' passwords then cross the network unencrypted.
# Without a person at the keyboard: no.
function Confirm-Http([string]$why) {
  Write-Host "`n$why"
  Write-Host 'Plain http works, but passwords (yours as admin, and players'' accounts) then cross the network unencrypted.'
  if (-not $interactive) { Write-Host 'Not starting over plain http without a person to agree. Use lan.cmd -Http to choose it.'; return $false }
  $yes = Read-Host 'Start over plain http instead (players type this computer''s address)? [y/N]'
  return ($yes -match '^(y|j)')
}

function Stop-Caddy($proc) {
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue; $proc.WaitForExit(5000) | Out-Null }
}

function Show-Addresses([bool]$overHttp, $net, $nets) {
  Write-Host "`n$line"
  if ($overHttp) {
    $real = @($nets | Where-Object { -not $_.Virtual })
    if ($real) {
      Write-Host "Players type this in their browser (same network):`n"
      Show-Big ('{0}:{1}' -f $net.Address, $Port)
      Write-Host ''
      foreach ($n in $real) { Write-Host ("    http://{0}:{1}    ({2})" -f $n.Address, $Port, $n.Alias) }
    } else {
      Write-Host "No network found: only this computer can play (http://localhost:$Port)."
    }
    $base = "http://localhost:$Port"
  } else {
    Write-Host "Players type this in their browser (same network):`n"
    Show-Big $Domain
    Write-Host "`n    https://$Domain"
    Write-Host "`n  (this computer: $($net.Address) on $($net.Alias))"
    $base = "https://$Domain"
  }
  Write-Host "`nYou, the host:   $base/admin/  (log in as admin), then Host"
  Write-Host "Watch players:   $base/admin/watch/  (one player or up to four side by side)"
  Write-Host "The big screen:  $base/admin/scores/  (F for full screen)"
  if ($Monitor) { Write-Host "The server:      $dashboard  (this computer only; admin, the same password)" }
  Write-Host $line
}

# How long the certificate lasts, and in good time what to do when it ends before the night (Get-NightDate).
function Show-Certificate([datetime]$end) {
  $days = [int][Math]::Floor(($end - (Get-Date)).TotalDays)
  Write-Host ("Certificate for {0}: valid until {1:d MMM yyyy} ({2} days)." -f $Domain, $end, $days)
  $renew = Get-CertificateRenewal $caddyData $Domain $Staging
  $night = Get-NightDate
  $late = $night -and $end -lt $night.AddDays(1)
  if ($renew -and $renew -le (Get-Date)) {
    if ($online) { Write-Host '  It is time for a new one: Caddy fetches it by itself in the next minutes. This window says when it is there.' }
    else { Write-Host '  It is time for a new one. Start this once with internet, so Caddy fetches it.' -ForegroundColor Yellow }
  } elseif ($late -and $renew) {
    Write-Host ("  That is before the night of {0:d MMM}. Start this once with internet on or after {1:d MMM}: a new one of 90 days then comes by itself." -f $night, $renew.Date.AddDays(1)) -ForegroundColor Yellow
  } elseif ($days -lt 21 -and -not $online) {
    Write-Host '  Under three weeks: start once with internet before the night, so Caddy renews it.' -ForegroundColor Yellow
  }
}

Write-Host "`nBrieltje: a LAN night on this computer`n"
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Host 'Docker is not installed. Install Docker Desktop (docker.com), start it, then try again.'
  exit 1
}
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Docker is not running. Start Docker Desktop, wait until it says it is running, then try again.'
  exit 1
}
New-Item -ItemType Directory -Force $own, $pcFolder | Out-Null
$online = Test-Internet
if ($online) { Write-Host 'Internet: yes.' } else { Write-Host 'Internet: no (fine once there is a certificate).' }

# Caddy, once.
if (-not (Test-Path $caddy)) {
  if (-not $online) { Write-Host 'The first start needs the internet: it builds Caddy. Connect, then try again.'; exit 1 }
  Write-Host "Building Caddy $caddyVersion with its Cloudflare add-on (only the first time: a few minutes)..."
  $out = Join-Path $own 'build'
  New-Item -ItemType Directory -Force $out | Out-Null
  $buildLog = Join-Path $own 'caddy-build.log'
  # Its chatter to a log (Windows PowerShell turns a native program's stderr into errors, so not under 'Stop').
  $ErrorActionPreference = 'Continue'
  docker run --rm -v "${out}:/out" -e GOOS=windows -e "GOARCH=$arch" -e XCADDY_SETCAPS=0 $builder `
    xcaddy build "v$caddyVersion" --with "github.com/caddy-dns/cloudflare@v$cloudflareVersion" --output /out/caddy.exe *> $buildLog
  $built = $LASTEXITCODE -eq 0
  $ErrorActionPreference = 'Stop'
  if (-not $built -or -not (Test-Path (Join-Path $out 'caddy.exe'))) {
    Write-Host "`nCaddy could not be built. Try again. What went wrong is in $buildLog"
    exit 1
  }
  Move-Item -Force (Join-Path $out 'caddy.exe') $caddy
  Remove-Item -Recurse -Force $out
}

# The network the players are on.
$nets = Get-LanNetworks
$net = Select-LanNetwork $nets $Address $interactive
if (-not $net) {
  Write-Host 'No network found. Connect this computer to the players'' network (cable or Wi-Fi), then try again.'
  exit 1
}
Write-Host ('Players'' network: {0}' -f (Format-LanNetwork $net))
# Plain http when there's no other way: no internet and no certificate.
if (-not $Http) {
  $end = Get-CertificateEnd $caddyData $Domain $Staging
  if ($end -and $end -gt (Get-Date)) {
    Show-Certificate $end
  } elseif (-not $online) {
    if (-not (Confirm-Http "No internet and no certificate for $Domain yet. (Start once with internet to get one; after that the venue needs none.)")) { exit 1 }
    $Http = $true
  }
}

# The ports Caddy needs.
$ports = @($Port)
if (-not $Http) { $ports = @(80, 443) }
Repair-Windows $net $caddy $ports $interactive
$still = Get-StillPaused $pausedFile
if ($still) { Write-Host "The Windows service '$still' is still paused from an earlier evening. To start it: Start > Services, or restart this computer." -ForegroundColor Yellow }
$asked = @{}
foreach ($u in @(Get-PortUsers $ports $caddy)) {
  if ($u.Ours) {
    Write-Host "A Caddy from an earlier start still runs (process $($u.Id)): stopping it."
    Stop-Process -Id $u.Id -Force -ErrorAction SilentlyContinue
  } else {
    if ($asked[$u.Id]) { continue }
    $service = Get-ServiceOf $u.Id
    if ($service -and $interactive) {
      Write-Host "`nThe Windows service '$service' uses port $($u.Port), which the game needs. It can step aside while the game runs."
      Write-Host '  It starts again by itself when the game stops, also when this window is closed or this computer restarts.'
      $yes = Read-Host "  Pause '$service' while the game runs? Windows asks for permission once. [Y/n]"
      if (-not $yes -or $yes -match '^(y|j)') {
        if (Suspend-PortService $service $pausedFile) { Write-Host "  '$service' is paused."; $asked[$u.Id] = $true; $script:paused = $true; continue }
        Write-Host "  That didn't work (no permission?)."
      }
      Write-Host '  The game can''t start without that port. Start it again when it is free.'
      exit 1
    }
    if ($service) { Write-Host "Port $($u.Port) is in use by the Windows service '$service'. Start this yourself: it then offers to pause it while the game runs." }
    else { Write-Host "Port $($u.Port) is in use by $($u.Name) (process $($u.Id)). Close that program, then try again." }
    if ($Http) { Write-Host '  Or use another port: lan.cmd -Http -Port 8090' }
    exit 1
  }
}

$script:token = $null
if (-not $Http) {
  # The Cloudflare token: asked once, kept encrypted for this Windows account on this computer (DPAPI).
  if ($NewToken -or -not (Test-Path $tokenFile)) {
    Write-Host "`nCaddy needs a Cloudflare API token to get the certificate and to point $Domain at this computer."
    Write-Host 'Make one at dash.cloudflare.com: My Profile > API Tokens > Create Token > "Edit zone DNS" template'
    Write-Host '  (an account token works too: Manage Account > Account API Tokens).'
    Write-Host '  Permissions: Zone / DNS / Edit, and add Zone / Zone / Read.'
    Write-Host "  Zone Resources: Include / Specific zone / $((($Domain -split '\.')[-2..-1]) -join '.'). Then Continue, Create Token.`n"
    do { $secure = Read-Host -AsSecureString 'The token (not shown)' } while ($secure.Length -lt 20)
    $secure | ConvertFrom-SecureString | Set-Content -Path $tokenFile -Encoding ASCII
    Write-Host "Kept encrypted in $tokenFile (lan.cmd -NewToken to change it).`n"
  }
  $script:token = Get-Content $tokenFile | ConvertTo-SecureString
  $recordSet = $false
  if ($online) {
    $why = Set-PublicRecord $Domain $net.Address (Get-Plain $script:token)
    if ($why) { Write-Host "Public DNS not changed ($why)." } else { Write-Host "Public DNS: $Domain points at $($net.Address)."; $recordSet = $true }
  }
  Show-NameCheck $Domain $net.Address $online
}

if ($env:ADMIN_PASSWORD -and $env:ADMIN_PASSWORD.Length -ge 8) {
  $script:password = ConvertTo-SecureString $env:ADMIN_PASSWORD -AsPlainText -Force # given beforehand: a start without a person
  Remove-Item Env:ADMIN_PASSWORD
} else {
  if ($ForgetPassword -and (Test-Path $passwordFile)) { Remove-Item -Force $passwordFile; Write-Host 'The kept admin password is thrown away.' }
  $script:password = $null
  if (-not $NewPassword) { $script:password = Get-KeptPassword }
  if ($script:password) { Write-Host 'Admin password: the one you kept.' } else { $script:password = Read-NewPassword }
}

# Without internet a build can't look up its base image: the image of the last start does as well.
if (-not $Image -and -not $online) {
  docker image inspect brieltje-lan *> $null
  if ($LASTEXITCODE -eq 0) { $script:Image = 'brieltje-lan'; Write-Host 'No internet: starting the game as it was last built here.' }
}

$caddyProc = $null
$monitorProc = $null
try {
  if ($Image) { Write-Host "`nStarting the game..." } else { Write-Host "`nBuilding and starting the game (the first time takes a few minutes)..." }
  if (-not (Start-Game $Http)) {
    Write-Host "`nThe game did not start. Is port $gamePort in use by something else on this computer?"
    exit 3 # lan/launch.ps1 then tries the version before this one
  }
  $caddyProc = Start-Caddy $Http
  Write-Host -NoNewline "`nStarting Caddy"
  $wait = 20
  if (-not $Http) {
    Write-Host -NoNewline ' and the certificate'
    if (-not (Get-CertificateEnd $caddyData $Domain $Staging)) { Write-Host -NoNewline ' (a first one takes a minute or two)'; $wait = 180 }
  }
  if (-not (Wait-Caddy $caddyProc $Http $wait)) {
    $trouble = $null
    if (-not $Http) { $trouble = Get-CertificateTrouble $caddyLog }
    if ($trouble) {
      Write-Host "`n$trouble"
    } else {
      Write-Host "`nCaddy did not answer. Its last words:"
      Get-Content $caddyLog -Tail 4 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $($_.Substring(0, [Math]::Min(200, $_.Length)))" }
    }
    Stop-Caddy $caddyProc
    Copy-Item $caddyLog "$caddyLog.failed" -Force -ErrorAction SilentlyContinue # kept: the next start writes a new log
    Write-Host "  (Caddy's log: $caddyLog.failed)"
    if ($Http) { return }
    if (-not (Confirm-Http 'There is no certificate, so https does not work yet.')) { return }
    $Http = $true
    $ports = @($Port)
    if (@(Get-PortUsers @($Port) $caddy | Where-Object { -not $_.Ours })) { Write-Host "Port $Port is in use. Try: lan.cmd -Http -Port 8090"; return }
    if (-not (Start-Game $true)) { Write-Host 'The game did not start again.'; return }
    $caddyProc = Start-Caddy $true
    Write-Host -NoNewline 'Starting Caddy over plain http'
    if (-not (Wait-Caddy $caddyProc $true 20)) { Write-Host "Caddy did not answer. See $caddyLog"; return }
  }
  if (-not $Http) {
    $end = Get-CertificateEnd $caddyData $Domain $Staging
    if ($end) { Write-Host ("Certificate valid until {0:d MMM yyyy}." -f $end) }
  }

  Show-Addresses $Http $net $nets
  Write-Host "It answers on this computer's own network address ($($net.Address)). That does not test the firewall:"
  Write-Host 'open the page once on another laptop or phone. This window says when the first one gets in.'
  if (Set-Awake $true) { Write-Host 'This computer stays awake, and its screen on, while this window is open.' }
  if ($OnReady) { & $OnReady }
  if ($Open) {
    if ($Http) { Start-Process "http://localhost:$Port/admin/host/" } else { Start-Process "https://$Domain/admin/host/" }
  }
  if ($Monitor) { $monitorProc = Start-Monitor; if (-not $monitorProc) { Complete-Monitor $null } }
  if (-not $monitorProc) { $script:password = $null }
  $project = 'brieltje-lan' # compose.yaml's name
  if ($env:COMPOSE_PROJECT_NAME) { $project = $env:COMPOSE_PROJECT_NAME }
  Write-Host ''
  Show-Readiness $net $online $project
  Show-OldEvening

  # Running: keep an eye on the network until Enter or Q (or -StopAfter).
  $stopAt = [datetime]::MaxValue
  if ($StopAfter -gt 0) { $stopAt = (Get-Date).AddMinutes($StopAfter) }
  if (-not $interactive -and $StopAfter -le 0) {
    if ($monitorProc) { $monitorProc.WaitForExit(); Complete-Monitor $monitorProc; $script:password = $null }
    Read-Host "`nPress Enter to stop the server"
    return
  }
  Write-Host "`nLeave this window open: it keeps an eye on the network. To stop the server, press Enter twice."
  $stopAsked = [datetime]::MinValue
  $othersIn = $false
  $certificateEnd = $null
  if (-not $Http) { $certificateEnd = Get-CertificateEnd $caddyData $Domain $Staging }
  $nextCheck = (Get-Date).AddSeconds(15)
  $restarts = 0
  $pcAdapter = $null
  if ($Monitor) { $pcAdapter = Get-PcAdapter $net.Alias }
  $nextNumbers = Get-Date
  $lost = $false
  $nextRecordTry = Get-Date
  while ((Get-Date) -lt $stopAt) {
    if ($interactive -and [Console]::KeyAvailable) {
      $k = [Console]::ReadKey($true)
      # Twice: one key pressed by accident would end everybody's game.
      $stopKey = $k.Key -eq 'Enter' -or $k.Key -eq 'Q' -or $k.Key -eq 'Escape'
      if ($stopKey -and ((Get-Date) - $stopAsked).TotalSeconds -lt 15) { break }
      if ($stopKey) { $stopAsked = Get-Date; Write-Host "`nStop the game for everyone? Press Enter again to stop it. Any other key: it goes on." }
      elseif ($stopAsked -ne [datetime]::MinValue) { $stopAsked = [datetime]::MinValue; Write-Host 'It goes on.' }
    }
    if ($monitorProc -and $monitorProc.HasExited) { Complete-Monitor $monitorProc; $monitorProc = $null; $script:password = $null }
    Start-Sleep -Milliseconds 250
    if ($Monitor -and (Get-Date) -ge $nextNumbers) { $nextNumbers = (Get-Date).AddSeconds(2); Write-PcNumbers $pcFolder $pcAdapter }
    if ((Get-Date) -lt $nextCheck) { continue }
    $nextCheck = (Get-Date).AddSeconds(15)

    if ($caddyProc.HasExited) {
      if ($restarts -ge 3) { Write-Host "`nCaddy keeps stopping; see $caddyLog. Stop with Enter and start lan.cmd again."; $nextCheck = $stopAt; continue }
      $restarts++
      Write-Host "`n$(Get-Date -Format HH:mm) Caddy stopped; starting it again."
      $caddyProc = Start-Caddy $Http
    }

    if (-not $othersIn -and (Test-OtherDevice $ports[-1])) {
      $othersIn = $true
      Write-Host "`n$(Get-Date -Format HH:mm) Another device is in: the firewall and the network let players through." -ForegroundColor Green
    }

    # A new certificate, fetched while this runs.
    if ($certificateEnd) {
      $end = Get-CertificateEnd $caddyData $Domain $Staging
      if ($end -and $end -gt $certificateEnd) { Write-Host ("`n{0:HH:mm} A new certificate: valid until {1:d MMM yyyy}." -f (Get-Date), $end); $certificateEnd = $end }
    }

    # A new address: another network, or a new lease from the router.
    $new = Find-NewAddress $net
    if ($new) {
      if ($new -is [string]) { # 'lost'
        if (-not $lost) { Write-Host "`n$(Get-Date -Format HH:mm) This computer lost its network ($($net.Address)). Waiting for it to come back..." }
        $lost = $true
        continue
      }
      $lost = $false
      $nets = Get-LanNetworks
      Write-Host "`n$(Get-Date -Format HH:mm) This computer's address changed: $($net.Address) is now $($new.Address) on $($new.Alias)."
      $old = $net
      $net = $new
      if ($Monitor) { $pcAdapter = Get-PcAdapter $net.Alias }
      if ($net.Category -ne $old.Category -or $net.Index -ne $old.Index) { Repair-Windows $net $caddy $ports $interactive }
      if ($Http) { Show-Addresses $true $net $nets } else { $recordSet = $false; $nextRecordTry = Get-Date; Show-NameCheck $Domain $net.Address $false }
    }
    if (-not $Http -and -not $recordSet -and (Get-Date) -ge $nextRecordTry) {
      $nextRecordTry = (Get-Date).AddMinutes(2) # a refused token: not every 15 s all night
      if (Test-Internet) {
        $why = Set-PublicRecord $Domain $net.Address (Get-Plain $script:token)
        if (-not $why) {
          $recordSet = $true
          Write-Host "$(Get-Date -Format HH:mm) Public DNS: $Domain points at $($net.Address)."
          Show-NameCheck $Domain $net.Address $true
        }
      }
    }
  }
} finally {
  Stop-Caddy $caddyProc
  if ($script:paused) { Remove-Item -Force -LiteralPath $pausedFile -ErrorAction SilentlyContinue; Write-Host 'The paused Windows service starts again.' }
  if ($monitorProc -and -not $monitorProc.HasExited) { Stop-Process -Id $monitorProc.Id -Force -ErrorAction SilentlyContinue }
  $null = Set-Awake $false
  Remove-Item -Force (Join-Path $pcFolder 'metrics') -ErrorAction SilentlyContinue
  $script:token = $null
  $script:password = $null
  if (Stop-Game) { Write-Host 'Stopped. Accounts, rules, teams and points are kept for next time. A clean evening: "Start a new evening" on the host page.' }
  else { Write-Host 'The game may still run in Docker: open Docker Desktop and stop brieltje-lan there.' -ForegroundColor Yellow }
}
