import clsx from 'clsx'
import { Maximize, RefreshCw, Sun } from 'lucide-react'
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import type { DisplayReport, MonitorId } from '@shared/types'
import { api, useApi } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Button, Card, ErrorBox, Loading, PageHeader, ResultBar, Row } from '@/components/ui'

// Panel üretici kodları (EDID) → okunur ad
const PANEL_MAKERS: Record<string, string> = {
  LGD: 'LG Display',
  AUO: 'AU Optronics',
  BOE: 'BOE',
  CMN: 'Innolux (Chi Mei)',
  INX: 'Innolux',
  SDC: 'Samsung Display',
  SAM: 'Samsung',
  SHP: 'Sharp',
  IVO: 'InfoVision',
  NCP: 'Nanjing CEC Panda',
  LEN: 'Lenovo',
  DEL: 'Dell',
  HWP: 'HP',
  APP: 'Apple',
  CSO: 'CSOT',
  TMA: 'Tianma',
  BNQ: 'BenQ',
  ACR: 'Acer',
  AUS: 'ASUS',
  PHL: 'Philips',
  GSM: 'LG',
  MSI: 'MSI',
  VSC: 'ViewSonic',
  HKC: 'HKC',
  AOC: 'AOC'
}

interface Pattern {
  id: string
  name: string
  hint: string
  style?: CSSProperties
  sweep?: boolean
}

export const PATTERNS: Pattern[] = [
  { id: 'black', name: 'Siyah', hint: 'Parlayan (takılı) piksel ve kenarlarda ışık sızması', style: { background: '#000' } },
  { id: 'white', name: 'Beyaz', hint: 'Ölü (siyah) piksel, leke, sarılık', style: { background: '#fff' } },
  { id: 'red', name: 'Kırmızı', hint: 'Renk kanalı / ölü alt piksel', style: { background: '#f00' } },
  { id: 'green', name: 'Yeşil', hint: 'Renk kanalı / ölü alt piksel', style: { background: '#0f0' } },
  { id: 'blue', name: 'Mavi', hint: 'Renk kanalı / ölü alt piksel', style: { background: '#00f' } },
  { id: 'gray', name: 'Gri', hint: 'Bulut / bulanık bölge (mura)', style: { background: '#808080' } },
  {
    id: 'gradient',
    name: 'Gri geçiş',
    hint: 'Bantlaşma, renk basamakları',
    style: { background: 'linear-gradient(90deg, #000, #fff)' }
  },
  {
    id: 'rgb',
    name: 'Renk geçişleri',
    hint: 'Her şerit yumuşak geçmeli',
    style: {
      background:
        'linear-gradient(90deg,#000,#f00) 0 0/100% 25% no-repeat,linear-gradient(90deg,#000,#0f0) 0 33.3%/100% 25% no-repeat,linear-gradient(90deg,#000,#00f) 0 66.6%/100% 25% no-repeat,linear-gradient(90deg,#000,#fff) 0 100%/100% 25% no-repeat,#000'
    }
  },
  {
    id: 'grid',
    name: 'Izgara',
    hint: 'Çizgiler düz ve net olmalı, titreme olmamalı',
    style: {
      background:
        'repeating-linear-gradient(0deg,#fff 0 1px,transparent 1px 40px),repeating-linear-gradient(90deg,#fff 0 1px,transparent 1px 40px),#000'
    }
  },
  { id: 'sweep', name: 'Hareket', hint: 'Gölgelenme (ghosting) / iz bırakma', style: { background: '#000' }, sweep: true }
]

function makerName(m: MonitorId): string {
  const code = (m.maker ?? '').toUpperCase()
  return PANEL_MAKERS[code] ? `${PANEL_MAKERS[code]} (${code})` : code || '—'
}

function diagonal(m: MonitorId): string {
  if (!m.widthCm || !m.heightCm) return '—'
  return `${(Math.hypot(m.widthCm, m.heightCm) / 2.54).toFixed(1)}"`
}

export function ScreenPage() {
  const { data, error, loading, reload, setData } = useApi<DisplayReport>('display.info')
  const { autoResult } = useStore()
  const [running, setRunning] = useState<number | null>(null)
  const [brightErr, setBrightErr] = useState<string | null>(null)
  const [brightSeen, setBrightSeen] = useState<Set<number>>(new Set())

  const start = async (i = 0) => {
    try {
      await document.documentElement.requestFullscreen()
    } catch {
      /* tam ekran olmasa da test çalışır */
    }
    setRunning(i)
  }

  const stop = useCallback(() => {
    setRunning(null)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
  }, [])

  const setBright = async (v: number) => {
    setBrightErr(null)
    try {
      const value = await api<number>('display.setBrightness', v)
      setData((d) => (d ? { ...d, brightness: value } : d))
      const seen = new Set(brightSeen).add(value)
      setBrightSeen(seen)
      if (seen.has(0) && seen.has(100)) autoResult('brightness', 'pass')
    } catch (e) {
      setBrightErr('Parlaklık ayarlanamadı: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  return (
    <div>
      <PageHeader
        title="Ekran Paneli Testi"
        subtitle="Ölü piksel, ışık sızması, renk ve parlaklık kontrolü"
        right={
          <Button variant="primary" onClick={() => start(0)}>
            <Maximize className="size-4" /> Tam ekran testi başlat
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card
          title="Ekran bilgisi"
          className="xl:col-span-2"
          right={
            <Button size="sm" variant="ghost" onClick={reload}>
              <RefreshCw className="size-3.5" /> Yenile
            </Button>
          }
        >
          {loading && <Loading />}
          {error && <ErrorBox error={error} />}
          {data && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {data.displays.map((d) => (
                  <div key={d.id} className="rounded-lg border border-line bg-panel-2 p-3">
                    <div className="mb-1 flex items-center gap-2 text-sm font-bold">
                      {d.internal ? 'Dahili panel' : 'Harici ekran'}
                      {d.primary && <span className="rounded bg-accent/20 px-1.5 text-[10px] text-accent uppercase">Ana</span>}
                    </div>
                    <Row label="Çözünürlük" value={`${d.width} × ${d.height}`} />
                    <Row label="Yenileme hızı" value={`${Math.round(d.frequency)} Hz`} />
                    <Row label="Ölçekleme" value={`%${Math.round(d.scaleFactor * 100)}`} />
                    <Row label="Renk derinliği" value={`${d.colorDepth} bit`} />
                  </div>
                ))}
              </div>
              {data.monitors.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-bold tracking-wider text-subtle uppercase">Panel kimliği (EDID)</div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {data.monitors.map((m, i) => (
                      <div key={m.instance ?? i} className="rounded-lg border border-line bg-panel-2 p-3">
                        <Row label="Üretici" value={makerName(m)} />
                        <Row label="Model / ürün kodu" value={[m.name, m.product].filter(Boolean).join(' · ') || '—'} />
                        <Row label="Boyut" value={diagonal(m)} />
                        <Row label="Üretim" value={m.year ? `${m.year}${m.week ? ` / ${m.week}. hafta` : ''}` : '—'} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Test desenleri">
            <div className="grid grid-cols-2 gap-2">
              {PATTERNS.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => start(i)}
                  className="flex items-center gap-2 rounded-lg border border-line bg-panel-2 p-2 text-left text-sm font-medium hover:border-line-strong"
                >
                  <span className="size-6 shrink-0 rounded border border-line-strong" style={p.style} />
                  {p.name}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">
              Tıklama / Boşluk / → sonraki desen, ← önceki, <b>Esc</b> çıkış.
            </p>
          </Card>

          <Card title="Parlaklık">
            {data?.brightness == null ? (
              <p className="text-sm text-muted">Parlaklık okunamadı (masaüstü monitör veya sürücü desteklemiyor).</p>
            ) : (
              <>
                <div className="mb-3 flex items-center gap-2 text-sm">
                  <Sun className="size-4 text-warn" /> Şu an: <b>%{data.brightness}</b>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[0, 25, 50, 75, 100].map((v) => (
                    <Button key={v} size="sm" onClick={() => setBright(v)} className={clsx(data.brightness === v && 'border-accent text-accent')}>
                      %{v}
                    </Button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted">%0 ve %100 arasında arka ışık düzgün değişmeli, titreme olmamalı.</p>
              </>
            )}
            {brightErr && <div className="mt-2 text-xs text-bad">{brightErr}</div>}
          </Card>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <ResultBar id="screen" hint="Tüm desenlere bakın: ölü/parlak piksel, leke, ışık sızması, çizgi var mı?" />
        <ResultBar id="brightness" compact hint="%0 ve %100 denendiğinde otomatik işaretlenir." />
      </div>

      {running !== null && <PatternRunner index={running} setIndex={setRunning} onExit={stop} />}
    </div>
  )
}

export function PatternRunner({ index, setIndex, onExit }: { index: number; setIndex: (i: number) => void; onExit: () => void }) {
  const p = PATTERNS[index]
  const [showHint, setShowHint] = useState(true)

  useEffect(() => {
    setShowHint(true)
    const t = setTimeout(() => setShowHint(false), 1800)
    return () => clearTimeout(t)
  }, [index])

  useEffect(() => {
    const next = () => (index + 1 >= PATTERNS.length ? onExit() : setIndex(index + 1))
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit()
      else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') next()
      else if (e.key === 'ArrowLeft') setIndex(Math.max(0, index - 1))
      else return
      e.preventDefault()
    }
    // Esc ile tarayıcı tam ekrandan çıkarsa testi de kapat
    const onFs = () => {
      if (!document.fullscreenElement) onExit()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFs)
    }
  }, [index, onExit, setIndex])

  return (
    <div
      className="fixed inset-0 z-50 cursor-none overflow-hidden"
      style={p.style}
      onClick={() => (index + 1 >= PATTERNS.length ? onExit() : setIndex(index + 1))}
      onContextMenu={(e) => {
        e.preventDefault()
        setIndex(Math.max(0, index - 1))
      }}
    >
      {p.sweep && <div className="sweep-bar absolute inset-y-0 w-[12vw] bg-white" />}
      <div
        className={clsx(
          'pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 rounded-xl bg-black/75 px-5 py-3 text-center text-white transition-opacity duration-500',
          showHint ? 'opacity-100' : 'opacity-0'
        )}
      >
        <div className="text-sm font-bold">
          {index + 1}/{PATTERNS.length} · {p.name}
        </div>
        <div className="text-xs text-white/70">{p.hint}</div>
      </div>
    </div>
  )
}
