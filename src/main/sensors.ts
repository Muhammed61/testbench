import type { ChildProcess } from 'node:child_process'
import type { WebContents } from 'electron'
import type { SensorSample } from '@shared/types'
import { arr, spawnPS } from './powershell'

// Ekran kartı sıcaklığı / fan / güç: Windows'un Görev Yöneticisi'nde kullandığı D3DKMT arayüzü.
// Sürücü kurmaya gerek yok (LibreHardwareMonitor'un WinRing0 sürücüsü antivirüslere takılıyor).
const GPU_CS = String.raw`
using System; using System.Runtime.InteropServices;
public static class TbGpu {
  [StructLayout(LayoutKind.Sequential)] public struct LUID { public uint Low; public int High; }
  [StructLayout(LayoutKind.Sequential)] public struct ADAPTERINFO { public uint hAdapter; public LUID Luid; public uint NumOfSources; public int Precise; }
  [StructLayout(LayoutKind.Sequential)] public struct ENUM2 { public uint NumAdapters; public IntPtr pAdapters; }
  [StructLayout(LayoutKind.Sequential)] public struct QAI { public uint hAdapter; public int Type; public IntPtr pData; public uint Size; }
  [StructLayout(LayoutKind.Sequential)] public struct PERF { public uint PhysicalAdapterIndex; public ulong MemFreq; public ulong MaxMemFreq; public ulong MaxMemFreqOC; public ulong MemBw; public ulong PcieBw; public uint FanRPM; public uint Power; public uint Temperature; public byte PowerStateOverride; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct REGINFO { [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string AdapterString; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string BiosString; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string DacType; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string ChipType; }
  [DllImport("gdi32.dll")] static extern int D3DKMTEnumAdapters2(ref ENUM2 p);
  [DllImport("gdi32.dll")] static extern int D3DKMTQueryAdapterInfo(ref QAI p);
  public static ADAPTERINFO[] Enum() {
    var e = new ENUM2(); D3DKMTEnumAdapters2(ref e);
    if (e.NumAdapters == 0) return new ADAPTERINFO[0];
    int sz = Marshal.SizeOf(typeof(ADAPTERINFO));
    e.pAdapters = Marshal.AllocHGlobal(sz * (int)e.NumAdapters);
    if (D3DKMTEnumAdapters2(ref e) != 0) return new ADAPTERINFO[0];
    var list = new ADAPTERINFO[e.NumAdapters];
    for (int i = 0; i < e.NumAdapters; i++) list[i] = (ADAPTERINFO)Marshal.PtrToStructure(new IntPtr(e.pAdapters.ToInt64() + i * sz), typeof(ADAPTERINFO));
    return list;
  }
  public static object Query(uint h, int type, Type t) {
    int sz = Marshal.SizeOf(t); IntPtr p = Marshal.AllocHGlobal(sz);
    for (int i = 0; i < sz; i++) Marshal.WriteByte(p, i, 0);
    var q = new QAI { hAdapter = h, Type = type, pData = p, Size = (uint)sz };
    object o = D3DKMTQueryAdapterInfo(ref q) == 0 ? Marshal.PtrToStructure(p, t) : null;
    Marshal.FreeHGlobal(p); return o;
  }
}
`

// Her ~1 sn'de bir JSON satırı: işlemci yükü / hızı, termal bölgeler, ekran kartları
const WATCH_SCRIPT = String.raw`
Add-Type -TypeDefinition @'
${GPU_CS}
'@
$ads = @(foreach ($a in [TbGpu]::Enum()) {
  $reg = [TbGpu]::Query($a.hAdapter, 8, [TbGpu+REGINFO])
  if ($reg -and $reg.AdapterString -and $reg.AdapterString -notmatch 'Basic Render|Basic Display') {
    [pscustomobject]@{ h = $a.hAdapter; name = $reg.AdapterString.Trim(); luid = ('{0:X8}' -f $a.Luid.Low) }
  }
})
$base = [int](Get-CimInstance Win32_Processor | Select-Object -First 1).MaxClockSpeed
$acpi = $null -ne (Get-CimInstance -Namespace root/wmi MSAcpi_ThermalZoneTemperature)
while ($true) {
  $c = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
  $zones = @(Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | ForEach-Object {
    $k = if ($_.HighPrecisionTemperature) { $_.HighPrecisionTemperature / 10 } else { $_.Temperature }
    [pscustomobject]@{ name = ($_.Name -replace '^.*\.', ''); c = [math]::Round($k - 273.15, 1) }
  })
  if (-not $zones.Count -and $acpi) {
    $zones = @(Get-CimInstance -Namespace root/wmi MSAcpi_ThermalZoneTemperature | ForEach-Object {
      [pscustomobject]@{ name = ($_.InstanceName -replace '^.*\\', '' -replace '_\d+$', ''); c = [math]::Round($_.CurrentTemperature / 10 - 273.15, 1) }
    })
  }
  $zones = @($zones | Where-Object { $_.c -gt 5 -and $_.c -lt 125 })
  $eng = @()
  if ($ads.Count) { $eng = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE '%engtype_3D'") }
  $gpus = @(foreach ($a in $ads) {
    $p = [TbGpu]::Query($a.h, 62, [TbGpu+PERF])
    $load = ($eng | Where-Object { $_.Name -match ('_0x' + $a.luid + '_phys') } | Measure-Object UtilizationPercentage -Sum).Sum
    [pscustomobject]@{
      name = $a.name
      temp = $(if ($p -and $p.Temperature) { $p.Temperature / 10 } else { $null })
      fan = $(if ($p) { [int]$p.FanRPM } else { $null })
      power = $(if ($p -and $p.Power) { [math]::Round($p.Power / 10, 1) } else { $null })
      load = [math]::Min(100, [int]$load)
    }
  })
  $util = $c.PercentProcessorUtility
  if ($null -eq $util) { $util = $c.PercentProcessorTime }
  $o = [pscustomobject]@{
    t = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
    cpu = [pscustomobject]@{
      load = $(if ($null -ne $util) { [math]::Min(100, [int]$util) } else { $null })
      mhz = $(if ($c.PercentProcessorPerformance -and $base) { [int]($base * $c.PercentProcessorPerformance / 100) } else { $null })
      baseMhz = $base
    }
    cpuTemps = $zones
    gpus = $gpus
  }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 4)); [Console]::Out.Flush()
  Start-Sleep -Milliseconds 700
}
`

let proc: ChildProcess | null = null
const listeners = new Set<WebContents>()

function start(): void {
  if (proc) return
  const p = spawnPS(WATCH_SCRIPT, (line) => {
    try {
      const s = JSON.parse(line) as SensorSample
      s.cpuTemps = arr(s.cpuTemps)
      s.gpus = arr(s.gpus)
      for (const wc of listeners) if (!wc.isDestroyed()) wc.send('sensors', s)
    } catch {
      /* yarım satır */
    }
  })
  proc = p
  p.on('exit', () => {
    if (proc === p) proc = null
  })
}

/** Sıcaklık sayfası açılınca: her saniye 'sensors' olayı gelir */
export function watchSensors(wc: WebContents): boolean {
  listeners.add(wc)
  wc.once('destroyed', () => unwatchSensors(wc))
  start()
  return true
}

export function unwatchSensors(wc: WebContents): void {
  listeners.delete(wc)
  if (listeners.size === 0) stopSensors()
}

export function stopSensors(): void {
  proc?.kill()
  proc = null
}
