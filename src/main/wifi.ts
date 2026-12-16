import { shell } from 'electron'
import type { PingStats, WifiConnection, WifiReport } from '@shared/types'
import { psJson, runPS } from './powershell'
import { parseBss, parseConnection, parseDriver } from './wifiParse'

// Windows'tan taze bir Wi-Fi taraması ister (netsh sadece son taramanın sonucunu gösterir)
const SCAN_CS = String.raw`
using System; using System.Runtime.InteropServices;
public static class TbWlan {
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint ver, IntPtr res, out uint neg, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr res, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr h, ref Guid iface, IntPtr ssid, IntPtr ie, IntPtr res);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);
  [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr h, IntPtr res);
  public static int Scan() {
    IntPtr h; uint v; int n = 0;
    if (WlanOpenHandle(2, IntPtr.Zero, out v, out h) != 0) return -1;
    IntPtr list;
    if (WlanEnumInterfaces(h, IntPtr.Zero, out list) == 0) {
      int count = Marshal.ReadInt32(list);
      for (int i = 0; i < count; i++) {
        // WLAN_INTERFACE_INFO_LIST: 8 bayt başlık, her kayıt 532 bayt (GUID + 256 WCHAR + durum)
        Guid g = (Guid)Marshal.PtrToStructure(new IntPtr(list.ToInt64() + 8 + i * 532), typeof(Guid));
        if (WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == 0) n++;
      }
      WlanFreeMemory(list);
    }
    WlanCloseHandle(h, IntPtr.Zero);
    return n;
  }
}
`

const REPORT_SCRIPT = String.raw`
$scanned = 0
try { Add-Type -TypeDefinition @'
${SCAN_CS}
'@; $scanned = [TbWlan]::Scan() } catch {}
if ($scanned -gt 0) { Start-Sleep -Milliseconds 4500 }
$iface = (netsh wlan show interfaces | Out-String)
$nets = (netsh wlan show networks mode=bssid | Out-String)
$drv = (netsh wlan show drivers | Out-String)
$gw = $null
$wifi = Get-NetAdapter -Physical | Where-Object { $_.NdisPhysicalMedium -eq 9 } | Select-Object -First 1
if ($wifi) { $gw = (Get-NetIPConfiguration -InterfaceIndex $wifi.ifIndex).IPv4DefaultGateway.NextHop | Select-Object -First 1 }
[pscustomobject]@{ iface = $iface; nets = $nets; drv = $drv; gw = $gw } | ConvertTo-Json -Compress
`

export async function getWifiReport(): Promise<WifiReport> {
  const raw = await psJson<{ iface: string; nets: string; drv: string; gw: string | null }>(REPORT_SCRIPT, 60000)
  if (!raw) throw new Error('Wi-Fi bilgisi okunamadı')
  const { adapter, connection, radioOff } = parseConnection(raw.iface ?? '')
  const { bss, message } = parseBss(raw.nets ?? '')
  return {
    adapter,
    radioOff,
    connection,
    bss,
    scanMessage: message,
    driver: parseDriver(raw.drv ?? ''),
    gateway: raw.gw && /^\d{1,3}(\.\d{1,3}){3}$/.test(raw.gw) ? raw.gw : null
  }
}

/** Oda oda ölçüm için hızlı sinyal okuma (tarama yapmaz) */
export async function getWifiSignal(): Promise<WifiConnection | null> {
  return parseConnection(await runPS('netsh wlan show interfaces | Out-String', 10000)).connection
}

/** count kez ping atar (ICMP). Modem ve internet bağlantısının kalitesini ölçer */
export async function pingHost(host: string, count = 30): Promise<PingStats> {
  const h = String(host)
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) throw new Error('Geçersiz adres')
  const n = Math.min(100, Math.max(5, Math.round(Number(count) || 30)))
  const out = await runPS(
    String.raw`
$p = New-Object System.Net.NetworkInformation.Ping
$r = @(for ($i = 0; $i -lt ${n}; $i++) {
  try { $x = $p.Send('${h}', 1000); if ($x.Status -eq 'Success') { [int]$x.RoundtripTime } else { -1 } } catch { -1 }
  Start-Sleep -Milliseconds 150
})
$r -join ','
`,
    n * 1500 + 15000
  )
  const times = out
    .trim()
    .split(',')
    .map((s) => parseInt(s, 10))
    .filter((v) => Number.isFinite(v))
  const ok = times.filter((t) => t >= 0)
  const diffs = ok.slice(1).map((t, i) => Math.abs(t - ok[i]))
  const mean = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null)
  return {
    host: h,
    sent: times.length,
    lost: times.length - ok.length,
    avg: mean(ok),
    min: ok.length ? Math.min(...ok) : null,
    max: ok.length ? Math.max(...ok) : null,
    jitter: mean(diffs)
  }
}

/** Modemin ayar sayfasını varsayılan tarayıcıda açar (kanal değiştirmek için) */
export async function openRouterPage(gateway: string): Promise<boolean> {
  const g = String(gateway)
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(g)) throw new Error('Geçersiz modem adresi')
  await shell.openExternal(`http://${g}/`)
  return true
}
