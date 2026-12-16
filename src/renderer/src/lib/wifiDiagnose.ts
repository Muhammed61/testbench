// Wi-Fi teşhisi: ölçümlerden sorunları ve önerileri çıkarır (saf fonksiyonlar, arayüzden bağımsız)
import type { PingStats, WifiBand, WifiBss, WifiReport } from '@shared/types'

export type Level = 'bad' | 'warn' | 'ok' | 'info'

export interface Finding {
  level: Level
  title: string
  detail: string
  /** Arayüzde gösterilecek düğme */
  action?: 'wifiSettings' | 'locationSettings' | 'router' | 'ping'
}

export interface ChannelInfo {
  channel: number
  /** Bu kanalı etkileyen komşu ağ sayısı (güçlü olanlar) */
  neighbors: number
  /** Parazit puanı (komşuların sinyal gücüne ve kanal yakınlığına göre) */
  score: number
  mine: boolean
}

export interface ChannelAnalysis {
  band: WifiBand
  channels: ChannelInfo[]
  current: number | null
  best: number | null
}

/** 802.11 türünden Wi-Fi nesli */
export function wifiGen(radio: string | null | undefined, band?: WifiBand | null): string | null {
  if (!radio) return null
  const r = radio.toLowerCase()
  if (r.includes('802.11be')) return 'Wi-Fi 7'
  if (r.includes('802.11ax')) return band === '6' ? 'Wi-Fi 6E' : 'Wi-Fi 6'
  if (r.includes('802.11ac')) return 'Wi-Fi 5'
  if (r.includes('802.11n')) return 'Wi-Fi 4'
  if (/802\.11[abg]\b/.test(r)) return 'Eski (Wi-Fi 1-3)'
  return null
}

export function signalLabel(p: number): { text: string; level: Level } {
  if (p >= 70) return { text: 'Güçlü', level: 'ok' }
  if (p >= 50) return { text: 'İyi', level: 'ok' }
  if (p >= 30) return { text: 'Zayıf', level: 'warn' }
  return { text: 'Çok zayıf', level: 'bad' }
}

const CH24 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
// Sürekli izinli (radar kontrolü gerektirmeyen) 5 GHz kanalları ve 80 MHz blokları
const CH5_SAFE = [36, 40, 44, 48]
const BLOCKS5 = [
  [36, 48],
  [52, 64],
  [100, 112],
  [116, 128],
  [132, 144],
  [149, 161]
]
const block5 = (c: number) => BLOCKS5.findIndex(([a, b]) => c >= a && c <= b)

/** Kendi ağın dışındaki, belirli banttaki yayın noktaları */
function neighborsOf(bss: WifiBss[], band: WifiBand, ownSsid: string | null) {
  return bss.filter((b) => b.band === band && b.channel != null && (!ownSsid || b.ssid !== ownSsid))
}

export function analyzeChannels(r: WifiReport, band: WifiBand): ChannelAnalysis | null {
  const own = r.connection?.ssid ?? null
  const nb = neighborsOf(r.bss, band, own)
  const ownBss = r.bss.filter((b) => b.band === band && own && b.ssid === own)
  const current = r.connection?.band === band ? r.connection.channel : (ownBss[0]?.channel ?? null)
  if (!nb.length && current == null) return null

  if (band === '2.4') {
    // 2.4 GHz'de kanallar üst üste biner: 4 kanal ötesine kadar etkiler
    const channels = CH24.map((c) => {
      let score = 0
      let neighbors = 0
      for (const b of nb) {
        const d = Math.abs(b.channel! - c)
        if (d >= 5) continue
        score += ((5 - d) / 5) * (b.signal / 100)
        if (d <= 2 && b.signal >= 25) neighbors++
      }
      return { channel: c, neighbors, score: Math.round(score * 100) / 100, mine: c === current }
    })
    const best = [1, 6, 11].reduce((a, c) => (channels[c - 1].score < channels[a - 1].score ? c : a), 1)
    return { band, channels, current, best }
  }

  // 5 GHz: aynı kanal tam, aynı 80 MHz bloğu yarım etki
  const seen = new Set<number>([...CH5_SAFE, ...nb.map((b) => b.channel!), ...(current ? [current] : [])])
  const channels = [...seen]
    .sort((a, b) => a - b)
    .map((c) => {
      let score = 0
      let neighbors = 0
      for (const b of nb) {
        if (b.channel === c) {
          score += b.signal / 100
          if (b.signal >= 25) neighbors++
        } else if (block5(b.channel!) >= 0 && block5(b.channel!) === block5(c)) score += (b.signal / 100) * 0.5
      }
      return { channel: c, neighbors, score: Math.round(score * 100) / 100, mine: c === current }
    })
  const safe = channels.filter((c) => CH5_SAFE.includes(c.channel))
  const best = safe.reduce((a, c) => (c.score < a.score ? c : a), safe[0]).channel
  return { band, channels, current, best }
}

export function diagnose(r: WifiReport, ping: { gw: PingStats | null; net: PingStats | null }): Finding[] {
  const f: Finding[] = []
  const c = r.connection
  const drv = r.driver

  if (!r.adapter && !drv) {
    f.push({ level: 'bad', title: 'Wi-Fi kartı bulunamadı', detail: 'Bilgisayarda kablosuz ağ kartı görünmüyor. Kart takılı mı, sürücüsü yüklü mü kontrol edin.' })
    return f
  }
  if (r.radioOff) {
    f.push({
      level: 'bad',
      title: "Wi-Fi Windows'tan kapalı",
      detail: "Ölçüm yapabilmek için Wi-Fi'ı açıp ev ağınıza bağlanın.",
      action: 'wifiSettings'
    })
  } else if (!c) {
    f.push({ level: 'info', title: 'Bir Wi-Fi ağına bağlı değil', detail: 'Sinyal ve hız ölçümü için ölçmek istediğiniz ağa (ev modeminize) bağlanın.', action: 'wifiSettings' })
  }
  if (!r.radioOff && !r.bss.length && r.scanMessage) {
    const loc = /konum|location/i.test(r.scanMessage)
    f.push({
      level: 'warn',
      title: 'Çevredeki ağlar listelenemedi',
      detail: loc
        ? 'Windows, ağ listesini vermek için konum izni istiyor. Ayarlar > Gizlilik > Konum bölümünden konum hizmetlerini açın.'
        : r.scanMessage,
      action: loc ? 'locationSettings' : undefined
    })
  }

  // ---- Sinyal
  if (c) {
    const s = signalLabel(c.signal)
    const bandTxt = c.band ? `${c.band} GHz` : ''
    if (s.level === 'ok') {
      f.push({ level: 'ok', title: `Sinyal ${s.text.toLowerCase()} (%${c.signal}, ${c.dbm} dBm)`, detail: `${c.ssid} ağına ${bandTxt} bandında bağlı.` })
    } else {
      f.push({
        level: s.level,
        title: `Sinyal ${s.text.toLowerCase()} (%${c.signal}, ${c.dbm} dBm)`,
        detail:
          'Modemden uzak olabilirsiniz ya da arada sinyali kesen duvar / eşya var. Aşağıdaki "Oda oda ölçüm" ile sinyalin nerede düştüğünü bulun.'
      })
    }

    // ---- Bant seçimi
    const own = r.bss.filter((b) => b.ssid === c.ssid)
    const own24 = own.filter((b) => b.band === '2.4').sort((a, b) => b.signal - a.signal)[0]
    const own5 = own.filter((b) => b.band === '5').sort((a, b) => b.signal - a.signal)[0]
    if (c.band === '5' && c.signal < 50) {
      f.push({
        level: 'warn',
        title: '5 GHz uzak odalara zor ulaşır',
        detail: own24
          ? `Bu odada modemin 2.4 GHz yayını daha güçlü (%${own24.signal}). Uzak odalarda 2.4 GHz kullanın; modem ayarlarından iki banda ayrı ad verirseniz seçebilirsiniz.`
          : '5 GHz hızlıdır ama duvarlardan zor geçer. Uzak odalarda modemin 2.4 GHz ağına bağlanın.'
      })
    }
    // Yakındayken 5 GHz önerisi (kart 5 GHz destekliyorsa)
    if (c.band === '2.4' && c.signal >= 70 && drv?.radios.some((x) => /802\.11(ac|ax|be)/.test(x))) {
      f.push({
        level: 'info',
        title: 'Modeme yakınsınız: 5 GHz daha hızlı olur',
        detail: own5
          ? `Modemin 5 GHz yayını burada %${own5.signal}. Yakın odalarda 5 GHz'e geçmek hızı belirgin artırır.`
          : 'Modem 5 GHz yayın yapıyorsa yakın odalarda ona bağlanmak hızı artırır.'
      })
    }

    // ---- Bağlantı hızı
    if (c.rx != null && c.rx < 30) {
      f.push({
        level: 'warn',
        title: `Bağlantı hızı düşük (${c.rx} Mbps)`,
        detail: 'Zayıf sinyal, kalabalık kanal ya da eski Wi-Fi kartı bağlantı hızını düşürür.'
      })
    }
  }

  // ---- Kanal kalabalığı
  const band = c?.band ?? null
  if (band === '2.4' || band === '5') {
    const a = analyzeChannels(r, band)
    // Modem kanal doluluğunu bildiriyorsa (Bss Load)
    const mine = c ? r.bss.find((b) => (b.bssid === c.bssid || b.ssid === c.ssid) && b.band === band && b.utilization != null) : undefined
    const busy = !!mine && mine.utilization! >= 60
    if (busy) {
      f.push({
        level: 'warn',
        title: `Kanal %${mine!.utilization} dolu`,
        detail: `Modem, kanalın büyük kısmının kullanımda olduğunu bildiriyor${mine!.stations != null ? ` (${mine!.stations} bağlı cihaz)` : ''}. ${
          band === '2.4' ? "Kanal değiştirmek ya da 5 GHz'e geçmek rahatlatır." : 'Modem ayarlarından başka bir kanal seçmek rahatlatır.'
        }`,
        action: 'router'
      })
    }
    if (a && a.current != null) {
      const cur = a.channels.find((x) => x.channel === a.current)
      const best = a.channels.find((x) => x.channel === a.best)
      if (band === '2.4' && ![1, 6, 11].includes(a.current)) {
        f.push({
          level: 'warn',
          title: `Kanal ${a.current} komşu kanallarla çakışıyor`,
          detail: `2.4 GHz'de sadece 1, 6 ve 11 birbirine karışmaz. Modem ayarlarından kanalı ${a.best} yapın.`,
          action: 'router'
        })
      } else if (cur && cur.neighbors >= 3) {
        f.push({
          level: 'warn',
          title: `Kanalınızda ${cur.neighbors} komşu ağ var`,
          detail:
            best && best.channel !== a.current && best.score < cur.score * 0.7
              ? `Komşu ağlar aynı kanalda yayın yapınca sinyal karışır ve menzil düşer. Modem ayarlarından kanalı ${a.best} yapın (en boş kanal).`
              : band === '2.4'
                ? 'Çevrede çok ağ var; tüm kanallar dolu. Yakın odalarda 5 GHz bandını kullanmak en iyi çözümdür.'
                : 'Çevrede çok 5 GHz ağı var. Modem ayarlarından daha boş bir kanal deneyin.',
          action: 'router'
        })
      } else if (cur && best && best.channel !== a.current && cur.score - best.score >= 0.8) {
        f.push({
          level: 'info',
          title: `Daha boş bir kanal var: ${a.best}`,
          detail: `Şu anki kanal ${a.current}. Modem ayarlarından kanalı ${a.best} yaparsanız komşu ağlardan daha az etkilenirsiniz.`,
          action: 'router'
        })
      } else if (!busy) {
        f.push({ level: 'ok', title: `Kanal ${a.current} uygun`, detail: 'Kanalınızda karışıklığa yol açacak kadar komşu ağ yok.' })
      }
    }
  }

  // ---- Ping
  const { gw, net } = ping
  if (gw) {
    const loss = gw.sent ? (gw.lost / gw.sent) * 100 : 0
    if (loss >= 5) {
      f.push({ level: 'bad', title: `Modemle bağlantıda %${Math.round(loss)} paket kaybı`, detail: 'Wi-Fi bağlantısı kopup duruyor. Sinyal zayıflığı ya da parazit var; modeme yaklaşınca düzeliyorsa sorun menzildir.' })
    } else if (loss >= 1 || (gw.avg ?? 0) > 30 || (gw.jitter ?? 0) > 20) {
      f.push({
        level: 'warn',
        title: 'Modemle bağlantı dalgalı',
        detail: `Modeme gecikme ortalama ${gw.avg ?? '—'} ms, dalgalanma ${gw.jitter ?? '—'} ms${gw.lost ? `, ${gw.lost} paket kayıp` : ''}. Wi-Fi'da parazit ya da zayıf sinyal var (normalde 10 ms altı).`
      })
    } else {
      f.push({ level: 'ok', title: `Modemle bağlantı sağlam (${gw.avg} ms)`, detail: 'Bilgisayar ile modem arasında paket kaybı yok, gecikme düşük.' })
    }
    if (net && loss < 1) {
      const nloss = net.sent ? (net.lost / net.sent) * 100 : 0
      if (nloss >= 2 || (net.avg ?? 0) > 120) {
        f.push({
          level: 'warn',
          title: "Wi-Fi iyi, sorun internet hattında",
          detail: `Modeme bağlantı sağlam ama internete gecikme ${net.avg ?? '—'} ms${net.lost ? `, ${net.lost} paket kayıp` : ''}. Sorun modemin internet hattında ya da servis sağlayıcıda olabilir.`
        })
      }
    }
  } else if (c && r.gateway) {
    f.push({ level: 'info', title: 'Bağlantı kalitesi ölçülmedi', detail: 'Modeme ping atarak paket kaybı ve gecikmeyi ölçün.', action: 'ping' })
  }

  // ---- Kart ve sürücü
  if (drv) {
    const modern = drv.radios.some((x) => /802\.11(ac|ax|be)/.test(x))
    if (drv.radios.length && !modern) {
      f.push({
        level: 'warn',
        title: `Wi-Fi kartı eski standart (${wifiGen(drv.radios[drv.radios.length - 1]) ?? drv.radios.join(', ')})`,
        detail:
          'Bu kart sadece 2.4 GHz ve 802.11n destekliyor: hem menzili hem hızı sınırlı. Yeni bir Wi-Fi 6 kart (USB ya da PCIe) menzili ve hızı belirgin artırır.'
      })
    }
    const age = drv.year ? new Date().getFullYear() - drv.year : 0
    if (age >= 5) {
      f.push({
        level: 'warn',
        title: `Wi-Fi sürücüsü ${drv.year} yılından`,
        detail: `${age} yıllık sürücü kullanılıyor${drv.vendor ? ` (${drv.vendor})` : ''}. Kart üreticisinin sitesinden ya da Windows Update'ten güncel sürücü yükleyin; güncel değilse kartı değiştirmek gerekebilir.`
      })
    }
  }
  if (r.adapter && /usb/i.test(r.adapter)) {
    f.push({
      level: 'info',
      title: 'USB Wi-Fi kartı kullanılıyor',
      detail:
        'Kart kasanın arkasına takılıysa metal kasa ve masa sinyali keser. Bir USB uzatma kablosuyla kartı masanın üstüne, modem tarafına almak çoğu zaman sinyali belirgin artırır.'
    })
  }

  const order: Record<Level, number> = { bad: 0, warn: 1, info: 2, ok: 3 }
  return f.sort((a, b) => order[a.level] - order[b.level])
}

export const TIPS = [
  'Modemi evin ortasına ve yüksek bir yere koyun. Dolap içine, televizyon arkasına ya da yere koymayın.',
  'Mikrodalga fırın, akvaryum, ayna, beton / çelik duvar ve büyük metal eşyalar sinyali keser; modemi bunlardan uzak tutun.',
  'Modemin dış antenleri varsa birini dik, birini yatay konuma getirin.',
  'Modemi arada bir yeniden başlatın ve modem yazılımını güncel tutun.',
  "Kalabalık apartmanda 2.4 GHz kanal genişliğini 20 MHz yapın ve kanalı 1, 6, 11'den en boş olanına ayarlayın.",
  'Uzak odalar için mesh Wi-Fi sistemi, sinyal güçlendirici (repeater) ya da powerline adaptör kullanın.',
  'Modem eskiyse (Wi-Fi 4 / 802.11n) servis sağlayıcınızdan Wi-Fi 5 ya da Wi-Fi 6 destekli modem isteyin.'
]
