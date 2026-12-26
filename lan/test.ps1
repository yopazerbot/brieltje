# Checks of the scripts in this folder, without Docker, the network, the firewall or Windows' settings: each of those is
# a stand-in here. Run by web/server/lan.test.mjs (npm test) on Windows, in Windows PowerShell 5.1 as lan.cmd does:
#   powershell -NoProfile -ExecutionPolicy Bypass -File lan\test.ps1
# One line per check; the exit code is the number that failed.
param([string]$Only = '')
$ErrorActionPreference = 'Stop'
$lan = $PSScriptRoot
$script:failed = 0
function Check([string]$what, [bool]$ok, $seen = '') {
  if ($ok) { Write-Output "ok    $what" } else { $script:failed++; Write-Output "FAIL  $what   $seen" }
}
$tmp = Join-Path ([IO.Path]::GetTempPath()) "brieltje-lan-test-$PID"
New-Item -ItemType Directory -Force $tmp | Out-Null

try {
  # ------------------------------------------------------------------ the files themselves
  foreach ($f in Get-ChildItem $lan -Filter *.ps1) {
    $e = $null; $t = $null
    [void][Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$t, [ref]$e)
    Check "$($f.Name) reads as a script" (@($e).Count -eq 0) "$(@($e)[0])"
    Check "$($f.Name) is plain ASCII (Windows PowerShell reads it as ANSI)" (-not @([IO.File]::ReadAllBytes($f.FullName) | Where-Object { $_ -gt 127 }))
  }
  . (Join-Path $lan 'network.ps1')
  . (Join-Path $lan 'screen.ps1')
  . (Join-Path $lan 'ready.ps1')
  # Functions of start.ps1 on their own (running that file would start a server).
  $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $lan 'start.ps1'), [ref]$null, [ref]$null)
  foreach ($name in 'Get-Plain', 'Get-KeptPassword') {
    $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
    . ([scriptblock]::Create($fn.Extent.Text))
  }

  # ------------------------------------------------------------------ the large address
  $big = @(Get-BigText 'lan.brieltje.be')
  Check 'the address in large letters: four lines of one width' ($big.Count -eq 4 -and @($big | ForEach-Object { $_.Length } | Select-Object -Unique).Count -eq 1)
  Check 'it fits a window of 120 columns, a network address with a port too' ($big[0].Length -lt 112 -and @(Get-BigText '192.168.100.200:8080')[0].Length -lt 116) "$(@(Get-BigText '192.168.100.200:8080')[0].Length)"
  Check 'a letter it does not have: no large text' ($null -eq (Get-BigText 'a_b'))

  # ------------------------------------------------------------------ the network
  $net = { param($a, $virtual, $category) [pscustomobject]@{ Address = $a; Alias = 'x'; Index = 1; Virtual = $virtual; Router = $true; Wired = $true; Wireless = $false; Category = $category; Network = ''; Metric = 1 } }
  Check 'a virtual adapter is never the players'' network' ($null -eq (Select-LanNetwork @((& $net '172.17.0.1' $true 'Public'), (& $net '10.77.0.1' $true 'Public')) '' $false))
  Check 'the real one is taken from among virtual ones' ((Select-LanNetwork @((& $net '10.77.0.1' $true 'Public'), (& $net '192.0.2.5' $false 'Public')) '' $false).Address -eq '192.0.2.5')
  Check 'Hyper-V, WSL and VirtualBox count as virtual' (@('vEthernet (lab)', 'vEthernet (WSL (Hyper-V firewall))', 'VirtualBox Host-Only Ethernet Adapter' | Where-Object { $_ -notmatch $script:VirtualPattern }).Count -eq 0)

  # The firewall, with stand-ins for Windows' own commands: $script:rules is what they answer.
  function Get-NetFirewallApplicationFilter { $script:rules }
  function Get-NetFirewallRule { process { $_ } }
  function Get-NetFirewallPortFilter { process { $_ } }
  $exe = Join-Path $tmp 'caddy-test.exe'
  Set-Content $exe 'x'
  $rule = { param($action, $for, $protocol, $port) [pscustomobject]@{ Program = (Resolve-Path $exe).Path; Name = "rule-$action"; Direction = 'Inbound'; Enabled = 'True'; Action = $action; Profile = $for; Protocol = $protocol; LocalPort = $port } }
  $public = & $net '192.0.2.5' $false 'Public'
  $private = & $net '192.0.2.5' $false 'Private'
  $script:rules = @((& $rule 'Allow' 'Public' 'TCP' 'Any'), (& $rule 'Allow' 'Public' 'UDP' 'Any'))
  Check 'a Public network with a rule for Public: nothing to change' (@((Get-WindowsFixes $public $exe @(80, 443)).Todo).Count -eq 0)
  $f = Get-WindowsFixes $private $exe @(80, 443)
  Check 'the same rule does not count on a Private network' (@($f.Todo).Count -eq 1)
  # Values in those lines are base64 (ConvertTo-Quoted): back to plain text for the checks here.
  $plain = { param($text) [regex]::Replace("$text", "\(\[Text\.Encoding\]::Unicode\.GetString\(\[Convert\]::FromBase64String\('([A-Za-z0-9+/=]*)'\)\)\)", { param($m) '<' + [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($m.Groups[1].Value)) + '>' }) }
  $made = & $plain $f.Fix
  Check 'the new rule is narrow: this program, these ports over TCP, private addresses' ($made -match '-Protocol TCP -LocalPort 80,443 -RemoteAddress LocalSubnet,10\.0\.0\.0/8,172\.16\.0\.0/12,192\.168\.0\.0/16' -and $made -match "-Program <$([regex]::Escape((Resolve-Path $exe).Path))>" -and $made -notmatch 'NetConnectionProfile')
  $script:rules = @((& $rule 'Allow' 'Any' 'TCP' @('80', '443')))
  Check 'that rule counts on every kind of network' (@((Get-WindowsFixes $private $exe @(80, 443)).Todo).Count -eq 0 -and @((Get-WindowsFixes $public $exe @(80, 443)).Todo).Count -eq 0)
  Check 'but not for another port' (@((Get-WindowsFixes $public $exe @(8090)).Todo).Count -eq 1)
  $script:rules = @((& $rule 'Allow' 'Public' 'TCP' 'Any'), (& $rule 'Block' 'Public' 'TCP' 'Any'))
  $f = Get-WindowsFixes $public $exe @(80, 443)
  Check 'a blocking rule goes' ((& $plain $f.Fix) -match 'Remove-NetFirewallRule -Name <rule-Block>')

  # ------------------------------------------------------------------ what runs with administrator rights
  $odd = "a'b$([char]0x2019); Stop-Process -Id 0; `$(1) `"x`" ``n"
  Check 'a name in those lines stays a name, whatever is in it' ((& ([scriptblock]::Create((ConvertTo-Quoted $odd)))) -ceq $odd)
  $first = ([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String((ConvertTo-Command 'x'))) -split ';')[0]
  Check 'modules come from Windows only, before anything else runs' ($first -match '^\$env:PSModulePath = \[Environment\]::SystemDirectory \+ ' -and (& ([scriptblock]::Create("$first; `$env:PSModulePath"))) -eq (Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\Modules')) $first
  Check 'the helper that pauses a service writes, deletes and runs nothing' (((& $plain (Get-PauseScript 'Some Service' 'C:\x\paused.txt' 1)) -replace '<[^<>]*>', '') -notmatch '(?i)\b(Set|Add|Clear|Remove|New|Copy|Move|Rename|Out|Export|Invoke|Import)-|Start-Process|\[IO\.|[>&]|\.ps1')

  # ------------------------------------------------------------------ a service that steps aside
  # The mark is a second name of a file elsewhere here (a hard link, which any program can make): that file must come out
  # of it as it was.
  $mark = Join-Path $tmp 'paused.txt'
  $other = Join-Path $tmp 'elsewhere.txt'
  $said = Join-Path $tmp 'service.txt'
  $stand = "function Stop-Service { param(`$Name, [switch]`$Force) Add-Content '$said' `"stop `$Name`" }`nfunction Start-Service { param(`$Name) Add-Content '$said' `"start `$Name`" }`n"
  foreach ($how in 'the game stops', 'its window is closed') {
    Remove-Item $said, $mark, $other -Force -ErrorAction SilentlyContinue
    Set-Content $other 'not yours'
    New-Item -ItemType HardLink -Path $mark -Value $other | Out-Null
    $game = Start-Process powershell -ArgumentList '-NoProfile', '-Command', 'Start-Sleep 60' -PassThru -WindowStyle Hidden
    $script = Join-Path $tmp 'pause.ps1'
    Set-Content $script ($stand + (Get-PauseScript 'Some Service' $mark $game.Id))
    $helper = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$script`"" -PassThru -WindowStyle Hidden
    $null = $helper.Handle
    $until = (Get-Date).AddSeconds(40)
    while (-not (Test-Path $said) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 100 }
    Start-Sleep -Milliseconds 700
    $during = "$(Get-Content $said -ErrorAction SilentlyContinue)"
    if ($how -eq 'the game stops') { Remove-Item $mark } else { Stop-Process -Id $game.Id -Force }
    $null = $helper.WaitForExit(40000)
    Check "a paused service starts again when $how" ($during -eq 'stop Some Service' -and "$(Get-Content $said)" -eq 'stop Some Service start Some Service') "during: $during, after: $(Get-Content $said)"
    Check '  and what the mark points at is untouched' ("$(Get-Content $other)" -eq 'not yours' -and (Test-Path $mark) -eq ($how -ne 'the game stops'))
    Stop-Process -Id $game.Id -Force -ErrorAction SilentlyContinue
  }
  function Get-Service { param($Name, $ErrorAction) [pscustomobject]@{ Name = $Name; Status = $script:status } }
  Remove-Item $mark -Force -ErrorAction SilentlyContinue
  Check 'no mark of an earlier evening: nothing to say' ($null -eq (Get-StillPaused $mark))
  Set-Content $mark 'Some Service' -Encoding UTF8
  $script:status = 'Stopped'
  Check 'the service still stands still: it says which one' ((Get-StillPaused $mark) -ceq 'Some Service' -and (Test-Path $mark))
  $script:status = 'Running'
  Check 'it runs again: the mark goes' ($null -eq (Get-StillPaused $mark) -and -not (Test-Path $mark))
  Remove-Item Function:Get-Service

  # ------------------------------------------------------------------ the kept password, the certificate, the night
  $passwordFile = Join-Path $tmp 'admin-password.dpapi'
  Check 'no password kept: none' ($null -eq (Get-KeptPassword))
  $word = [Guid]::NewGuid().ToString()
  ConvertTo-SecureString $word -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $passwordFile -Encoding ASCII
  Check 'a kept password comes back, and is not readable in its file' ((Get-Plain (Get-KeptPassword)) -ceq $word -and (Get-Content -Raw $passwordFile) -notmatch $word)
  Set-Content $passwordFile 'not encrypted'
  Check 'a file this account can''t read: asked again' ($null -eq (Get-KeptPassword))
  $crt = Join-Path $tmp 'certificates\acme-v02.api.letsencrypt.org-directory\x.test'
  New-Item -ItemType Directory -Force $crt | Out-Null
  Set-Content (Join-Path $crt 'x.test.json') '{"issuer_data":{"renewal_info":{"_selectedTime":"2027-01-10T17:35:39Z"}}}'
  Check 'the moment Caddy renews the certificate' ((Get-CertificateRenewal $tmp 'x.test' $false).ToUniversalTime().ToString('yyyy-MM-dd HH:mm') -eq '2027-01-10 17:35')
  Check 'no certificate: no moment' ($null -eq (Get-CertificateRenewal $tmp 'y.test' $false))
  $programme = Get-Content -Raw (Join-Path $lan '..\web\server\gamenight.mjs')
  Check 'the night''s date is found in the game''s own programme' ($programme -match "date: '\d{4}-\d\d-\d\d'")

  # ------------------------------------------------------------------ this PC's own numbers
  . (Join-Path $lan 'pc.ps1')
  $adapter = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { $_.Supports([Net.NetworkInformation.NetworkInterfaceComponent]::IPv4) })[0]
  Write-PcNumbers $tmp $adapter
  $numbers = @([IO.File]::ReadAllText((Join-Path $tmp 'metrics')) -split "`n" | Where-Object { $_ })
  Check 'this PC''s numbers: each a name, a value and a moment, as Prometheus reads them' ($numbers.Count -eq 6 -and -not @($numbers | Where-Object { $_ -cnotmatch '^windows_[a-z_]+(\{[^{}]*\})? [0-9.E+]+ \d{13}$' })) ($numbers -join ' / ')
  $free = [double](("$($numbers -match '^windows_memory_available_bytes')" -split ' ')[1]) / [double](("$($numbers -match '^windows_memory_physical_total_bytes')" -split ' ')[1])
  Check 'free memory is a part of the memory there is' ($free -gt 0 -and $free -lt 1) $free
  Write-PcNumbers $tmp $null
  Check 'no network adapter: the other numbers still come' (@([IO.File]::ReadAllLines((Join-Path $tmp 'metrics'))).Count -eq 4)

  # ------------------------------------------------------------------ the launcher: updates, a version that fails, staying put
  # A tiny repository in place of GitHub, a docker of our own on the path, and a start.ps1 that only says what it was given.
  $src = Join-Path $tmp 'source'
  $bin = Join-Path $tmp 'Docker\resources\bin'
  $homeDir = Join-Path $tmp 'home'
  New-Item -ItemType Directory -Force (Join-Path $src 'lan'), (Join-Path $src 'web'), $bin, (Join-Path $homeDir 'brieltje-lan') | Out-Null
  Set-Content (Join-Path $bin 'docker.cmd') @'
@echo off
echo %*>>"%FAKE%\calls.txt"
if "%1"=="info" ( if exist "%FAKE%\running" exit 0
  exit 1 )
if "%1"=="build" ( findstr /c:"FAIL" "%~8\a.txt" >nul && exit 1
  echo %5>>"%FAKE%\images.txt"
  exit 0 )
if "%1 %2"=="image inspect" ( findstr /x /c:"%3" "%FAKE%\images.txt" >nul 2>nul && exit 0
  exit 1 )
if "%1 %2"=="image ls" ( type "%FAKE%\images.txt" & exit 0 )
exit 0
'@
  # "Docker Desktop": a program that does nothing; the test itself says when Docker "runs".
  Add-Type -TypeDefinition 'class Nothing { static void Main() { } }' -OutputAssembly (Join-Path $tmp 'Docker\Docker Desktop.exe') -OutputType WindowsApplication
  Set-Content (Join-Path $src 'lan\start.ps1') @'
param([string]$Image, [switch]$Open, [switch]$Monitor, [int]$MonitorPort, [int]$StopAfter, [scriptblock]$OnReady)
Add-Content "$env:FAKE\starts.txt" "$Image open=$Open monitor=$Monitor"
if (Test-Path "$PSScriptRoot\..\web\broken") { exit 3 }
& $OnReady
'@
  Copy-Item (Join-Path $lan 'launch.ps1') (Join-Path $src 'lan\launch.ps1')
  Set-Content (Join-Path $src 'web\a.txt') 'a'
  $git = { $ErrorActionPreference = 'Continue'; & git -C $src -c user.name=test -c user.email=test@example.invalid @args 2>$null | Out-Null }
  $commit = { param($text) & $git add -A; & $git commit -q -m $text; (& git -C $src rev-parse HEAD).Substring(0, 12) }
  & $git init -q -b main
  Set-Content (Join-Path $src 'lan\Dockerfile') 'FROM scratch'
  $v1 = & $commit 'one'

  $before = @{ LOCALAPPDATA = $env:LOCALAPPDATA; PATH = $env:PATH }
  $env:FAKE = $tmp
  $env:LOCALAPPDATA = $homeDir
  $env:PATH = "$bin;$env:PATH"
  $own = Join-Path $homeDir 'brieltje-lan'
  Copy-Item (Join-Path $lan 'launch.ps1') $own
  $run = { # the launcher as the icon runs it, but with nobody at the keyboard; what it says
    param([string[]]$with)
    Remove-Item (Join-Path $tmp 'starts.txt') -Force -ErrorAction SilentlyContinue
    $out = '' | powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $own 'launch.ps1') @with
    $script:saidText = $out -join "`n"
    $script:started = @(Get-Content (Join-Path $tmp 'starts.txt') -ErrorAction SilentlyContinue)
  }
  try {
    New-Item -ItemType File (Join-Path $tmp 'running') | Out-Null
    & $run @('-Prepare', '-NoUpdate', '-From', $src)
    $copy = Join-Path $own 'game'
    Check 'the copy holds the game and can only be read from the public repository' ((Test-Path (Join-Path $copy 'web\a.txt')) -and (& git -C $copy config remote.origin.url) -match '^https://github\.com/' -and (& git -C $copy config remote.origin.pushurl) -eq 'read-only') $script:saidText
    & git -C $copy config remote.origin.url ('file:///' + ($src -replace '\\', '/'))

    & $run @()
    Check 'a first start builds that version and opens the pages' ("$script:started" -eq "brieltje-lan:$v1 open=True monitor=True") "$script:started / $script:saidText"
    & $run @()
    Check 'a second start builds nothing' (@(Get-Content (Join-Path $tmp 'calls.txt') | Where-Object { $_ -match '^build' }).Count -eq 1)

    Set-Content (Join-Path $src 'web\a.txt') 'b'; $v2 = & $commit 'two'
    & $run @('-NoUpdate')
    Check 'without internet: the version that is there' ("$script:started" -match $v1) "$script:started / $script:saidText"
    & $run @()
    Check 'with internet: the newest version' ("$script:started" -match $v2) "$script:started / $script:saidText"

    Set-Content (Join-Path $src 'web\a.txt') 'FAIL'; $v3 = & $commit 'three: does not build'
    & $run @()
    Check 'a version that does not build: the last one that worked starts' ($script:started.Count -eq 1 -and "$script:started" -match $v2 -and $script:saidText -match 'could not be built') "$script:started / $script:saidText"
    & $run @()
    Check 'and that version is not tried again at every start' (@(Get-Content (Join-Path $tmp 'calls.txt') | Where-Object { $_ -match "^build.*$v3" }).Count -eq 1 -and "$script:started" -match $v2)

    Set-Content (Join-Path $src 'web\a.txt') 'd'; Set-Content (Join-Path $src 'web\broken') 'x'; $v4 = & $commit 'four: does not start'
    & $run @()
    Check 'a version that does not start: the last one that worked starts' ($script:started.Count -eq 2 -and $script:started[0] -match $v4 -and $script:started[1] -match $v2) "$script:started"

    & $git rm -q web/broken; Set-Content (Join-Path $src 'web\a.txt') 'e'; $v5 = & $commit 'five'
    & $run @('-Version', 'stay')
    Check 'staying: a newer version changes nothing' ("$script:started" -match $v2 -and $script:saidText -match 'Staying on the version') "$script:started / $script:saidText"
    & $run @('-Version', 'newest')
    Check 'following again: the newest version' ("$script:started" -match $v5) "$script:started / $script:saidText"
    & $run @('-Version', 'previous')
    Check 'going back: the version before it, and it stays there' ("$script:started" -match $v2 -and (Get-Content -Raw (Join-Path $own 'launcher.json')) -match 'true') "$script:started / $script:saidText"
    Check 'the images of older versions are removed, the last two stay' (@(Get-Content (Join-Path $tmp 'calls.txt') | Where-Object { $_ -match "^image rm brieltje-lan:$v1" }).Count -ge 1 -and -not @(Get-Content (Join-Path $tmp 'calls.txt') | Where-Object { $_ -match "^image rm brieltje-lan:($v2|$v5)" }))

    # A version whose own start scripts are other ones: they run on this computer, so somebody has to say yes.
    & $run @('-Version', 'newest')
    $mine = Join-Path $own 'launch.ps1'
    Add-Content (Join-Path $src 'lan\launch.ps1') '# another launcher'; $v6 = & $commit 'six: other start scripts'
    & $run @()
    Check 'other start scripts and nobody there: the last version that worked, and the launcher stays as it was' ("$script:started" -match $v5 -and $script:started.Count -eq 1 -and $script:saidText -match 'changes the start scripts themselves \(files changed in lan: 1\)' -and (Get-Content -Raw $mine) -notmatch 'another launcher') "$script:started / $script:saidText"
    # The launcher's own functions, with somebody at the keyboard who types $script:typed.
    $launcher = [Management.Automation.Language.Parser]::ParseFile((Join-Path $lan 'launch.ps1'), [ref]$null, [ref]$null)
    $person = {
      param([string]$typed, [string]$sha, [string]$good)
      foreach ($fn in $launcher.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) { . ([scriptblock]::Create($fn.Extent.Text)) }
      function Read-Host { $script:asked++; $typed }
      function Write-Host { }
      $game = $copy; $settingsFile = Join-Path $own 'launcher.json'; $log = Join-Path $own 'launch.log'; $interactive = $true; $settings = Read-Settings
      Confirm-Scripts $sha $good
    }
    $script:asked = 0
    $full = { param($short) (& git -C $src rev-parse $short) }
    Check 'the same start scripts: no question' ((& $person 'n' (& $full $v5) '') -and $script:asked -eq 0)
    Check 'other ones and Enter: no' (-not (& $person '' (& $full $v6) (& $full $v5)) -and $script:asked -eq 1)
    Check 'other ones and y: yes, and not asked again' ((& $person 'y' (& $full $v6) (& $full $v5)) -and (& $person 'n' (& $full $v6) '') -and $script:asked -eq 2)
    & $run @()
    Check 'agreed: it starts, and the launcher renews itself' ("$script:started" -match $v6 -and (Get-Content -Raw $mine) -match 'another launcher') "$script:started / $script:saidText"
    & $run @('-Version', 'previous')
    Check 'going back one asks nothing: that version was agreed to' ("$script:started" -match $v5 -and $script:saidText -notmatch 'start scripts') "$script:started / $script:saidText"
    & $run @('-Version', 'newest')

    # A second folder that is the same one to Windows (LAN beside lan) would put its files over the agreed ones.
    $blob = 'exit 9' | & git -C $src hash-object -w --stdin
    & $git update-index --add --cacheinfo "100644,$blob,LAN/start.ps1"
    & $git commit -q -m 'seven: LAN beside lan'
    $v7 = (& git -C $src rev-parse HEAD).Substring(0, 12)
    & $run @()
    Check 'LAN beside lan: it does not run' ((& git -C $src ls-tree --name-only HEAD) -ccontains 'LAN' -and "$script:started" -match $v6 -and $script:started.Count -eq 1 -and $script:saidText -match "can't be checked") "$script:started / $script:saidText"
    & $git reset -q --hard HEAD~1

    # Docker isn't running: the launcher starts it and waits.
    Remove-Item (Join-Path $tmp 'running')
    $later = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', "`"Start-Sleep 12; New-Item -ItemType File '$(Join-Path $tmp 'running')'`""
    & $run @('-NoUpdate')
    Check 'Docker is not running: it is started and waited for' ($script:saidText -match 'Docker is not running\. Starting it.*running\.' -and $script:started.Count -eq 1) $script:saidText
    $null = $later.WaitForExit(30000)

    # The icon, on a desktop of its own.
    $desk = Join-Path $tmp 'desk'
    New-Item -ItemType Directory $desk | Out-Null
    $null = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $lan 'shortcut.ps1') -NoCopy -Desktop $desk
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desk 'Brieltje game server.lnk'))
    Check 'the icon runs the launcher in Windows PowerShell, with our picture' ($s.TargetPath -match 'WindowsPowerShell\\v1\.0\\powershell\.exe$' -and $s.Arguments -match 'brieltje-lan\\launch\.ps1"$' -and $s.IconLocation -match 'brieltje-lan\\brieltje\.ico,0$' -and (Test-Path ($s.IconLocation -replace ',0$', ''))) "$($s.TargetPath) $($s.Arguments) $($s.IconLocation)"
    $null = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $lan 'shortcut.ps1') -Remove -Desktop $desk
    Check 'and it can be taken away again' (-not (Test-Path (Join-Path $desk 'Brieltje game server.lnk')))
  } finally {
    foreach ($k in $before.Keys) { Set-Item "Env:$k" $before[$k] }
    Remove-Item Env:FAKE -ErrorAction SilentlyContinue
  }
} finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
Write-Output "$script:failed failed"
exit $script:failed
