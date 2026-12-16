import { spawn, type ChildProcess } from 'node:child_process'
import type { WebContents } from 'electron'
import type { UsbController, UsbDevice } from '@shared/types'
import { arr, psJson } from './powershell'

// Sürekli çalışan tek bir PowerShell: USB listesi değişince bir JSON satırı yazar.
// Her cihazın fiziksel yolu (hangi kontrolcü / port) sadece ilk görüldüğünde, cihaz cihaz sorgulanır
// (Get-PnpDeviceProperty'ye toplu kimlik verince yanlış eşleşme döndürüyor).
// İlk listede yollar sonradan doldurulur ki sayfa hemen açılsın; sonradan takılan cihazın yolu
// listeye eklenmeden önce bulunur ki port doğru işaretlensin.
const WATCH_SCRIPT = String.raw`
$cache = @{}; $prev = ''; $first = $true
function Emit($ents) {
  $list = @($ents | ForEach-Object { [pscustomobject]@{ id = $_.PNPDeviceID; name = $_.Name; cls = $_.PNPClass; path = $cache[$_.PNPDeviceID] } })
  $j = ConvertTo-Json -InputObject $list -Compress
  if ($j -ne $script:prev) { $script:prev = $j; [Console]::Out.WriteLine($j); [Console]::Out.Flush() }
}
function Resolve($ids) {
  foreach ($id in $ids) {
    $p = $null
    try { $p = (Get-PnpDeviceProperty -InstanceId $id -KeyName DEVPKEY_Device_LocationPaths -ErrorAction Stop).Data } catch {}
    $cache[$id] = (@($p) | Where-Object { $_ -like 'PCIROOT*' } | Select-Object -First 1)
  }
}
while ($true) {
  $ents = @(Get-CimInstance Win32_PnPEntity -Filter "PNPDeviceID LIKE 'USB\\VID%'" | Where-Object { $_.PNPDeviceID -notmatch '&MI_' })
  $new = @($ents | Where-Object { -not $cache.ContainsKey($_.PNPDeviceID) } | ForEach-Object { $_.PNPDeviceID })
  if ($first) {
    Emit $ents
    Resolve $new
    $first = $false
  } elseif ($new.Count) {
    Resolve $new
  }
  Emit $ents
  Start-Sleep -Milliseconds 1000
}
`

let proc: ChildProcess | null = null
const listeners = new Set<WebContents>()
let last: UsbDevice[] | null = null

function broadcast(list: UsbDevice[]): void {
  last = list
  for (const wc of listeners) if (!wc.isDestroyed()) wc.send('usb-devices', list)
}

function startProcess(): void {
  if (proc) return
  const full = "$ProgressPreference='SilentlyContinue';$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;" + WATCH_SCRIPT
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(full, 'utf16le').toString('base64')], {
    windowsHide: true
  })
  proc = p
  let buf = ''
  p.stdout.setEncoding('utf8')
  p.stdout.on('data', (chunk: string) => {
    buf += chunk
    let i: number
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!line) continue
      try {
        broadcast(arr(JSON.parse(line) as UsbDevice | UsbDevice[]))
      } catch {
        /* yarım satır */
      }
    }
  })
  p.on('exit', () => {
    if (proc === p) proc = null
  })
}

/** Arayüz USB sayfasını açınca çağırır; liste değiştikçe 'usb-devices' olayı gelir */
export function watchUsb(wc: WebContents): UsbDevice[] | null {
  listeners.add(wc)
  wc.once('destroyed', () => unwatchUsb(wc))
  startProcess()
  return last
}

export function unwatchUsb(wc: WebContents): void {
  listeners.delete(wc)
  if (listeners.size === 0) stopUsbWatch()
}

export function stopUsbWatch(): void {
  proc?.kill()
  proc = null
  last = null
}

export async function getUsbControllers(): Promise<UsbController[]> {
  const raw = await psJson<UsbController | UsbController[]>(
    `@(Get-CimInstance Win32_USBController | ForEach-Object { [pscustomobject]@{ name = $_.Name; status = [string]$_.Status } }) | ConvertTo-Json -Compress`
  )
  return arr(raw)
}
