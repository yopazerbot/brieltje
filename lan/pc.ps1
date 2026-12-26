# This PC's own numbers for the dashboards (lan.cmd -Monitor; Yoshi, 26 Dec 2026: "Do what is needed and valuable"):
# processor, free memory and the network adapter, from Windows' own counters, with no program added. start.ps1 writes
# them to one small file every two seconds; Caddy hands that file to Prometheus on 127.0.0.1 only (lan/monitor/pc.caddy).
# The names are those of windows_exporter, so that one would fit in its place.

if (-not ('BrieltjeLan.Pc' -as [type])) {
  Add-Type -Namespace BrieltjeLan -Name Pc -MemberDefinition @'
[DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
[StructLayout(LayoutKind.Sequential)] struct Memory { public uint size, load; public ulong total, free, pageTotal, pageFree, virtualTotal, virtualFree, extended; }
[DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref Memory m);
// idle and busy seconds since the start, all cores together; the memory's size and what is free of it, in bytes
public static double[] Read() {
  long idle, kernel, user; GetSystemTimes(out idle, out kernel, out user);
  var m = new Memory(); m.size = 64; GlobalMemoryStatusEx(ref m);
  return new double[] { idle / 1e7, (kernel - idle + user) / 1e7, m.total, m.free };
}
'@
}

# The adapter of the players' network, looked up once: asking it for its counters afterwards costs next to nothing.
function Get-PcAdapter([string]$alias) {
  try { return @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { $_.Name -eq $alias })[0] } catch { return $null }
}

# The numbers as Prometheus reads them, each with the moment it was read: when this script stops, they stop too,
# instead of standing still.
function Get-PcNumbers($adapter) {
  $n = [BrieltjeLan.Pc]::Read()
  $at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $cores = [Environment]::ProcessorCount
  $c = [Globalization.CultureInfo]::InvariantCulture
  $out = New-Object Text.StringBuilder
  $line = { param($name, $labels, $value) $null = $out.Append($name).Append($labels).Append(' ').Append(([double]$value).ToString('R', $c)).Append(' ').Append($at).Append("`n") }
  # The average of the cores, as one: the dashboards take the average over the cores anyway.
  & $line 'windows_cpu_time_seconds_total' '{core="all",mode="idle"}' ($n[0] / $cores)
  & $line 'windows_cpu_time_seconds_total' '{core="all",mode="busy"}' ($n[1] / $cores)
  & $line 'windows_memory_physical_total_bytes' '' $n[2]
  & $line 'windows_memory_available_bytes' '' $n[3]
  if ($adapter) {
    try {
      $s = $adapter.GetIPv4Statistics()
      $nic = '{nic="' + ($adapter.Name -replace '[\\"\r\n]', '') + '"}'
      & $line 'windows_net_bytes_sent_total' $nic $s.BytesSent
      & $line 'windows_net_bytes_received_total' $nic $s.BytesReceived
    } catch {}
  }
  return $out.ToString()
}

# Written beside it first, then put in its place at once: a half file is never read.
function Write-PcNumbers([string]$folder, $adapter) {
  try {
    [IO.File]::WriteAllText("$folder\metrics.new", (Get-PcNumbers $adapter))
    Move-Item -Force -LiteralPath "$folder\metrics.new" -Destination "$folder\metrics"
  } catch {} # read at that very moment: the next one is two seconds away
}
