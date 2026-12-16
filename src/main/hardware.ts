import { app, powerMonitor, screen, shell } from 'electron'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import type {
  BatteryInfo,
  DisplayReport,
  GpuInfo,
  MonitorId,
  PowerStatus,
  RamModule,
  SystemInfo
} from '@shared/types'
import { arr, psJson, runPS } from './powershell'

// ---------------------------------------------------------------- Yönetici modu

let adminCache: boolean | null = null

/** "net session" sadece yönetici olarak çalışınca başarılı olur */
export function isAdmin(): Promise<boolean> {
  if (adminCache !== null) return Promise.resolve(adminCache)
  return new Promise((resolve) => {
    execFile('net', ['session'], { windowsHide: true }, (err) => {
      adminCache = !err
      resolve(adminCache)
    })
  })
}

// ---------------------------------------------------------------- Sistem özeti

const SYSTEM_SCRIPT = String.raw`
$cs = Get-CimInstance Win32_ComputerSystem
$csp = Get-CimInstance Win32_ComputerSystemProduct
$bios = Get-CimInstance Win32_BIOS
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$os = Get-CimInstance Win32_OperatingSystem
$bb = Get-CimInstance Win32_BaseBoard
$mem = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object {
  [pscustomobject]@{ capacity=[int64]$_.Capacity; speed=$_.ConfiguredClockSpeed; maker=$_.Manufacturer; part=("$($_.PartNumber)").Trim(); slot=$_.DeviceLocator }
})
$gpu = @(Get-CimInstance Win32_VideoController | ForEach-Object {
  [pscustomobject]@{ name=$_.Name; driver=$_.DriverVersion; vram=[int64]$_.AdapterRAM }
})
[pscustomobject]@{
  manufacturer = $cs.Manufacturer
  model = $cs.Model
  modelFriendly = $csp.Version
  serial = $bios.SerialNumber
  biosVersion = $bios.SMBIOSBIOSVersion
  board = ("$($bb.Manufacturer) $($bb.Product)").Trim()
  cpu = ("$($cpu.Name)").Trim()
  cores = $cpu.NumberOfCores
  threads = $cpu.NumberOfLogicalProcessors
  cpuMaxMhz = $cpu.MaxClockSpeed
  ramTotal = [int64]$cs.TotalPhysicalMemory
  ramModules = $mem
  gpus = $gpu
  os = $os.Caption
  osVersion = $os.Version
  osBuild = $os.BuildNumber
  arch = $os.OSArchitecture
} | ConvertTo-Json -Depth 4 -Compress
`

let systemCache: SystemInfo | null = null

export async function getSystemInfo(): Promise<SystemInfo> {
  if (systemCache) return systemCache
  const raw = await psJson<SystemInfo>(SYSTEM_SCRIPT)
  if (!raw) throw new Error('Sistem bilgisi okunamadı')
  // Anakart üreticisinin doldurmadığı varsayılan yazıları boş say
  const junk = /^(system (manufacturer|product name|version|serial number)|to be filled by o\.?e\.?m\.?|default string|not applicable|none|0+|123456789)$/i
  const clean = (v: string | null) => (v && !junk.test(v.trim()) ? v.trim() : null)
  systemCache = {
    ...raw,
    manufacturer: clean(raw.manufacturer),
    model: clean(raw.model),
    modelFriendly: clean(raw.modelFriendly),
    serial: clean(raw.serial),
    ramModules: arr<RamModule>(raw.ramModules),
    gpus: arr<GpuInfo>(raw.gpus)
  }
  return systemCache
}

// ---------------------------------------------------------------- Pil / Adaptör

// Hem pil bilgisi hem anlık güç durumu bu parçayı kullanır
const POWER_FRAGMENT = String.raw`
function Get-One($ns, $cls) { try { Get-CimInstance -Namespace $ns -ClassName $cls -ErrorAction Stop | Select-Object -First 1 } catch { $null } }
$bs = Get-One 'root\wmi' 'BatteryStatus'
$wb = Get-One 'root\cimv2' 'Win32_Battery'
$status = [pscustomobject]@{
  present = [bool]($bs -or $wb)
  percent = if ($wb) { $wb.EstimatedChargeRemaining } else { $null }
  remaining = if ($bs) { [int64]$bs.RemainingCapacity } else { $null }
  chargeRate = if ($bs) { [int64]$bs.ChargeRate } else { $null }
  dischargeRate = if ($bs) { [int64]$bs.DischargeRate } else { $null }
  voltage = if ($bs) { [int64]$bs.Voltage } else { $null }
  powerOnline = if ($bs) { [bool]$bs.PowerOnline } else { $null }
  charging = if ($bs) { [bool]$bs.Charging } else { $null }
  discharging = if ($bs) { [bool]$bs.Discharging } else { $null }
}
`

const POWER_SCRIPT = POWER_FRAGMENT + '$status | ConvertTo-Json -Compress'

const BATTERY_SCRIPT =
  POWER_FRAGMENT +
  String.raw`
$st = Get-One 'root\wmi' 'BatteryStaticData'
$fc = Get-One 'root\wmi' 'BatteryFullChargedCapacity'
$cc = Get-One 'root\wmi' 'BatteryCycleCount'
$design = 0; $full = 0; $cycle = $null; $chem = $null; $maker = $null; $name = $null; $serial = $null
if ($st) {
  $design = [int64]$st.DesignedCapacity
  $maker = $st.ManufactureName; $name = $st.DeviceName; $serial = $st.SerialNumber
  try { $chem = ([System.Text.Encoding]::ASCII.GetString([BitConverter]::GetBytes([uint32]$st.Chemistry))).Trim([char]0).Trim() } catch {}
}
if ($fc) { $full = [int64]$fc.FullChargedCapacity }
if ($cc -and $cc.CycleCount) { $cycle = [int]$cc.CycleCount }
if ($status.present -and (-not $design -or -not $full -or $cycle -eq $null)) {
  # WMI eksik bilgi verdiyse Windows pil raporundan tamamla
  try {
    $tmp = Join-Path $env:TEMP ('pctest-pil-' + [guid]::NewGuid().ToString() + '.xml')
    powercfg /batteryreport /xml /output $tmp | Out-Null
    [xml]$x = Get-Content $tmp -Raw
    $b = @($x.BatteryReport.Batteries.Battery)[0]
    if ($b) {
      if (-not $design) { $design = [int64]$b.DesignCapacity }
      if (-not $full) { $full = [int64]$b.FullChargeCapacity }
      if ($cycle -eq $null -and $b.CycleCount) { $cycle = [int]$b.CycleCount }
      if (-not $maker) { $maker = $b.Manufacturer }
      if (-not $name) { $name = $b.Id }
      if (-not $chem) { $chem = $b.Chemistry }
      if (-not $serial) { $serial = $b.SerialNumber }
    }
    Remove-Item $tmp -ErrorAction SilentlyContinue
  } catch {}
}
[pscustomobject]@{
  present = $status.present; design = $design; full = $full; cycle = $cycle
  chemistry = $chem; maker = $maker; name = $name; serial = $serial; status = $status
} | ConvertTo-Json -Depth 3 -Compress
`

type RawPower = Omit<PowerStatus, 'onBattery'>

function withPowerMonitor(s: RawPower | null): PowerStatus {
  const base: RawPower = s ?? {
    present: false,
    percent: null,
    remaining: null,
    chargeRate: null,
    dischargeRate: null,
    voltage: null,
    powerOnline: null,
    charging: null,
    discharging: null
  }
  return { ...base, onBattery: powerMonitor.isOnBatteryPower() }
}

export async function getPowerStatus(): Promise<PowerStatus> {
  return withPowerMonitor(await psJson<RawPower>(POWER_SCRIPT, 15000))
}

export async function getBatteryInfo(): Promise<BatteryInfo> {
  const raw = await psJson<Omit<BatteryInfo, 'status'> & { status: RawPower }>(BATTERY_SCRIPT, 45000)
  if (!raw) throw new Error('Pil bilgisi okunamadı')
  return { ...raw, status: withPowerMonitor(raw.status) }
}

/** Windows'un ayrıntılı HTML pil raporunu oluşturup varsayılan tarayıcıda açar */
export async function openBatteryReport(): Promise<string> {
  const file = join(app.getPath('temp'), `pil-raporu-${Date.now()}.html`)
  await runPS(`powercfg /batteryreport /output '${file.replace(/'/g, "''")}' | Out-Null`, 45000)
  const err = await shell.openPath(file)
  if (err) throw new Error(err)
  return file
}

// ---------------------------------------------------------------- Ekran / panel

const DISPLAY_SCRIPT = String.raw`
function Dec($a) { if (-not $a) { return $null }; $s = (($a | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join ''); if ($s) { $s.Trim() } else { $null } }
$ids = @(); $params = @()
try { $ids = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction Stop) } catch {}
try { $params = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorBasicDisplayParams -ErrorAction Stop) } catch {}
$mons = @($ids | ForEach-Object {
  $id = $_
  $p = $params | Where-Object { $_.InstanceName -eq $id.InstanceName } | Select-Object -First 1
  [pscustomobject]@{
    instance = $id.InstanceName; maker = Dec $id.ManufacturerName; name = Dec $id.UserFriendlyName
    product = Dec $id.ProductCodeID; serial = Dec $id.SerialNumberID
    year = $id.YearOfManufacture; week = $id.WeekOfManufacture
    widthCm = $p.MaxHorizontalImageSize; heightCm = $p.MaxVerticalImageSize
  }
})
$br = $null
try { $br = (Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness } catch {}
[pscustomobject]@{ monitors = $mons; brightness = $br } | ConvertTo-Json -Depth 3 -Compress
`

export async function getDisplayReport(): Promise<DisplayReport> {
  const raw = await psJson<{ monitors: MonitorId | MonitorId[]; brightness: number | null }>(DISPLAY_SCRIPT)
  const primaryId = screen.getPrimaryDisplay().id
  const displays = screen.getAllDisplays().map((d) => ({
    id: d.id,
    label: d.label,
    internal: d.internal,
    primary: d.id === primaryId,
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
    scaleFactor: d.scaleFactor,
    frequency: d.displayFrequency,
    colorDepth: d.colorDepth,
    rotation: d.rotation
  }))
  return {
    displays,
    monitors: arr(raw?.monitors),
    brightness: typeof raw?.brightness === 'number' ? raw.brightness : null
  }
}

/** Dahili panel parlaklığını ayarlar (0-100). Harici monitörlerde çalışmaz. */
export async function setBrightness(value: number): Promise<number> {
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
  await runPS(
    `$m = Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1; ` +
      `Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte]${v} } | Out-Null`,
    15000
  )
  return v
}
