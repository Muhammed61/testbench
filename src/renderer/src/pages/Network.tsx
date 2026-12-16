import clsx from 'clsx'
import { Bluetooth, Cable, Globe, RefreshCw, Router, Search, Settings2, Wifi } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { BtScanDevice, InternetCheck, NetworkReport, SpeedResult } from '@shared/types'
import { api, useApi } from '@/lib/api'
import { useStore } from '@/lib/store'
import type { PageId } from '@/modules'
import { Button, Card, ErrorBox, Loading, PageHeader, ResultBar, Row, Stat } from '@/components/ui'

const RADIO_TR: Record<string, string> = { On: 'Açık', Off: 'Kapalı', Disabled: 'Devre dışı', Unknown: 'Bilinmiyor' }

function SignalBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-panel-3">
        <div
          className={clsx('h-full rounded-full', value >= 60 ? 'bg-ok' : value >= 35 ? 'bg-warn' : 'bg-bad')}
          style={{ width: `${Math.min(100, value)}%` }}
        />
      </div>
      <span className="w-9 text-right text-xs tabular-nums">%{value}</span>
    </div>
  )
}

const openSettings = (uri: string) => window.open(uri)

export function NetworkPage({ go }: { go: (id: PageId) => void }) {
  const { data, error, loading, reload } = useApi<NetworkReport>('network.info')
  const { autoResult } = useStore()

  // Sayfa açıkken 10 sn'de bir sessizce yenile (Wi-Fi açılınca / kablo takılınca görünsün)
  useEffect(() => {
    const t = setInterval(reload, 10000)
    return () => clearInterval(t)
  }, [reload])

  const wifiRadio = data?.radios.find((r) => r.kind === 'WiFi')
  const btRadio = data?.radios.find((r) => r.kind === 'Bluetooth')
  const wifiAdapters = data?.adapters.filter((a) => a.wifi) ?? []
  const lanAdapters = data?.adapters.filter((a) => !a.wifi) ?? []
  const wlan = data?.wlan[0]
  const connected = !!wlan?.ssid && /connected|bağlı/i.test(wlan.state ?? '') && !/disconnected|bağlı değil/i.test(wlan.state ?? '')

  useEffect(() => {
    if (!data) return
    if (wifiAdapters.length && (connected ? (wlan?.signal ?? 0) >= 40 : data.networks.length > 0))
      autoResult('wifi', 'pass', connected ? `${wlan?.ssid} ağına bağlı, sinyal %${wlan?.signal}` : `${data.networks.length} ağ bulundu`)
    const lanUp = lanAdapters.find((a) => a.status === 'Up')
    if (lanUp) autoResult('ethernet', 'pass', `Bağlantı hızı ${lanUp.speed}`)
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <PageHeader
        title="Wi-Fi ve Bluetooth"
        subtitle="Kablosuz kart, Bluetooth, Ethernet portu ve internet bağlantısı"
        right={
          <>
            <Button onClick={() => go('wifiDoctor')}>
              <Router className="size-4" /> Wi-Fi Analizi
            </Button>
            <Button onClick={reload} disabled={loading}>
              <RefreshCw className={clsx('size-4', loading && 'animate-spin')} /> Yenile
            </Button>
          </>
        }
      />
      {loading && !data && <Loading text="Ağ kartları okunuyor…" />}
      {error && <ErrorBox error={error} />}

      {data && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Wi-Fi kartı"
              value={wifiAdapters.length ? RADIO_TR[wifiRadio?.state ?? ''] ?? 'Var' : 'Bulunamadı'}
              tone={!wifiAdapters.length ? 'fail' : wifiRadio?.state === 'On' ? 'pass' : 'warn'}
              sub={wifiAdapters[0]?.desc}
            />
            <Stat
              label="Bluetooth"
              value={data.btAdapters.length ? RADIO_TR[btRadio?.state ?? ''] ?? 'Var' : 'Bulunamadı'}
              tone={!data.btAdapters.length ? 'fail' : btRadio?.state === 'On' ? 'pass' : 'warn'}
              sub={data.btAdapters[0]?.name}
            />
            <Stat
              label="Ethernet"
              value={lanAdapters.length ? (lanAdapters.some((a) => a.status === 'Up') ? 'Bağlı' : 'Kablo yok') : 'Port yok'}
              tone={lanAdapters.some((a) => a.status === 'Up') ? 'pass' : undefined}
              sub={lanAdapters.find((a) => a.status === 'Up')?.speed}
            />
            <Stat label="Çevredeki ağlar" value={data.networks.length} sub="Wi-Fi taramasında bulunan" />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <WifiCard data={data} connected={connected} radioOff={wifiRadio?.state === 'Off'} />
            <BluetoothCard data={data} radioOff={btRadio?.state === 'Off'} />
            <EthernetCard data={data} />
            <InternetCard />
          </div>
        </>
      )}
    </div>
  )
}

function WifiCard({ data, connected, radioOff }: { data: NetworkReport; connected: boolean; radioOff: boolean }) {
  const wlan = data.wlan[0]
  return (
    <Card
      title={
        <>
          <Wifi className="size-4" /> Wi-Fi
        </>
      }
      right={
        <Button size="sm" variant="ghost" onClick={() => openSettings('ms-settings:network-wifi')}>
          <Settings2 className="size-3.5" /> Wi-Fi ayarları
        </Button>
      }
    >
      <div className="space-y-3">
        {!wlan && <p className="text-sm text-muted">Kablosuz ağ kartı bulunamadı. Sürücü yüklü mü, kart takılı mı kontrol edin.</p>}
        {radioOff && (
          <div className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
            Wi-Fi kapalı. Windows'tan (veya Fn tuşu / uçak modu) açın; sayfa kendiliğinden yenilenir.
          </div>
        )}
        {wlan && (
          <div>
            <Row label="Kart" value={wlan.desc} />
            <Row label="Durum" value={connected ? `Bağlı · ${wlan.ssid}` : wlan.state} />
            {connected && (
              <>
                <Row label="Sinyal" value={<SignalBar value={wlan.signal ?? 0} />} />
                <Row label="Standart / bant" value={[wlan.radio, wlan.band].filter(Boolean).join(' · ') || '—'} />
                <Row label="Kanal" value={wlan.channel} />
                <Row label="Alma / gönderme hızı" value={wlan.rx ? `${wlan.rx} / ${wlan.tx} Mbps` : '—'} />
              </>
            )}
          </div>
        )}
        {wlan && (
          <div>
            <div className="mb-1.5 text-xs font-bold tracking-wider text-subtle uppercase">Çevredeki ağlar</div>
            {data.networks.length === 0 ? (
              <p className="text-xs text-muted">{data.scanMessage || 'Ağ bulunamadı.'}</p>
            ) : (
              <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                {data.networks.slice(0, 20).map((n, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-md px-2 py-1 text-sm hover:bg-panel-2">
                    <span className="min-w-0 flex-1 truncate">{n.ssid}</span>
                    <span className="text-xs text-subtle">{[n.band, n.channel && `k${n.channel}`].filter(Boolean).join(' · ')}</span>
                    <SignalBar value={n.signal} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <ResultBar id="wifi" compact hint="Ağlar bulunursa veya bağlantı sinyali iyiyse otomatik işaretlenir." />
      </div>
    </Card>
  )
}

function BluetoothCard({ data, radioOff }: { data: NetworkReport; radioOff: boolean }) {
  const { autoResult } = useStore()
  const [found, setFound] = useState<BtScanDevice[]>([])
  const [scanning, setScanning] = useState(false)
  const [scanErr, setScanErr] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const off = window.bridge.onBtDevices((list) => setFound(list))
    return () => {
      off()
      if (timer.current) clearTimeout(timer.current)
      api('bt.stopScan').catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    if (found.length) autoResult('bluetooth', 'pass', `Taramada ${found.length} cihaz bulundu`)
  }, [found.length, autoResult])

  const scan = async () => {
    setFound([])
    setScanErr(null)
    setScanning(true)
    timer.current = setTimeout(() => api('bt.stopScan').catch(() => undefined), 12000)
    try {
      const bt = (navigator as unknown as { bluetooth?: { requestDevice: (o: object) => Promise<unknown> } }).bluetooth
      if (!bt) throw new Error('Bu sürümde Bluetooth taraması desteklenmiyor')
      await bt.requestDevice({ acceptAllDevices: true })
    } catch (e) {
      // Tarama süresi dolunca istek iptal edilir, bu beklenen durumdur
      const msg = e instanceof Error ? e.message : String(e)
      if (!/cancel|iptal|chooser|not found|NotFound/i.test(msg)) setScanErr(msg)
    } finally {
      setScanning(false)
    }
  }

  return (
    <Card
      title={
        <>
          <Bluetooth className="size-4" /> Bluetooth
        </>
      }
      right={
        <Button size="sm" variant="ghost" onClick={() => openSettings('ms-settings:bluetooth')}>
          <Settings2 className="size-3.5" /> Bluetooth ayarları
        </Button>
      }
    >
      <div className="space-y-3">
        {data.btAdapters.length === 0 && <p className="text-sm text-muted">Bluetooth adaptörü bulunamadı.</p>}
        {radioOff && (
          <div className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">Bluetooth kapalı. Windows'tan açın.</div>
        )}
        {data.btAdapters.map((a) => (
          <Row key={a.id} label="Adaptör" value={`${a.name} · ${a.status === 'OK' ? 'Çalışıyor' : a.status}`} />
        ))}
        <Row label="Eşleşmiş cihazlar" value={data.btPaired.length ? data.btPaired.map((d) => d.name).join(', ') : 'Yok'} />

        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={scan} disabled={scanning || !data.btAdapters.length}>
            <Search className="size-4" /> {scanning ? 'Taranıyor (12 sn)…' : 'Çevredeki cihazları tara'}
          </Button>
          {scanning && <span className="text-xs text-muted">Yakına Bluetooth'u açık bir telefon koyun.</span>}
        </div>
        {scanErr && <ErrorBox error={scanErr} />}
        {found.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {found.map((d) => (
              <span key={d.deviceId} className="rounded-md border border-ok/50 bg-ok/10 px-2 py-1 text-xs text-ok">
                {d.deviceName || 'Adsız cihaz'}
              </span>
            ))}
          </div>
        )}
        {!scanning && found.length === 0 && <p className="text-xs text-muted">Tarama Bluetooth LE cihazlarını bulur (telefon, saat, kulaklık…).</p>}
        <ResultBar id="bluetooth" compact hint="Taramada cihaz bulununca otomatik işaretlenir." />
      </div>
    </Card>
  )
}

function EthernetCard({ data }: { data: NetworkReport }) {
  const lan = data.adapters.filter((a) => !a.wifi)
  return (
    <Card
      title={
        <>
          <Cable className="size-4" /> Ethernet (LAN)
        </>
      }
    >
      <div className="space-y-3">
        {lan.length === 0 && <p className="text-sm text-muted">Bu cihazda Ethernet portu yok (veya sürücüsü yüklü değil).</p>}
        {lan.map((a) => (
          <div key={a.mac} className="rounded-lg border border-line bg-panel-2 p-3">
            <Row label="Kart" value={a.desc} />
            <Row label="Durum" value={a.status === 'Up' ? <span className="text-ok">Bağlı</span> : 'Kablo takılı değil'} />
            <Row label="Bağlantı hızı" value={a.status === 'Up' ? a.speed : '—'} />
            <Row label="MAC adresi" value={a.mac} />
          </div>
        ))}
        <p className="text-xs text-muted">Kabloyu takınca birkaç saniye içinde "Bağlı" görünmeli. Gigabit portta 1 Gbps beklenir; 100 Mbps kablo veya port sorunu olabilir.</p>
        {lan.length > 0 && <ResultBar id="ethernet" compact />}
      </div>
    </Card>
  )
}

function InternetCard() {
  const [check, setCheck] = useState<InternetCheck | null>(null)
  const [speed, setSpeed] = useState<SpeedResult | null>(null)
  const [busy, setBusy] = useState<'check' | 'speed' | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const run = async (kind: 'check' | 'speed') => {
    setBusy(kind)
    setErr(null)
    try {
      if (kind === 'check') setCheck(await api<InternetCheck>('network.internet'))
      else setSpeed(await api<SpeedResult>('network.speed'))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card
      title={
        <>
          <Globe className="size-4" /> İnternet
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex gap-2">
          <Button onClick={() => run('check')} disabled={busy !== null} className="flex-1">
            {busy === 'check' ? 'Kontrol ediliyor…' : 'Bağlantıyı kontrol et'}
          </Button>
          <Button onClick={() => run('speed')} disabled={busy !== null} className="flex-1">
            {busy === 'speed' ? 'Ölçülüyor…' : 'İndirme hızını ölç'}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Stat
            label="Bağlantı"
            value={check ? (check.ok ? 'Var' : 'Yok') : '—'}
            tone={check ? (check.ok ? 'pass' : 'fail') : undefined}
            sub={check?.ms != null ? `${check.ms} ms` : check?.error ?? undefined}
          />
          <Stat label="İndirme hızı" value={speed ? `${speed.mbps.toFixed(1)} Mbps` : '—'} sub={speed ? `${(speed.bytes / 1e6).toFixed(0)} MB, ${speed.seconds.toFixed(1)} sn` : undefined} />
        </div>
        {err && <ErrorBox error={err} />}
        <p className="text-xs text-muted">Wi-Fi kartını test etmek için Ethernet kablosunu çıkarıp yalnızca Wi-Fi ile ölçün.</p>
      </div>
    </Card>
  )
}
