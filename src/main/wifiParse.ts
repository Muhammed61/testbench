// netsh wlan çıktılarını ayrıştırır. Windows diline göre etiketler İngilizce ya da Türkçe olabilir.
// (Electron'a bağımlı değil: örnek çıktılarla ayrıca test edilebilsin)
import type { WifiBand, WifiBss, WifiConnection, WifiDriver } from '@shared/types'

type Key =
  | 'name'
  | 'desc'
  | 'state'
  | 'ssid'
  | 'bssid'
  | 'signal'
  | 'rssi'
  | 'radio'
  | 'band'
  | 'channel'
  | 'rx'
  | 'tx'
  | 'auth'
  | 'stations'
  | 'utilization'
  | 'driver'
  | 'vendor'
  | 'date'
  | 'version'
  | 'radios'

const LABELS: Record<Key, string[]> = {
  name: ['name', 'ad'],
  desc: ['description', 'açıklama'],
  state: ['state', 'durum'],
  ssid: ['ssid'],
  bssid: ['bssid', 'ap bssid'],
  signal: ['signal', 'sinyal'],
  rssi: ['rssi'],
  radio: ['radio type', 'radyo türü', 'radyo tipi'],
  band: ['band', 'bant'],
  channel: ['channel', 'kanal'],
  rx: ['receive rate', 'alma hızı', 'alım hızı'],
  tx: ['transmit rate', 'iletim hızı', 'gönderme hızı', 'aktarım hızı'],
  auth: ['authentication', 'kimlik doğrulama', 'kimlik doğrulaması'],
  stations: ['connected stations', 'bağlı istasyonlar'],
  utilization: ['channel utilization', 'kanal kullanımı'],
  driver: ['driver', 'sürücü'],
  vendor: ['vendor', 'satıcı'],
  date: ['date', 'tarih'],
  version: ['version', 'sürüm'],
  radios: ['radio types supported', 'desteklenen radyo türleri']
}

/** "Receive rate (Mbps)" → "receive rate", "BSSID 1" → "bssid" */
function norm(label: string): string {
  return label
    .trim()
    // Türkçe kurala göre küçültmek "SSID"yi "ssıd" yapar; İ'yi elle çevirip normal küçült
    .replace(/İ/g, 'i')
    .toLowerCase()
    .replace(/\s*\(.*\)\s*$/, '')
    .replace(/\s+\d+$/, '')
    .replace(/\s+/g, ' ')
}

function keyOf(label: string): Key | null {
  const l = norm(label)
  for (const [k, names] of Object.entries(LABELS) as [Key, string[]][]) if (names.includes(l)) return k
  return null
}

/** "Etiket   : değer" satırı (Bss Load altındaki "Etiket:   değer" satırları da) */
function splitKV(line: string): [string, string] | null {
  const m = line.match(/^\s*([^:]+?)\s*:\s*(.*)$/)
  if (!m) return null
  // MAC adresi gibi değerlerde de ':' geçer, ilk ':' etiketi ayırır
  return [m[1], m[2].trim()]
}

const pct = (v: string) => {
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : 0
}

/** Windows sinyal kalitesinden yaklaşık dBm: %100 ≈ -50 dBm, %0 ≈ -100 dBm */
export const pctToDbm = (p: number) => Math.round(p / 2 - 100)

export function bandOf(text: string | null, channel: number | null): WifiBand | null {
  if (text) {
    if (/2[.,]4/.test(text)) return '2.4'
    if (/\b6\s*GHz/i.test(text)) return '6'
    if (/\b5\s*GHz/i.test(text)) return '5'
  }
  if (channel == null) return null
  return channel <= 14 ? '2.4' : '5'
}

const num = (v: string) => {
  const n = parseFloat(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function parseConnection(text: string): { adapter: string | null; connection: WifiConnection | null; radioOff: boolean } {
  const f: Partial<Record<Key, string>> = {}
  for (const line of text.split(/\r?\n/)) {
    const kv = splitKV(line)
    if (!kv) continue
    const k = keyOf(kv[0])
    // Birden çok kart varsa ilkini al
    if (k && f[k] == null) f[k] = kv[1]
  }
  const radioOff = /software off|yazılım kapalı|yazılım: kapalı/i.test(text)
  const state = f.state ?? ''
  const connected = !!f.ssid && /connected|bağlı/i.test(state) && !/disconnected|bağlı değil|bağlantı kesildi/i.test(state)
  if (!connected) return { adapter: f.desc ?? null, connection: null, radioOff }
  const signal = pct(f.signal ?? '0')
  const channel = f.channel ? parseInt(f.channel, 10) || null : null
  const rssi = f.rssi ? parseInt(f.rssi, 10) : NaN
  return {
    adapter: f.desc ?? null,
    radioOff,
    connection: {
      ssid: f.ssid!,
      bssid: f.bssid ?? null,
      signal,
      dbm: Number.isFinite(rssi) && rssi < 0 ? rssi : pctToDbm(signal),
      channel,
      band: bandOf(f.band ?? null, channel),
      radio: f.radio ?? null,
      auth: f.auth ?? null,
      rx: f.rx ? num(f.rx) : null,
      tx: f.tx ? num(f.tx) : null
    }
  }
}

export function parseBss(text: string): { bss: WifiBss[]; message: string | null } {
  const bss: WifiBss[] = []
  let ssid = ''
  let auth: string | null = null
  let cur: WifiBss | null = null
  for (const line of text.split(/\r?\n/)) {
    const ssidLine = line.match(/^SSID \d+\s*:\s*(.*)$/)
    if (ssidLine) {
      ssid = ssidLine[1].trim()
      auth = null
      cur = null
      continue
    }
    const kv = splitKV(line)
    if (!kv) continue
    const k = keyOf(kv[0])
    if (k === 'bssid') {
      cur = { ssid: ssid || '(gizli ağ)', bssid: kv[1], signal: 0, dbm: -100, channel: null, band: null, radio: null, auth, utilization: null, stations: null }
      bss.push(cur)
    } else if (k === 'auth' && !cur) auth = kv[1]
    else if (cur) {
      if (k === 'signal') {
        cur.signal = pct(kv[1])
        cur.dbm = pctToDbm(cur.signal)
      } else if (k === 'rssi') {
        const r = parseInt(kv[1], 10)
        if (r < 0) cur.dbm = r
      } else if (k === 'channel') cur.channel = parseInt(kv[1], 10) || null
      else if (k === 'band') cur.band = bandOf(kv[1], null)
      else if (k === 'radio') cur.radio = kv[1]
      else if (k === 'stations') cur.stations = parseInt(kv[1], 10)
      else if (k === 'utilization') {
        // "52 (20 %)" → yüzde parantez içinde
        const m = kv[1].match(/\((\d+)\s*%\)/)
        cur.utilization = m ? parseInt(m[1], 10) : null
      }
    }
  }
  for (const b of bss) if (!b.band) b.band = bandOf(null, b.channel)
  bss.sort((a, b) => b.signal - a.signal)

  let message: string | null = null
  if (!bss.length) {
    message =
      text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s && !splitKV(s))
        .join(' ') || null
  }
  return { bss, message }
}

export function parseDriver(text: string): WifiDriver | null {
  const f: Partial<Record<Key, string>> = {}
  for (const line of text.split(/\r?\n/)) {
    const kv = splitKV(line)
    if (!kv) continue
    const k = keyOf(kv[0])
    if (k && f[k] == null) f[k] = kv[1]
  }
  if (!f.driver && !f.vendor) return null
  const y = f.date?.match(/(19|20)\d{2}/)
  return {
    name: f.driver ?? null,
    vendor: f.vendor ?? null,
    date: f.date ?? null,
    year: y ? parseInt(y[0], 10) : null,
    version: f.version ?? null,
    radios: (f.radios ?? '').split(/\s+/).filter((r) => /^802\.11/.test(r))
  }
}
