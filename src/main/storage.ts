import type { DiskBench, DiskInfo, DiskReport } from '@shared/types'
import { arr, psJson } from './powershell'

const DISK_SCRIPT = String.raw`
$disks = @(Get-PhysicalDisk | Sort-Object { [int]$_.DeviceId })
$rel = @{}; $relOk = $false
foreach ($d in $disks) {
  try { $r = $d | Get-StorageReliabilityCounter -ErrorAction Stop; if ($r) { $rel[[string]$d.DeviceId] = $r; $relOk = $true } } catch {}
}
$parts = @(Get-Partition | Where-Object DriveLetter)
$vols = @{}
foreach ($v in @(Get-Volume | Where-Object DriveLetter)) { $vols[[string]$v.DriveLetter] = $v }
function N($x) { if ($x -eq $null) { $null } else { [int64]$x } }
$out = @($disks | ForEach-Object {
  $d = $_; $r = $rel[[string]$d.DeviceId]
  $vl = @($parts | Where-Object { [string]$_.DiskNumber -eq [string]$d.DeviceId } | ForEach-Object {
    $v = $vols[[string]$_.DriveLetter]
    [pscustomobject]@{ letter = [string]$_.DriveLetter; label = $v.FileSystemLabel; fs = $v.FileSystem; size = [int64]$v.Size; free = [int64]$v.SizeRemaining }
  })
  [pscustomobject]@{
    number = [int]$d.DeviceId; name = $d.FriendlyName; media = [string]$d.MediaType; bus = [string]$d.BusType
    size = [int64]$d.Size; health = [string]$d.HealthStatus; operational = [string]($d.OperationalStatus -join ', ')
    serial = ("$($d.SerialNumber)").Trim(); firmware = $d.FirmwareVersion
    temperature = if ($r) { N $r.Temperature } else { $null }
    temperatureMax = if ($r) { N $r.TemperatureMax } else { $null }
    wear = if ($r) { N $r.Wear } else { $null }
    powerOnHours = if ($r) { N $r.PowerOnHours } else { $null }
    readErrors = if ($r) { N $r.ReadErrorsTotal } else { $null }
    writeErrors = if ($r) { N $r.WriteErrorsTotal } else { $null }
    startStop = if ($r) { N $r.StartStopCycleCount } else { $null }
    volumes = $vl
  }
})
[pscustomobject]@{ disks = $out; reliabilityAvailable = $relOk } | ConvertTo-Json -Depth 4 -Compress
`

export async function getDiskReport(): Promise<DiskReport> {
  const raw = await psJson<{ disks: DiskInfo | DiskInfo[]; reliabilityAvailable: boolean }>(DISK_SCRIPT, 60000)
  if (!raw) throw new Error('Disk bilgisi okunamadı')
  return {
    reliabilityAvailable: !!raw.reliabilityAvailable,
    disks: arr(raw.disks).map((d) => ({
      ...d,
      // 0 °C "bilinmiyor" demektir
      temperature: d.temperature || null,
      temperatureMax: d.temperatureMax || null,
      volumes: arr(d.volumes)
    }))
  }
}

// Windows önbelleğini atlayan (NoBuffering) küçük bir hız testi, CrystalDiskMark'ın sıralı/4K testine benzer.
// C# kodu Windows'taki .NET Framework derleyicisiyle derlenir, Visual Studio gerekmez.
const BENCH_CS = String.raw`
using System; using System.IO; using System.Diagnostics;
public static class PcTestBench {
  const FileOptions NoBuf = (FileOptions)0x20000000;
  public static double[] Run(string path, int sizeMB) {
    int chunk = 4 * 1024 * 1024;
    byte[] buf = new byte[chunk];
    new Random(1).NextBytes(buf);
    long total = (long)sizeMB * 1024 * 1024;
    try {
      var sw = Stopwatch.StartNew();
      using (var fs = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.None, 1, NoBuf)) {
        for (long w = 0; w < total; w += chunk) fs.Write(buf, 0, chunk);
        fs.Flush(true);
      }
      double wsec = sw.Elapsed.TotalSeconds;
      sw.Restart();
      using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None, 1, NoBuf)) {
        while (fs.Read(buf, 0, chunk) > 0) { }
      }
      double rsec = sw.Elapsed.TotalSeconds;
      long ops = 0; var rnd = new Random(2); byte[] small = new byte[4096]; long blocks = total / 4096;
      sw.Restart();
      using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None, 1, NoBuf)) {
        while (sw.Elapsed.TotalSeconds < 3) { fs.Position = (long)(rnd.NextDouble() * blocks) * 4096; fs.Read(small, 0, 4096); ops++; }
      }
      double rn = sw.Elapsed.TotalSeconds;
      return new double[] { total / 1048576.0 / wsec, total / 1048576.0 / rsec, ops / rn };
    } finally {
      try { File.Delete(path); } catch { }
    }
  }
}
`

export async function benchDisk(letter: string): Promise<DiskBench> {
  const l = String(letter).toUpperCase()
  if (!/^[A-Z]$/.test(l)) throw new Error('Geçersiz sürücü harfi')
  const script = `
$ErrorActionPreference = 'Stop'
try {
Add-Type -TypeDefinition @'
${BENCH_CS}
'@
$v = Get-Volume -DriveLetter '${l}'
$free = [int64]$v.SizeRemaining
$size = 1024
if ($free -lt 3GB) { $size = 256 }
if ($free -lt 600MB) { throw 'Sürücüde yeterli boş alan yok (en az 600 MB gerekli)' }
$sys = $env:SystemDrive.Substring(0,1)
$dir = if ('${l}' -eq $sys) { $env:TEMP } else { '${l}:\\' }
$path = Join-Path $dir ('pctest-hiz-' + [guid]::NewGuid().ToString() + '.bin')
$r = [PcTestBench]::Run($path, $size)
[pscustomobject]@{ letter = '${l}'; sizeMB = $size; seqWrite = $r[0]; seqRead = $r[1]; rnd4kRead = $r[2] * 4096 / 1MB; rnd4kIops = $r[2] } | ConvertTo-Json -Compress
} catch {
  $m = $_.Exception.Message
  if ($_.Exception.InnerException) { $m = $_.Exception.InnerException.Message }
  [pscustomobject]@{ error = $m } | ConvertTo-Json -Compress
}
`
  const res = await psJson<DiskBench & { error?: string }>(script, 240000)
  if (!res) throw new Error('Hız testi sonuç vermedi')
  if (res.error) throw new Error(res.error)
  return res
}
