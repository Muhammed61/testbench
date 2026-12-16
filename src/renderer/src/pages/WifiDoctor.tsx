import clsx from 'clsx'
import { Activity, CircleCheck, CircleX, Info, MapPin, Radio, RefreshCw, Router, Settings2, Trash2, TriangleExclamationPoint, Wifi } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { PingStats, WifiConnection, WifiReport } from '@shared/types'
import { api, useApi } from '@/lib/api'
import { analyzeChannels, diagnose, signalLabel, TIPS, wifiGen, type ChannelAnalysis, type Finding, type Level } from '@/lib/wifiDiagnose'
import { Button, Card, ErrorBox, Loading, PageHeader, Row } from '@/components/ui'

const LEVEL_ICON: Record<Level, typeof Info> = { bad: CircleX, warn: TriangleExclamationPoint, info: Info, ok: CircleCheck }
const LEVEL_CLS: Record<Level, string> = {
  bad: 'border-bad/40 bg-bad/8 [&_svg]:text-bad',
  warn: 'border-warn/40 bg-warn/8 [&_svg]:text-warn',
  info: 'border-line-strong bg-panel-2 [&_svg]:text-accent',
  ok: 'border-ok/30 bg-ok/8 [&_svg]:text-ok'
}

interface RoomMeasure {
  room: string
  signal: number
  dbm: number
  band: string | null
  channel: number | null
  at: number
}

const ROOMS_KEY = 'pctest.wifiRooms'

export function WifiDoctorPage() {
  const { data: r, error, loading, reload } = useApi<WifiReport>('wifi.report')
  const [ping, setPing] = useState<{ gw: PingStats | null; net: PingStats | null }>({ gw: null, net: null })
  const [pinging, setPinging] = useState(false)
  const [pingError, setPingError] = useState<string | null>(null)

  const findings = useMemo(() => (r ? diagnose(r, ping) : []), [r, ping])
  const ch24 = useMemo(() => (r ? analyzeChannels(r, '2.4') : null), [r])
  const ch5 = useMemo(() => (r ? analyzeChannels(r, '5') : null), [r])

  const runPing = async () => {
    if (!r?.gateway) return
    setPinging(true)
    setPingError(null)
    try {
      const [gw, net] = await Promise.all([api<PingStats>('wifi.ping', r.gateway, 30), api<PingStats>('wifi.ping', '1.1.1.1', 30)])
      setPing({ gw, net })
    } catch (e) {
      setPingError(e instanceof Error ? e.message : String(e))
    } finally {
      setPinging(false)
    }
  }

  const act = (a: Finding['action']) => {
    if (a === 'wifiSettings') api('wifi.openSettings', 'wifi').catch(() => undefined)
    else if (a === 'locationSettings') api('wifi.openSettings', 'location').catch(() => undefined)
    else if (a === 'router' && r?.gateway) api('wifi.openRouter', r.gateway).catch(() => undefined)
    else if (a === 'ping') runPing()
  }
  const actionLabel: Record<NonNullable<Finding['action']>, string> = {
    wifiSettings: 'Wi-Fi ayarlarını aç',
    locationSettings: 'Konum ayarlarını aç',
    router: 'Modem ayarlarını aç',
    ping: 'Şimdi ölç'
  }

  const c = r?.connection

  return (
    <div>
      <PageHeader
        title="Wi-Fi Analizi"
        subtitle="Sinyal neden zayıf? Kanal, bant, modem bağlantısı ve kart kontrolü"
        right={
          <Button onClick={() => reload()} disabled={loading}>
            <RefreshCw className={clsx('size-4', loading && 'animate-spin')} /> Yeniden tara
          </Button>
        }
      />

      {loading && !r ? (
        <Card>
          <Loading text="Wi-Fi ağları taranıyor (5 sn kadar)…" />
        </Card>
      ) : error ? (
        <ErrorBox error={error} />
      ) : r ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card
              title={
                <>
                  <Wifi className="size-4" /> Bağlantı
                </>
              }
            >
              {c ? (
                <div className="flex gap-5">
                  <SignalGauge value={c.signal} dbm={c.dbm} />
                  <div className="min-w-0 flex-1">
                    <Row label="Ağ adı" value={c.ssid} />
                    <Row label="Bant / kanal" value={`${c.band ? `${c.band} GHz` : '—'} · kanal ${c.channel ?? '—'}`} />
                    <Row label="Standart" value={[wifiGen(c.radio, c.band), c.radio].filter(Boolean).join(' · ') || '—'} />
                    <Row label="Bağlantı hızı" value={c.rx != null ? `${c.rx} / ${c.tx ?? '—'} Mbps` : '—'} />
                    <Row
                      label="Modem"
                      value={
                        r.gateway ? (
                          <button className="text-accent hover:underline" onClick={() => api('wifi.openRouter', r.gateway).catch(() => undefined)}>
                            {r.gateway} (ayarlar)
                          </button>
                        ) : (
                          '—'
                        )
                      }
                    />
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted">{r.radioOff ? "Wi-Fi Windows'tan kapalı." : 'Bir Wi-Fi ağına bağlı değil.'}</p>
              )}
            </Card>

            <Card
              title={
                <>
                  <Radio className="size-4" /> Wi-Fi kartı
                </>
              }
            >
              <Row label="Kart" value={r.adapter ?? r.driver?.name} />
              <Row label="Üretici" value={r.driver?.vendor} />
              <Row
                label="Desteklediği standartlar"
                value={r.driver?.radios.length ? `${r.driver.radios.join(' ')} (${wifiGen(r.driver.radios[r.driver.radios.length - 1])} en fazla)` : '—'}
              />
              <Row label="Sürücü" value={r.driver ? `${r.driver.version ?? '—'} · ${r.driver.date ?? '—'}` : '—'} />
            </Card>
          </div>

          <Card
            title={
              <>
                <Activity className="size-4" /> Teşhis ve öneriler
              </>
            }
            right={
              c &&
              r.gateway && (
                <Button size="sm" onClick={runPing} disabled={pinging}>
                  <RefreshCw className={clsx('size-3.5', pinging && 'animate-spin')} />
                  {pinging ? 'Ölçülüyor (10 sn)…' : ping.gw ? 'Bağlantıyı tekrar ölç' : 'Bağlantı kalitesini ölç'}
                </Button>
              )
            }
          >
            {pingError && <ErrorBox error={pingError} />}
            {ping.gw && (
              <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <PingBox title={`Modem (${ping.gw.host})`} p={ping.gw} good={10} />
                {ping.net && <PingBox title="İnternet (1.1.1.1)" p={ping.net} good={40} />}
              </div>
            )}
            <div className="space-y-2">
              {findings.map((f, i) => {
                const Icon = LEVEL_ICON[f.level]
                return (
                  <div key={i} className={clsx('flex gap-3 rounded-lg border px-3 py-2.5', LEVEL_CLS[f.level])}>
                    <Icon className="mt-0.5 size-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">{f.title}</div>
                      <div className="mt-0.5 text-xs text-muted">{f.detail}</div>
                    </div>
                    {f.action && (f.action !== 'router' || r.gateway) && (
                      <Button size="sm" variant="outline" className="shrink-0 self-center" onClick={() => act(f.action)}>
                        {f.action === 'router' ? <Router className="size-3.5" /> : <Settings2 className="size-3.5" />}
                        {actionLabel[f.action]}
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChannelCard title="2.4 GHz kanalları" a={ch24} />
            <ChannelCard title="5 GHz kanalları" a={ch5} />
          </div>

          <RoomSurvey disabled={!c} />

          <NetworksCard r={r} />

          <Card title="Sinyali güçlendirmek için">
            <ul className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm text-muted md:grid-cols-2">
              {TIPS.map((t) => (
                <li key={t} className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                  {t}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------- Parçalar

const LEVEL_COLOR: Record<Level, string> = { ok: 'var(--ok)', info: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)' }

function SignalGauge({ value, dbm, size = 112 }: { value: number; dbm: number; size?: number }) {
  const s = signalLabel(value)
  const r = 42
  const len = Math.PI * r
  return (
    <div className="flex shrink-0 flex-col items-center" style={{ width: size }}>
      <svg viewBox="0 0 100 58" className="w-full">
        <path d="M8 50 A42 42 0 0 1 92 50" fill="none" stroke="var(--panel-3)" strokeWidth={9} strokeLinecap="round" />
        <path
          d="M8 50 A42 42 0 0 1 92 50"
          fill="none"
          stroke={LEVEL_COLOR[s.level]}
          strokeWidth={9}
          strokeLinecap="round"
          strokeDasharray={`${(len * Math.max(2, value)) / 100} ${len}`}
        />
        <text x={50} y={46} textAnchor="middle" className="fill-fg text-[19px] font-bold">
          %{value}
        </text>
      </svg>
      <div className="text-sm font-semibold" style={{ color: LEVEL_COLOR[s.level] }}>
        {s.text}
      </div>
      <div className="text-xs text-subtle">{dbm} dBm</div>
    </div>
  )
}

function PingBox({ title, p, good }: { title: string; p: PingStats; good: number }) {
  const loss = p.sent ? Math.round((p.lost / p.sent) * 100) : 0
  const bad = loss >= 5 || p.avg == null
  const warn = !bad && (loss >= 1 || (p.avg ?? 0) > good * 3 || (p.jitter ?? 0) > 20)
  return (
    <div className={clsx('rounded-lg border px-3 py-2.5', bad ? 'border-bad/40 bg-bad/8' : warn ? 'border-warn/40 bg-warn/8' : 'border-ok/30 bg-ok/8')}>
      <div className="text-xs font-semibold text-muted">{title}</div>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span>
          Gecikme <b className="tabular-nums">{p.avg != null ? `${p.avg} ms` : '—'}</b>
        </span>
        <span>
          Dalgalanma <b className="tabular-nums">{p.jitter != null ? `${p.jitter} ms` : '—'}</b>
        </span>
        <span>
          Kayıp{' '}
          <b className={clsx('tabular-nums', loss > 0 && 'text-bad')}>
            {p.lost}/{p.sent}
          </b>
        </span>
      </div>
    </div>
  )
}

function ChannelCard({ title, a }: { title: string; a: ChannelAnalysis | null }) {
  if (!a) {
    return (
      <Card title={title}>
        <p className="text-sm text-muted">Bu bantta ağ görünmüyor.</p>
      </Card>
    )
  }
  const max = Math.max(1, ...a.channels.map((c) => c.score))
  return (
    <Card
      title={title}
      right={
        a.best != null && (
          <span className="text-xs text-muted">
            En boş kanal: <b className="text-ok">{a.best}</b>
            {a.current != null && (
              <>
                {' '}
                · sizinki: <b className="text-fg">{a.current}</b>
              </>
            )}
          </span>
        )
      }
    >
      <div className="flex h-32 items-end gap-1">
        {a.channels.map((c) => (
          <div key={c.channel} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`Kanal ${c.channel}: ${c.neighbors} güçlü komşu ağ`}>
            <span className="text-[10px] text-subtle tabular-nums">{c.neighbors || ''}</span>
            <div
              className={clsx('w-full rounded-t', c.mine ? 'bg-accent' : c.channel === a.best ? 'bg-ok' : 'bg-panel-3')}
              style={{ height: `${Math.max(3, (c.score / max) * 100)}%` }}
            />
            <span className={clsx('text-[10px] tabular-nums', c.mine ? 'font-bold text-accent' : 'text-subtle')}>{c.channel}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent" /> Sizin kanalınız
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-ok" /> Önerilen
        </span>
        <span>Çubuk yüksekliği: komşu ağlardan gelen karışma · üstteki sayı: güçlü komşu ağ</span>
      </div>
    </Card>
  )
}

function NetworksCard({ r }: { r: WifiReport }) {
  const [all, setAll] = useState(false)
  const list = all ? r.bss : r.bss.slice(0, 12)
  return (
    <Card
      title={`Çevredeki ağlar (${r.bss.length})`}
      right={
        r.bss.length > 12 && (
          <Button size="sm" variant="ghost" onClick={() => setAll((x) => !x)}>
            {all ? 'Daha az' : 'Tümünü göster'}
          </Button>
        )
      }
    >
      {r.bss.length === 0 ? (
        <p className="text-sm text-muted">{r.scanMessage || 'Ağ bulunamadı.'}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] tracking-wider text-subtle uppercase">
              <th className="pb-2 font-semibold">Ağ</th>
              <th className="pb-2 font-semibold">Sinyal</th>
              <th className="pb-2 font-semibold">Bant</th>
              <th className="pb-2 font-semibold">Kanal</th>
              <th className="pb-2 font-semibold">Standart</th>
              <th className="pb-2 font-semibold">Doluluk</th>
            </tr>
          </thead>
          <tbody>
            {list.map((b) => {
              const mine = r.connection?.ssid === b.ssid
              return (
                <tr key={b.bssid} className="border-t border-line/70">
                  <td className={clsx('py-1.5 pr-3', mine && 'font-semibold text-accent')}>
                    {b.ssid}
                    {mine && <span className="ml-1.5 text-[10px] font-bold uppercase">sizin ağınız</span>}
                  </td>
                  <td className="py-1.5 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-panel-3">
                        <div className="h-full rounded-full" style={{ width: `${b.signal}%`, background: LEVEL_COLOR[signalLabel(b.signal).level] }} />
                      </div>
                      <span className="text-xs text-muted tabular-nums">%{b.signal}</span>
                    </div>
                  </td>
                  <td className="py-1.5 pr-3 text-muted">{b.band ? `${b.band} GHz` : '—'}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{b.channel ?? '—'}</td>
                  <td className="py-1.5 pr-3 text-muted">{wifiGen(b.radio, b.band) ?? b.radio ?? '—'}</td>
                  <td className="py-1.5 text-muted tabular-nums">{b.utilization != null ? `%${b.utilization}` : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Card>
  )
}

/** Laptopla evde dolaşıp her odada sinyali kaydetme */
function RoomSurvey({ disabled }: { disabled: boolean }) {
  const [live, setLive] = useState(false)
  const [cur, setCur] = useState<WifiConnection | null>(null)
  const [room, setRoom] = useState('')
  const [rooms, setRooms] = useState<RoomMeasure[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(ROOMS_KEY) || '[]') as RoomMeasure[]
    } catch {
      return []
    }
  })

  useEffect(() => {
    localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms))
  }, [rooms])

  useEffect(() => {
    if (!live) return
    let alive = true
    const tick = async () => {
      while (alive) {
        try {
          const s = await api<WifiConnection | null>('wifi.signal')
          if (alive) setCur(s)
        } catch {
          /* yoksay */
        }
        await new Promise((r) => setTimeout(r, 1200))
      }
    }
    tick()
    return () => {
      alive = false
    }
  }, [live])

  const save = () => {
    if (!cur) return
    const name = room.trim() || `Ölçüm ${rooms.length + 1}`
    setRooms((list) => [...list.filter((x) => x.room !== name), { room: name, signal: cur.signal, dbm: cur.dbm, band: cur.band, channel: cur.channel, at: Date.now() }])
    setRoom('')
  }

  const s = cur ? signalLabel(cur.signal) : null

  return (
    <Card
      title={
        <>
          <MapPin className="size-4" /> Oda oda ölçüm
        </>
      }
      right={
        <Button size="sm" variant={live ? 'outline' : 'primary'} disabled={disabled} onClick={() => setLive((x) => !x)}>
          {live ? 'Canlı ölçümü durdur' : 'Canlı ölçümü başlat'}
        </Button>
      }
    >
      <p className="mb-3 text-sm text-muted">
        Dizüstü bilgisayarla evde dolaşın; her odada birkaç saniye bekleyip oda adını yazın ve kaydedin. Sinyalin hangi odada düştüğü
        listede görünür; modemin yerini değiştirip tekrar ölçerek karşılaştırabilirsiniz.
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="rounded-xl border border-line bg-panel-2 p-4 text-center">
          {live && cur ? (
            <>
              <div className="text-5xl font-extrabold tabular-nums" style={{ color: LEVEL_COLOR[s!.level] }}>
                %{cur.signal}
              </div>
              <div className="mt-1 text-sm font-semibold" style={{ color: LEVEL_COLOR[s!.level] }}>
                {s!.text}
              </div>
              <div className="text-xs text-subtle">
                {cur.dbm} dBm · {cur.band ? `${cur.band} GHz` : ''} · kanal {cur.channel ?? '—'}
              </div>
            </>
          ) : (
            <div className="py-5 text-sm text-subtle">{disabled ? 'Önce bir Wi-Fi ağına bağlanın' : live ? 'Okunuyor…' : 'Canlı ölçüm kapalı'}</div>
          )}
          <div className="mt-3 flex gap-2">
            <input
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
              placeholder="Oda adı (ör. Salon)"
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-panel px-2 text-sm outline-none placeholder:text-subtle focus:border-accent"
            />
            <Button size="sm" variant="primary" className="h-9" disabled={!live || !cur} onClick={save}>
              Kaydet
            </Button>
          </div>
        </div>

        <div>
          {rooms.length === 0 ? (
            <p className="py-6 text-center text-sm text-subtle">Henüz kayıtlı ölçüm yok.</p>
          ) : (
            <div className="space-y-1.5">
              {[...rooms]
                .sort((a, b) => b.signal - a.signal)
                .map((m) => {
                  const l = signalLabel(m.signal)
                  return (
                    <div key={m.room} className="flex items-center gap-3 rounded-lg border border-line bg-panel-2 px-3 py-2">
                      <span className="w-32 truncate text-sm font-semibold">{m.room}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel-3">
                        <div className="h-full rounded-full" style={{ width: `${m.signal}%`, background: LEVEL_COLOR[l.level] }} />
                      </div>
                      <span className="w-12 text-right text-sm font-bold tabular-nums" style={{ color: LEVEL_COLOR[l.level] }}>
                        %{m.signal}
                      </span>
                      <span className="w-28 text-right text-xs text-subtle">
                        {m.dbm} dBm · {m.band ? `${m.band} GHz` : '—'}
                      </span>
                      <button
                        className="text-subtle hover:text-bad"
                        title="Sil"
                        onClick={() => setRooms((list) => list.filter((x) => x.room !== m.room))}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
