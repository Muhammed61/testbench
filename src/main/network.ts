import { net } from 'electron'
import type { BtDevice, InternetCheck, NetAdapter, NetworkReport, RadioInfo, SpeedResult, WlanInterface, WlanNetwork } from '@shared/types'
import { arr, psJson } from './powershell'

const NETWORK_SCRIPT = String.raw`
$adapters = @(Get-NetAdapter -Physical | ForEach-Object {
  [pscustomobject]@{ name = $_.Name; desc = $_.InterfaceDescription; status = [string]$_.Status; media = [string]$_.PhysicalMediaType; speed = [string]$_.LinkSpeed; mac = $_.MacAddress; wifi = ($_.NdisPhysicalMedium -eq 9) }
})
$radios = @()
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $m = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1' })[0]
  [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime] | Out-Null
  $t = $m.MakeGenericMethod([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]).Invoke($null, @([Windows.Devices.Radios.Radio]::GetRadiosAsync()))
  if ($t.Wait(5000)) { $radios = @($t.Result | ForEach-Object { [pscustomobject]@{ name = $_.Name; kind = [string]$_.Kind; state = [string]$_.State } }) }
} catch {}
$iface = (netsh wlan show interfaces | Out-String)
$nets = (netsh wlan show networks mode=bssid | Out-String)
$bt = @(Get-PnpDevice -Class Bluetooth -PresentOnly | ForEach-Object { [pscustomobject]@{ name = $_.FriendlyName; status = [string]$_.Status; id = $_.InstanceId } })
[pscustomobject]@{ adapters = $adapters; radios = $radios; iface = $iface; nets = $nets; bt = $bt } | ConvertTo-Json -Depth 4 -Compress
`

// netsh çıktısı Windows diline göre İngilizce ya da Türkçe olabilir
const KEYS: Record<keyof WlanInterface, string[]> = {
  name: ['name', 'ad'],
  desc: ['description', 'açıklama'],
  state: ['state', 'durum'],
  ssid: ['ssid'],
  radio: ['radio type', 'radyo türü'],
  band: ['band', 'bant'],
  channel: ['channel', 'kanal'],
  rx: ['receive rate', 'alma hızı'],
  tx: ['transmit rate', 'iletim hızı', 'gönderme hızı'],
  signal: ['signal', 'sinyal']
}

function keyOf(label: string): keyof WlanInterface | null {
  // Türkçe kurala göre küçültmek "SSID"yi "ssıd", "Signal"i "sıgnal" yapar; İ'yi elle çevirip normal küçült
  const l = label.trim().replace(/İ/g, 'i').toLowerCase()
  for (const [k, names] of Object.entries(KEYS)) {
    if (names.some((n) => l === n || l.startsWith(n + ' ('))) return k as keyof WlanInterface
  }
  return null
}

function splitKV(line: string): [string, string] | null {
  const i = line.indexOf(' : ')
  if (i < 0) return null
  return [line.slice(0, i), line.slice(i + 3).trim()]
}

export function parseInterfaces(text: string): WlanInterface[] {
  const list: WlanInterface[] = []
  let cur: WlanInterface | null = null
  for (const line of text.split(/\r?\n/)) {
    const kv = splitKV(line)
    if (!kv) continue
    const key = keyOf(kv[0])
    if (!key) continue
    if (key === 'name') {
      cur = { name: kv[1], desc: null, state: null, ssid: null, radio: null, band: null, channel: null, rx: null, tx: null, signal: null }
      list.push(cur)
    } else if (cur) {
      if (key === 'signal') cur.signal = parseInt(kv[1], 10) || 0
      else if (key === 'ssid' && cur.ssid) continue
      else cur[key] = kv[1]
    }
  }
  return list
}

export function parseNetworks(text: string): { networks: WlanNetwork[]; message: string | null } {
  const networks: WlanNetwork[] = []
  let cur: WlanNetwork | null = null
  for (const line of text.split(/\r?\n/)) {
    const ssid = line.match(/^SSID \d+\s*:\s*(.*)$/)
    if (ssid) {
      cur = { ssid: ssid[1].trim() || '(gizli ağ)', signal: 0, channel: null, band: null }
      networks.push(cur)
      continue
    }
    const kv = splitKV(line)
    if (!kv || !cur) continue
    const key = keyOf(kv[0])
    if (key === 'signal') cur.signal = Math.max(cur.signal, parseInt(kv[1], 10) || 0)
    else if (key === 'channel' && !cur.channel) cur.channel = kv[1]
    else if (key === 'band' && !cur.band) cur.band = kv[1]
  }
  networks.sort((a, b) => b.signal - a.signal)
  let message: string | null = null
  if (!networks.length) {
    message =
      text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s && !splitKV(s) && !/^(interface name|arabirim adı)/i.test(s))
        .join(' ') || null
  }
  return { networks, message }
}

// Bluetooth adaptörü dışındaki sanal/servis kayıtları
const BT_VIRTUAL = /^(BTH|BTHENUM|BTHLE|BTHLEDEVICE|BTHHFENUM|SWD|BTHPAN)\\/i
const BT_PAIRED = /^(BTHENUM\\DEV_|BTHLE\\DEV_)/i

export async function getNetworkReport(): Promise<NetworkReport> {
  const raw = await psJson<{
    adapters: NetAdapter | NetAdapter[]
    radios: RadioInfo | RadioInfo[]
    iface: string
    nets: string
    bt: BtDevice | BtDevice[]
  }>(NETWORK_SCRIPT, 60000)
  if (!raw) throw new Error('Ağ bilgisi okunamadı')
  const bt = arr(raw.bt)
  const { networks, message } = parseNetworks(raw.nets ?? '')
  return {
    adapters: arr(raw.adapters),
    radios: arr(raw.radios),
    wlan: parseInterfaces(raw.iface ?? ''),
    networks,
    scanMessage: message,
    btAdapters: bt.filter((d) => !BT_VIRTUAL.test(d.id)),
    btPaired: bt.filter((d) => BT_PAIRED.test(d.id))
  }
}

/** Windows'un kendi bağlantı testinin adresiyle internet erişimi kontrolü */
export async function checkInternet(): Promise<InternetCheck> {
  const t = performance.now()
  try {
    const res = await net.fetch('http://www.msftconnecttest.com/connecttest.txt', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    const text = await res.text()
    const ms = Math.round(performance.now() - t)
    if (text.trim() !== 'Microsoft Connect Test') return { ok: false, ms, error: 'Yanıt beklenen gibi değil (giriş sayfası olan bir ağ olabilir)' }
    return { ok: true, ms, error: null }
  } catch (e) {
    return { ok: false, ms: null, error: e instanceof Error ? e.message : String(e) }
  }
}

/** 25 MB indirerek kabaca indirme hızı ölçer */
export async function speedTest(): Promise<SpeedResult> {
  const bytesWanted = 25_000_000
  const t = performance.now()
  const res = await net.fetch(`https://speed.cloudflare.com/__down?bytes=${bytesWanted}`, { cache: 'no-store', signal: AbortSignal.timeout(60000) })
  if (!res.ok || !res.body) throw new Error(`Hız testi sunucusu yanıt vermedi (${res.status})`)
  const reader = res.body.getReader()
  let bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
  }
  const seconds = (performance.now() - t) / 1000
  return { mbps: (bytes * 8) / 1e6 / seconds, bytes, seconds }
}
