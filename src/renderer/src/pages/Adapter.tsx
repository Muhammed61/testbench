import clsx from 'clsx'
import { BatteryFull, Plug, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PowerStatus } from '@shared/types'
import { api, formatTime } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Button, Card, Check, PageHeader, ResultBar, Stat } from '@/components/ui'

interface LogItem {
  t: number
  text: string
  tone: 'ok' | 'bad' | 'muted'
}

const watt = (mw: number | null | undefined) => (mw ? `${(mw / 1000).toFixed(1)} W` : '—')

export function AdapterPage() {
  const { autoResult } = useStore()
  const [st, setSt] = useState<PowerStatus | null>(null)
  const [unplugged, setUnplugged] = useState(false)
  const [replugged, setReplugged] = useState(false)
  const [charged, setCharged] = useState(false)
  const [maxRate, setMaxRate] = useState(0)
  const [drops, setDrops] = useState(0)
  const [log, setLog] = useState<LogItem[]>([])
  const prevOnBattery = useRef<boolean | null>(null)
  const unpluggedRef = useRef(false)

  const addLog = (text: string, tone: LogItem['tone']) => setLog((l) => [{ t: Date.now(), text, tone }, ...l].slice(0, 30))

  const apply = useCallback((s: PowerStatus) => {
    setSt(s)
    const prev = prevOnBattery.current
    if (prev !== null && prev !== s.onBattery) {
      if (s.onBattery) {
        addLog('Adaptör çıkarıldı / bağlantı kesildi', 'bad')
        setDrops((d) => d + 1)
      } else addLog('Adaptör takıldı', 'ok')
    }
    if (prev === null) addLog(s.onBattery ? 'Başlangıç: pilden çalışıyor' : 'Başlangıç: adaptör takılı', 'muted')
    prevOnBattery.current = s.onBattery
    if (s.onBattery) {
      unpluggedRef.current = true
      setUnplugged(true)
    } else if (unpluggedRef.current) setReplugged(true)
    if (!s.onBattery && ((s.chargeRate ?? 0) > 0 || s.charging || (s.percent ?? 0) >= 99)) setCharged(true)
    if (s.chargeRate) setMaxRate((m) => Math.max(m, s.chargeRate!))
  }, [])

  const read = useCallback(() => api<PowerStatus>('battery.status').then(apply).catch(() => undefined), [apply])

  useEffect(() => {
    read()
    const t = setInterval(read, 2000)
    // powerMonitor olayı anında gelir, ardından ayrıntı için tekrar okunur
    const off = window.bridge.onPower((onBattery) => {
      setSt((s) => (s ? { ...s, onBattery } : s))
      read()
    })
    return () => {
      clearInterval(t)
      off()
    }
  }, [read])

  const allDone = unplugged && replugged && charged
  useEffect(() => {
    if (allDone) autoResult('adapter', 'pass', `Takıp çıkarma algılandı, en yüksek şarj hızı ${watt(maxRate)}`)
  }, [allDone, autoResult, maxRate])

  const reset = () => {
    setUnplugged(false)
    setReplugged(false)
    setCharged(false)
    setMaxRate(0)
    setDrops(0)
    setLog([])
    unpluggedRef.current = false
    prevOnBattery.current = null
    read()
  }

  const onAc = st ? !st.onBattery : null

  return (
    <div>
      <PageHeader
        title="Adaptör Testi"
        subtitle="Şarj aleti, şarj soketi ve şarj devresi kontrolü"
        right={
          <Button onClick={reset}>
            <RotateCcw className="size-4" /> Sıfırla
          </Button>
        }
      />

      {st && !st.present && (
        <div className="mb-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
          Pil algılanmadı. Takıp çıkarma testi pil olmadan yapılamaz.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-5">
              <div
                className={clsx(
                  'grid size-20 place-items-center rounded-2xl border-2',
                  onAc ? 'border-ok bg-ok/15 text-ok' : 'border-line-strong bg-panel-2 text-muted'
                )}
              >
                {onAc ? <Plug className="size-9" /> : <BatteryFull className="size-9" />}
              </div>
              <div>
                <div className="text-xs font-bold tracking-wider text-subtle uppercase">Güç kaynağı</div>
                <div className={clsx('text-3xl font-extrabold', onAc ? 'text-ok' : 'text-fg')}>
                  {onAc == null ? '…' : onAc ? 'Adaptör takılı' : 'Pilden çalışıyor'}
                </div>
                <div className="text-sm text-muted">
                  {st && !st.present ? 'Pil yok' : st?.charging ? 'Şarj oluyor' : onAc && (st?.percent ?? 0) >= 99 ? 'Pil dolu' : onAc ? 'Şarj olmuyor' : 'Deşarj'}
                </div>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Şarj seviyesi" value={st?.percent != null ? `%${st.percent}` : '—'} />
            <Stat label="Şarj hızı" value={watt(st?.chargeRate)} tone={st?.chargeRate ? 'pass' : undefined} sub={`En yüksek: ${watt(maxRate)}`} />
            <Stat label="Tüketim" value={watt(st?.dischargeRate)} />
            <Stat label="Bağlantı kopması" value={drops} tone={drops > 2 ? 'warn' : undefined} sub="Kabloyu oynatarak deneyin" />
          </div>

          <Card title="Olay günlüğü">
            {log.length === 0 ? (
              <p className="text-sm text-muted">Bekleniyor…</p>
            ) : (
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {log.map((l, i) => (
                  <div key={i} className="flex gap-3 text-sm">
                    <span className="font-mono text-xs text-subtle tabular-nums">{formatTime(l.t)}</span>
                    <span className={clsx(l.tone === 'ok' && 'text-ok', l.tone === 'bad' && 'text-bad', l.tone === 'muted' && 'text-muted')}>{l.text}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card title="Adımlar" className="h-fit">
          <div className="space-y-2">
            <Check done={unplugged} label="1. Adaptörü çıkarın" sub="Pilden çalışmaya geçmeli" />
            <Check done={replugged} label="2. Adaptörü tekrar takın" sub="Anında algılanmalı" />
            <Check done={charged} label="3. Şarj oluyor mu?" sub="Şarj hızı > 0 W (pil doluysa geçer)" />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Soket gevşekse kabloyu hafifçe oynatınca bağlantı kopar ve günlükte görünür. Düşük şarj hızı zayıf adaptör veya yanlış watt değerini
            gösterebilir.
          </p>
        </Card>
      </div>

      <div className="mt-4">
        <ResultBar id="adapter" hint="Üç adım tamamlanınca otomatik işaretlenir." />
      </div>
    </div>
  )
}
