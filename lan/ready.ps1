# What on this computer can spoil the evening, one plain line each (Yoshi, 26 Dec 2026: this PC is the game server, in the
# hall). lan/start.ps1 shows them under the players' address. It only looks: nothing is changed here.

$script:NeedMemoryGB = 8 # the game, the dashboards, the host page and the hall screen together, with room to spare
$script:NeedDiskGB = 15

# How busy the whole processor is over $ms, in percent. $null when Windows doesn't say.
function Get-ProcessorBusy([int]$ms = 1500) {
  try {
    if (-not ('BrieltjeLan.Times' -as [type])) {
      Add-Type -Namespace BrieltjeLan -Name Times -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool GetSystemTimes(out long idle, out long kernel, out long user);'
    }
    $i = 0L; $k = 0L; $u = 0L; $i2 = 0L; $k2 = 0L; $u2 = 0L
    if (-not [BrieltjeLan.Times]::GetSystemTimes([ref]$i, [ref]$k, [ref]$u)) { return $null }
    Start-Sleep -Milliseconds $ms
    $null = [BrieltjeLan.Times]::GetSystemTimes([ref]$i2, [ref]$k2, [ref]$u2)
    $all = ($k2 - $k) + ($u2 - $u) # the kernel's time has the idle time in it
    if ($all -le 0) { return $null }
    return [int](100 * (1 - ($i2 - $i) / $all))
  } catch { return $null }
}

# The programs that hold the most memory, added up by name: "chrome (6.1 GB), code (2.0 GB)".
function Get-BigPrograms([int]$count = 3) {
  $sums = Get-Process -ErrorAction SilentlyContinue | Group-Object ProcessName | ForEach-Object {
    [pscustomobject]@{ Name = $_.Name; GB = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1GB }
  }
  ($sums | Where-Object { $_.Name -notmatch '^(vmmem|Memory Compression|System$|Registry$)' } | Sort-Object GB -Descending | Select-Object -First $count | ForEach-Object {
      '{0} ({1:0.0} GB)' -f $_.Name, $_.GB }) -join ', '
}

# How far this clock is off, in seconds, by the time in an answer from Cloudflare (start.ps1 talks to it anyway). $null: unknown.
function Get-ClockOffset {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri 'https://api.cloudflare.com/client/v4/ips' -TimeoutSec 5
    return [int]((Get-Date).ToUniversalTime() - [datetimeoffset]::Parse("$($r.Headers['Date'])", [Globalization.CultureInfo]::InvariantCulture).UtcDateTime).TotalSeconds
  } catch { return $null }
}

# Whether Windows waits for a restart, and whether it may restart by itself at the end of the night of $night.
function Get-UpdateTrouble($night) {
  $waiting = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending'
  if (@($waiting | Where-Object { Test-Path $_ })) { return 'Windows waits for a restart (an update). Do it before the evening: Start > Power > Update and restart.' }
  if (-not $night -or ($night - (Get-Date)).TotalDays -gt 7) { return $null }
  $u = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings' -ErrorAction SilentlyContinue
  $until = [datetime]::MinValue
  if ($u.PauseUpdatesExpiryTime -and [datetime]::TryParse("$($u.PauseUpdatesExpiryTime)", [ref]$until) -and $until -gt $night.AddDays(1)) { return $null }
  return 'Windows updates are not paused for the night. Settings > Windows Update > Pause updates: 1 week. It can restart by itself otherwise.'
}

# Every line that needs a look; none when all is well.
function Get-Readiness($net, [bool]$online, [string]$project) {
  $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
  if ($os) {
    $free = $os.FreePhysicalMemory / 1MB
    if ($free -lt $script:NeedMemoryGB) { 'Little free memory: {0:0.0} GB of {1:0}. Close what you don''t need. The biggest: {2}.' -f $free, ($os.TotalVisibleMemorySize / 1MB), (Get-BigPrograms) }
  }
  $busy = Get-ProcessorBusy
  if ($null -ne $busy -and $busy -gt 50) { "The processor is $busy % busy already. Close what works in the background." }
  $others = @(docker ps --format '{{.Names}}|{{.Labels}}' 2>$null | Where-Object { $_ -and $_ -notmatch "com\.docker\.compose\.project=$([regex]::Escape($project))(,|$)" } | ForEach-Object { ($_ -split '\|')[0] })
  if ($others) { "Docker runs other things too: $($others -join ', '). Stop them for the evening in Docker Desktop if you don't need them." }
  $disk = Get-PSDrive ($env:SystemDrive.TrimEnd(':')) -ErrorAction SilentlyContinue
  if ($disk -and $disk.Free / 1GB -lt $script:NeedDiskGB) { 'Little room on the disk: {0:0} GB free. A new version needs about {1}.' -f ($disk.Free / 1GB), $script:NeedDiskGB }
  if ($net -and $net.Wireless) { 'This computer is on Wi-Fi. On the night, put it on the router or switch with a cable: all players'' traffic goes through it.' }
  if ($net -and "$($net.Category)" -eq 'Private') { 'Windows calls this network Private: fine at home. In the hall, set it to Public (Settings > Network & internet): the rest of this computer then stays closed to the guests.' }
  if ($net -and $net.Wired) {
    $speed = [long](Get-NetAdapter -InterfaceIndex $net.Index -ErrorAction SilentlyContinue).Speed
    if ($speed -gt 0 -and $speed -lt 1000000000) { 'The cable runs at {0:0} Mbit/s, not 1000. Try another cable or another port on the switch.' -f ($speed / 1e6) }
  }
  $update = Get-UpdateTrouble (Get-NightDate)
  if ($update) { $update }
  if ($online) {
    $off = Get-ClockOffset
    if ($null -ne $off -and [Math]::Abs($off) -gt 60) { "This computer's clock is $([Math]::Abs($off)) seconds off. Settings > Time & language > Date & time > Sync now." }
  }
}

function Show-Readiness($net, [bool]$online, [string]$project) {
  $lines = @(Get-Readiness $net $online $project)
  if (-not $lines) { Write-Host 'This computer: nothing in the way for the evening.'; return }
  Write-Host 'This computer, before the evening:' -ForegroundColor Yellow
  $lines | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
}
