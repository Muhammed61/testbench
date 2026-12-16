import clsx from 'clsx'
import { Flame, Info, Play, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SensorSample } from '@shared/types'
import { api } from '@/lib/api'
import { useStore, type TestStatus } from '@/lib/store'
import { LineChart } from '@/components/LineChart'
import { Button, Card, Loading, PageHeader, ResultBar, Stat } from '@/components/ui'

/** Grafikte tutulan en fazla ölçüm (yaklaşık 10 dakika) */
const KEEP = 500
const DURATIONS = [
  { s: 60, label: '1 dk' },
  { s: 180, label: '3 dk' },
  { s: 300, label: '5 dk' },
  { s: 600, label: '10 dk' }
]

const COLORS = { cpu: '#f97316', gpu: '#38bdf8', gpu2: '#22d3ee', load: '#a78bfa', gpuLoad: '#34d399' }

const cpuTempOf = (s: SensorSample) => (s.cpuTemps.length ? Math.max(...s.cpuTemps.map((z) => z.c)) : null)
const gpuTempOf = (s: SensorSample) => {
  const t = s.gpus.map((g) => g.temp).filter((v): v is number => v != null)
  return t.length ? Math.max(...t) : null
}
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const maxOf = (a: (number | null)[]) => {
  const v = a.filter((x): x is number => x != null)
  return v.length ? Math.max(...v) : null
}

interface Summary {
  seconds: number
  cpuStress: boolean
  gpuStress: boolean
  cpuTempMax: number | null
  gpuTempMax: number | null
  mhzStart: number | null
  mhzEnd: number | null
  /** Hız düşüşü % (ısınınca yavaşlama) */
  drop: number | null
  loadAvg: number | null
  status: TestStatus
  note: string
}

function summarize(run: SensorSample[], startedAt: number, endedAt: number, cpuStress: boolean, gpuStress: boolean): Summary {
  const seconds = Math.round((endedAt - startedAt) / 1000)
  const cpuTempMax = maxOf(run.map(cpuTempOf))
  const gpuTempMax = maxOf(run.map(gpuTempOf))
  const mhz = (from: number, to: number) =>
    avg(run.filter((s) => s.t - startedAt >= from * 1000 && s.t - startedAt <= to * 1000 && s.cpu.mhz).map((s) => s.cpu.mhz!))
  // Başlangıç: ilk 5-25 sn, bitiş: son 30 sn (en az 1 dk sürmüşse anlamlı)
  const mhzStart = seconds >= 60 ? mhz(5, 25) : null
  const mhzEnd = seconds >= 60 ? mhz(seconds - 30, seconds) : null
  const drop = mhzStart && mhzEnd ? Math.max(0, Math.round(((mhzStart - mhzEnd) / mhzStart) * 100)) : null
  const loadAvg = avg(run.filter((s) => s.t - startedAt > 3000 && s.cpu.load != null).map((s) => s.cpu.load!))

  let status: TestStatus = 'pass'
  if ((cpuTempMax ?? 0) >= 98 || (gpuTempMax ?? 0) >= 95) status = 'fail'
  else if ((cpuTempMax ?? 0) >= 90 || (gpuTempMax ?? 0) >= 87 || (cpuStress && (drop ?? 0) >= 20)) status = 'warn'

  const parts = [`Stres testi ${seconds >= 60 ? `${Math.round(seconds / 60)} dk` : `${seconds} sn`}`]
  if (cpuTempMax != null) parts.push(`işlemci en yüksek ${Math.round(cpuTempMax)} °C`)
  if (gpuTempMax != null) parts.push(`ekran kartı en yüksek ${Math.round(gpuTempMax)} °C`)
  if (cpuStress && mhzStart && mhzEnd) parts.push(`hız ${(mhzStart / 1000).toFixed(1)} → ${(mhzEnd / 1000).toFixed(1)} GHz (%${drop} düşüş)`)
  return { seconds, cpuStress, gpuStress, cpuTempMax, gpuTempMax, mhzStart, mhzEnd, drop, loadAvg, status, note: parts.join(', ') }
}

export function ThermalPage() {
  const { autoResult } = useStore()
  const [samples, setSamples] = useState<SensorSample[]>([])
  const [duration, setDuration] = useState(180)
  const [cpuOn, setCpuOn] = useState(true)
  const [gpuOn, setGpuOn] = useState(false)
  const [run, setRun] = useState<{ startedAt: number; duration: number; cpu: boolean; gpu: boolean } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [summary, setSummary] = useState<Summary | null>(null)
  const [gpuFps, setGpuFps] = useState<number | null>(null)
  const workers = useRef<Worker[]>([])
  const runRef = useRef<typeof run>(null)
  const samplesRef = useRef<SensorSample[]>([])

  // Sensörleri dinle (sayfa açıkken)
  useEffect(() => {
    const off = window.bridge.onSensors((s) => {
      samplesRef.current = [...samplesRef.current, s].slice(-KEEP)
      setSamples(samplesRef.current)
    })
    api('sensors.watch').catch(() => undefined)
    return () => {
      off()
      api('sensors.unwatch').catch(() => undefined)
    }
  }, [])

  const stopWorkers = () => {
    for (const w of workers.current) w.terminate()
    workers.current = []
  }

  const finish = useCallback(
    (completed: boolean) => {
      const r = runRef.current
      if (!r) return
      runRef.current = null
      stopWorkers()
      const list = samplesRef.current.filter((s) => s.t >= r.startedAt)
      const sum = summarize(list, r.startedAt, Date.now(), r.cpu, r.gpu)
      setSummary(sum)
      setRun(null)
      // Yarıda kesilen kısa testler sonucu otomatik işaretlemesin
      if (completed || sum.seconds >= 60) autoResult('cooling', sum.status, sum.note)
    },
    [autoResult]
  )

  // Süre sayacı
  useEffect(() => {
    if (!run) return
    const t = setInterval(() => {
      const n = Date.now()
      setNow(n)
      if (n - run.startedAt >= run.duration * 1000) finish(true)
    }, 500)
    return () => clearInterval(t)
  }, [run, finish])

  // Sayfadan çıkınca testi durdur
  useEffect(() => () => stopWorkers(), [])

  const start = () => {
    setSummary(null)
    if (cpuOn) {
      const n = Math.max(1, navigator.hardwareConcurrency || 4)
      workers.current = Array.from({ length: n }, () => new Worker(new URL('../lib/stress.worker.ts', import.meta.url), { type: 'module' }))
    }
    const r = { startedAt: Date.now(), duration, cpu: cpuOn, gpu: gpuOn }
    runRef.current = r
    setRun(r)
    setNow(Date.now())
  }

  const last = samples[samples.length - 1]
  const cpuTemp = last ? cpuTempOf(last) : null
  const noCpuTemp = samples.length >= 2 && samples.every((s) => !s.cpuTemps.length)
  const gpuNames = last?.gpus.map((g) => g.name) ?? []
  const elapsed = run ? Math.min(run.duration, Math.round((now - run.startedAt) / 1000)) : 0
  const view = samples.slice(-150)

  return (
    <div>
      <PageHeader title="Sıcaklık ve Stres" subtitle="Canlı sıcaklık, işlemci hızı ve soğutma testi" />

      {!last ? (
        <Card>
          <Loading text="Sensörler okunuyor…" />
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat
              label="İşlemci sıcaklığı"
              value={cpuTemp != null ? `${Math.round(cpuTemp)} °C` : '—'}
              sub={cpuTemp != null ? last.cpuTemps.map((z) => z.name).join(', ') : 'Windows bildirmiyor'}
              tone={cpuTemp == null ? undefined : cpuTemp >= 95 ? 'fail' : cpuTemp >= 85 ? 'warn' : 'pass'}
            />
            <Stat
              label="İşlemci hızı"
              value={last.cpu.mhz ? `${(last.cpu.mhz / 1000).toFixed(2)} GHz` : '—'}
              sub={last.cpu.baseMhz ? `Taban hız ${(last.cpu.baseMhz / 1000).toFixed(2)} GHz` : undefined}
            />
            <Stat label="İşlemci yükü" value={last.cpu.load != null ? `%${last.cpu.load}` : '—'} sub={`${navigator.hardwareConcurrency} izlek`} />
            {last.gpus.length ? (
              last.gpus.slice(0, 1).map((g) => (
                <Stat
                  key={g.name}
                  label="Ekran kartı sıcaklığı"
                  value={g.temp != null ? `${Math.round(g.temp)} °C` : '—'}
                  sub={[g.name, g.fan ? `fan ${g.fan} RPM` : null, g.load != null ? `yük %${g.load}` : null].filter(Boolean).join(' · ')}
                  tone={g.temp == null ? undefined : g.temp >= 90 ? 'fail' : g.temp >= 83 ? 'warn' : 'pass'}
                />
              ))
            ) : (
              <Stat label="Ekran kartı sıcaklığı" value="—" sub="Okunamadı" />
            )}
          </div>

          {noCpuTemp && (
            <div className="flex gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-sm text-muted">
              <Info className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                Bu bilgisayar işlemci sıcaklığını Windows'a bildirmiyor (çoğu masaüstü kasada böyledir). Stres testinde işlemcinin
                hızına bakılır: soğutma yetersizse işlemci ısınıp <b className="text-fg">yavaşlar</b>, bu da hız düşüşü olarak görünür.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card title="Sıcaklık">
              <LineChart
                unit=" °C"
                series={[
                  ...(noCpuTemp ? [] : [{ label: 'İşlemci', color: COLORS.cpu, values: view.map(cpuTempOf) }]),
                  ...gpuNames.map((n, i) => ({
                    label: gpuNames.length > 1 ? n : 'Ekran kartı',
                    color: i ? COLORS.gpu2 : COLORS.gpu,
                    values: view.map((s) => s.gpus.find((g) => g.name === n)?.temp ?? null)
                  }))
                ]}
              />
            </Card>
            <Card title="İşlemci hızı">
              <LineChart unit=" MHz" series={[{ label: 'Hız', color: COLORS.cpu, values: view.map((s) => s.cpu.mhz) }]} />
            </Card>
            <Card title="Yük">
              <LineChart
                unit="%"
                min={0}
                max={100}
                series={[
                  { label: 'İşlemci', color: COLORS.load, values: view.map((s) => s.cpu.load) },
                  ...(gpuNames.length ? [{ label: 'Ekran kartı', color: COLORS.gpuLoad, values: view.map((s) => s.gpus[0]?.load ?? null) }] : [])
                ]}
              />
            </Card>
          </div>

          <Card title="Stres testi">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex gap-1.5">
                {DURATIONS.map((d) => (
                  <button
                    key={d.s}
                    disabled={!!run}
                    onClick={() => setDuration(d.s)}
                    className={clsx(
                      'h-9 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50',
                      duration === d.s ? 'border-accent bg-accent/15 text-fg' : 'border-line-strong text-muted hover:bg-panel-3'
                    )}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" disabled={!!run} checked={cpuOn} onChange={(e) => setCpuOn(e.target.checked)} className="size-4 accent-[var(--accent)]" />
                İşlemciyi yükle
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" disabled={!!run} checked={gpuOn} onChange={(e) => setGpuOn(e.target.checked)} className="size-4 accent-[var(--accent)]" />
                Ekran kartını yükle
              </label>
              <div className="ml-auto">
                {run ? (
                  <Button variant="outline" onClick={() => finish(false)}>
                    <Square className="size-4" /> Durdur
                  </Button>
                ) : (
                  <Button variant="primary" onClick={start} disabled={!cpuOn && !gpuOn}>
                    <Play className="size-4" /> Testi başlat
                  </Button>
                )}
              </div>
            </div>

            {run && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 font-semibold text-accent">
                    <Flame className="size-4" /> Test sürüyor…
                    {run.gpu && gpuFps != null && <span className="font-normal text-muted">(ekran kartı {gpuFps} FPS)</span>}
                  </span>
                  <span className="text-muted tabular-nums">
                    {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')} / {Math.floor(run.duration / 60)}:00
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel-3">
                  <div className="h-full bg-accent transition-[width]" style={{ width: `${(elapsed / run.duration) * 100}%` }} />
                </div>
                <p className="mt-2 text-xs text-subtle">
                  Test sırasında bilgisayar ısınır ve fanlar hızlanır, bu normaldir. Başka sayfaya geçerseniz test durur.
                </p>
                {run.gpu && <GpuLoad onFps={setGpuFps} />}
              </div>
            )}

            {summary && !run && (
              <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Stat label="Süre" value={summary.seconds >= 60 ? `${Math.round(summary.seconds / 60)} dk` : `${summary.seconds} sn`} sub={summary.loadAvg != null ? `Ort. işlemci yükü %${Math.round(summary.loadAvg)}` : undefined} />
                <Stat
                  label="En yüksek işlemci"
                  value={summary.cpuTempMax != null ? `${Math.round(summary.cpuTempMax)} °C` : '—'}
                  sub={summary.cpuTempMax == null ? 'Sıcaklık okunamıyor' : undefined}
                  tone={summary.cpuTempMax == null ? undefined : summary.cpuTempMax >= 98 ? 'fail' : summary.cpuTempMax >= 90 ? 'warn' : 'pass'}
                />
                <Stat
                  label="En yüksek ekran kartı"
                  value={summary.gpuTempMax != null ? `${Math.round(summary.gpuTempMax)} °C` : '—'}
                  tone={summary.gpuTempMax == null ? undefined : summary.gpuTempMax >= 95 ? 'fail' : summary.gpuTempMax >= 87 ? 'warn' : 'pass'}
                />
                <Stat
                  label="Hız düşüşü"
                  value={summary.drop != null ? `%${summary.drop}` : '—'}
                  sub={
                    summary.mhzStart && summary.mhzEnd
                      ? `${(summary.mhzStart / 1000).toFixed(2)} → ${(summary.mhzEnd / 1000).toFixed(2)} GHz`
                      : summary.cpuStress
                        ? 'En az 1 dk test gerekir'
                        : 'İşlemci yüklenmedi'
                  }
                  tone={summary.drop == null ? undefined : summary.drop >= 20 ? 'warn' : 'pass'}
                />
              </div>
            )}
          </Card>

          <ResultBar
            id="cooling"
            hint="İşlemci 90 °C'yi, ekran kartı 87 °C'yi geçiyorsa ya da hız %20'den fazla düşüyorsa fan / termal macun kontrol edilmeli."
          />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Ekran kartı yükü (WebGL)

const FRAG = `#version 300 es
precision highp float;
uniform float t; uniform vec2 r; out vec4 o;
void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - r) / r.y;
  vec3 c = vec3(0.0);
  for (int i = 0; i < 160; i++) {
    p = abs(p) / dot(p, p) - vec2(0.9 + 0.1 * sin(t * 0.3), 0.6 + 0.05 * cos(t * 0.2));
    c += vec3(0.012, 0.008, 0.02) * exp(-length(p) * 1.4);
  }
  o = vec4(c, 1.0);
}`
const VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`

/** Ağır bir gölgelendirici ile ekran kartını yükler (küçük önizleme gösterir) */
function GpuLoad({ onFps }: { onFps: (fps: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    const gl = cv.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' })
    if (!gl) return
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'a')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const uT = gl.getUniformLocation(prog, 't')
    const uR = gl.getUniformLocation(prog, 'r')
    gl.viewport(0, 0, cv.width, cv.height)
    gl.uniform2f(uR, cv.width, cv.height)

    let raf = 0
    let frames = 0
    // Kare başına çizim sayısı FPS'e göre ayarlanır: güçlü kart da tam yüklensin, arayüz de donmasın (~30-50 FPS)
    let draws = 2
    let last = performance.now()
    const t0 = last
    const loop = () => {
      const n = performance.now()
      for (let i = 0; i < draws; i++) {
        gl.uniform1f(uT, (n - t0) / 1000 + i * 0.01)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      frames++
      if (n - last >= 1000) {
        const fps = Math.round((frames * 1000) / (n - last))
        if (fps > 50) draws = Math.min(64, draws + Math.max(1, Math.round(draws * 0.25)))
        else if (fps < 30 && draws > 1) draws = Math.max(1, Math.round(draws * 0.75))
        onFps(fps)
        frames = 0
        last = n
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [onFps])
  return <canvas ref={ref} width={1920} height={1080} className="mt-3 h-[135px] w-[240px] rounded-lg border border-line" />
}
