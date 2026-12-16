import { RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from '@/lib/store'
import { Button, Card, Check, PageHeader, ResultBar, Stat } from '@/components/ui'

const COLS = 30
const ROWS = 13
const COVER_TARGET = 0.9

type CheckId = 'left' | 'right' | 'double' | 'middle' | 'vscroll' | 'hscroll' | 'pinch' | 'drag' | 'surface' | 'gestures'

const CHECKS: { id: CheckId; label: string; sub?: string; manual?: boolean }[] = [
  { id: 'left', label: 'Sol tıklama' },
  { id: 'right', label: 'Sağ tıklama' },
  { id: 'double', label: 'Çift tıklama' },
  { id: 'middle', label: 'Orta tık / 3 parmak dokunma', sub: 'Windows ayarına bağlı' },
  { id: 'vscroll', label: 'İki parmak dikey kaydırma' },
  { id: 'hscroll', label: 'İki parmak yatay kaydırma' },
  { id: 'pinch', label: 'İki parmakla yakınlaştırma' },
  { id: 'drag', label: 'Basılı tutup sürükleme' },
  { id: 'surface', label: 'Tüm yüzey taraması', sub: `Kapsama %${COVER_TARGET * 100} ve üzeri` },
  { id: 'gestures', label: '3-4 parmak hareketleri', sub: 'Windows kullanır, çalıştıysa tıklayın', manual: true }
]

const AUTO_REQUIRED: CheckId[] = ['left', 'right', 'double', 'vscroll', 'hscroll', 'pinch', 'drag', 'surface']

export function TouchpadPage() {
  const { autoResult } = useStore()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cells = useRef(new Uint8Array(COLS * ROWS))
  const strokes = useRef<{ x: number; y: number }[][]>([])
  const last = useRef<{ x: number; y: number; t: number } | null>(null)
  const dragStart = useRef<{ x: number; y: number } | null>(null)
  const speedRef = useRef(0)

  const [done, setDone] = useState<Set<CheckId>>(new Set())
  const [coverage, setCoverage] = useState(0)
  const [clicks, setClicks] = useState(0)
  const [scrolls, setScrolls] = useState(0)
  const [speed, setSpeed] = useState(0)

  const tick = useCallback((id: CheckId) => setDone((d) => (d.has(id) ? d : new Set(d).add(id))), [])

  // ---------------------------------------------------------------- Çizim
  const draw = useCallback(() => {
    const cv = canvasRef.current
    if (!cv) return
    const ctx = cv.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    const w = cv.width / dpr
    const h = cv.height / dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const gap = 3
    const cw = w / COLS
    const ch = h / ROWS
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        ctx.fillStyle = cells.current[r * COLS + c] ? '#2f7d3a' : '#1c2028'
        ctx.fillRect(c * cw + gap / 2, r * ch + gap / 2, cw - gap, ch - gap)
      }
    }
    ctx.strokeStyle = 'rgba(255,59,59,0.85)'
    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    for (const s of strokes.current) {
      if (s.length < 2) continue
      ctx.beginPath()
      ctx.moveTo(s[0].x, s[0].y)
      for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y)
      ctx.stroke()
    }
  }, [])

  // Alan boyutu değişince tuvali yeniden boyutlandır
  useEffect(() => {
    const wrap = wrapRef.current!
    const cv = canvasRef.current!
    const ro = new ResizeObserver(() => {
      const dpr = window.devicePixelRatio || 1
      const r = wrap.getBoundingClientRect()
      // Önceki çizgileri yeni boyuta ölçekle
      const oldW = cv.width / dpr || r.width
      const oldH = cv.height / dpr || r.height
      if (oldW && oldH) {
        for (const s of strokes.current) for (const p of s) ((p.x = (p.x / oldW) * r.width), (p.y = (p.y / oldH) * r.height))
      }
      cv.width = Math.round(r.width * dpr)
      cv.height = Math.round(r.height * dpr)
      cv.style.width = `${r.width}px`
      cv.style.height = `${r.height}px`
      draw()
    })
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [draw])

  // İmleç hızını yavaşça sıfıra indir (hareket durunca)
  useEffect(() => {
    const t = setInterval(() => {
      const l = last.current
      if (l && performance.now() - l.t > 250) speedRef.current *= 0.5
      setSpeed(Math.round(speedRef.current))
    }, 200)
    return () => clearInterval(t)
  }, [])

  // ---------------------------------------------------------------- Olaylar
  const onMove = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]
    let stroke = strokes.current[strokes.current.length - 1]
    if (!stroke) {
      stroke = []
      strokes.current.push(stroke)
    }
    let changed = false
    for (const ev of events) {
      const x = ev.clientX - rect.left
      const y = ev.clientY - rect.top
      if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) continue
      const idx = Math.floor((y / rect.height) * ROWS) * COLS + Math.floor((x / rect.width) * COLS)
      if (!cells.current[idx]) {
        cells.current[idx] = 1
        changed = true
      }
      stroke.push({ x, y })
      const now = performance.now()
      const l = last.current
      if (l && now > l.t) {
        const inst = (Math.hypot(ev.clientX - l.x, ev.clientY - l.y) / (now - l.t)) * 1000
        speedRef.current = speedRef.current * 0.8 + inst * 0.2
      }
      last.current = { x: ev.clientX, y: ev.clientY, t: now }
    }
    if (stroke.length > 4000) stroke.splice(0, stroke.length - 4000)
    if (dragStart.current && e.buttons & 1) {
      if (Math.hypot(e.clientX - dragStart.current.x, e.clientY - dragStart.current.y) > 80) tick('drag')
    }
    if (changed) {
      const filled = cells.current.reduce((a, b) => a + b, 0)
      const cov = filled / cells.current.length
      setCoverage(cov)
      if (cov >= COVER_TARGET) tick('surface')
    }
    draw()
  }

  // Alan içinde tekerlek/yakınlaştırma sayfayı kaydırmasın (pasif olmayan dinleyici gerekir)
  useEffect(() => {
    const el = wrapRef.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setScrolls((s) => s + 1)
      if (e.ctrlKey) tick('pinch')
      else {
        if (Math.abs(e.deltaY) > 0) tick('vscroll')
        if (Math.abs(e.deltaX) > 0 || e.shiftKey) tick('hscroll')
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [tick])

  useEffect(() => {
    if (AUTO_REQUIRED.every((c) => done.has(c))) autoResult('touchpad', 'pass', 'Tüm touchpad kontrolleri geçti')
  }, [done, autoResult])

  const reset = () => {
    cells.current.fill(0)
    strokes.current = []
    setDone(new Set())
    setCoverage(0)
    setClicks(0)
    setScrolls(0)
    draw()
  }

  return (
    <div>
      <PageHeader
        title="Touchpad Testi"
        subtitle="Yüzey, tıklama ve hareket testleri — harici fareyi çıkarın"
        right={
          <Button onClick={reset}>
            <RotateCcw className="size-4" /> Sıfırla
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-4">
          <div
            ref={wrapRef}
            className="relative h-[440px] cursor-crosshair overflow-hidden rounded-xl border border-line bg-[#111318] select-none"
            onPointerMove={onMove}
            onPointerLeave={() => {
              strokes.current.push([])
              last.current = null
            }}
            onPointerDown={(e) => {
              dragStart.current = { x: e.clientX, y: e.clientY }
              strokes.current.push([])
            }}
            onPointerUp={() => (dragStart.current = null)}
            onClick={() => {
              setClicks((c) => c + 1)
              tick('left')
            }}
            onDoubleClick={() => tick('double')}
            onContextMenu={(e) => {
              e.preventDefault()
              setClicks((c) => c + 1)
              tick('right')
            }}
            onAuxClick={(e) => {
              if (e.button === 1) {
                setClicks((c) => c + 1)
                tick('middle')
              }
            }}
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
          >
            <canvas ref={canvasRef} className="absolute inset-0" />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Yüzey kapsama" value={`%${Math.round(coverage * 100)}`} tone={coverage >= COVER_TARGET ? 'pass' : 'accent'} />
            <Stat label="Tıklama" value={clicks} />
            <Stat label="Kaydırma" value={scrolls} />
            <Stat label="İmleç hızı" value={speed} sub="piksel / saniye" />
          </div>
        </div>

        <Card title="Kontrol listesi" className="h-fit">
          <div className="space-y-2">
            {CHECKS.map((c) => (
              <Check
                key={c.id}
                done={done.has(c.id)}
                label={c.label}
                sub={c.sub}
                onClick={
                  c.manual
                    ? () =>
                        setDone((d) => {
                          const n = new Set(d)
                          if (n.has(c.id)) n.delete(c.id)
                          else n.add(c.id)
                          return n
                        })
                    : undefined
                }
              />
            ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Parmağınızı yüzeyin her yerinde gezdirin; gri kalan bölgeler imlecin ulaşmadığı yerlerdir. Ölü bölge varsa imleç orada takılır ya da
            zıplar.
          </p>
        </Card>
      </div>

      <div className="mt-4">
        <ResultBar id="touchpad" hint="Liste tamamlanınca otomatik işaretlenir. Zıplama, takılma, tık sesi gibi sorunları not edin." />
      </div>
    </div>
  )
}
