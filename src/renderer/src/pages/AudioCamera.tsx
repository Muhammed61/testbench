import clsx from 'clsx'
import { Camera, Mic, Play, Square, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card, ErrorBox, PageHeader, ResultBar } from '@/components/ui'

type AudioCtxWithSink = AudioContext & { setSinkId?: (id: string) => Promise<void> }

export function useDevices() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const refresh = useCallback(async () => {
    try {
      setDevices(await navigator.mediaDevices.enumerateDevices())
    } catch {
      /* yoksay */
    }
  }, [])
  useEffect(() => {
    refresh()
    navigator.mediaDevices.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh)
  }, [refresh])
  return { devices, refresh }
}

export function DeviceSelect({ list, value, onChange, empty }: { list: MediaDeviceInfo[]; value: string; onChange: (v: string) => void; empty: string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 w-full rounded-lg border border-line-strong bg-panel-2 px-2 text-sm outline-none focus:border-accent"
    >
      {list.length === 0 && <option value="">{empty}</option>}
      {list.map((d, i) => (
        <option key={d.deviceId || i} value={d.deviceId}>
          {d.label || `Cihaz ${i + 1}`}
        </option>
      ))}
    </select>
  )
}

export function AudioCameraPage() {
  const { devices, refresh } = useDevices()

  // Cihaz adlarının görünmesi için bir kez mikrofon izni alınır
  useEffect(() => {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        s.getTracks().forEach((t) => t.stop())
        refresh()
      })
      .catch(() => undefined)
  }, [refresh])

  return (
    <div>
      <PageHeader title="Ses ve Kamera Testi" subtitle="Hoparlör (sol/sağ), mikrofon ve web kamerası" />
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-3 xl:grid-cols-2">
        <SpeakerCard outputs={devices.filter((d) => d.kind === 'audiooutput')} />
        <MicCard inputs={devices.filter((d) => d.kind === 'audioinput')} />
        <CameraCard cams={devices.filter((d) => d.kind === 'videoinput')} onStarted={refresh} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Hoparlör

function SpeakerCard({ outputs }: { outputs: MediaDeviceInfo[] }) {
  const ctxRef = useRef<AudioCtxWithSink | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const [sink, setSink] = useState('default')
  const [volume, setVolume] = useState(0.5)
  const [playing, setPlaying] = useState<string | null>(null)

  const ctx = () => {
    if (!ctxRef.current) ctxRef.current = new AudioContext() as AudioCtxWithSink
    return ctxRef.current
  }

  useEffect(() => {
    if (ctxRef.current?.setSinkId && sink) ctxRef.current.setSinkId(sink === 'default' ? '' : sink).catch(() => undefined)
  }, [sink])

  useEffect(
    () => () => {
      stopRef.current?.()
      ctxRef.current?.close()
    },
    []
  )

  const play = async (id: string, opts: { pan: number; freq: number; sweepTo?: number; dur: number }) => {
    stopRef.current?.()
    const c = ctx()
    if (c.setSinkId && sink !== 'default') await c.setSinkId(sink).catch(() => undefined)
    await c.resume()
    const osc = c.createOscillator()
    const gain = c.createGain()
    const pan = c.createStereoPanner()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(opts.freq, c.currentTime)
    if (opts.sweepTo) osc.frequency.exponentialRampToValueAtTime(opts.sweepTo, c.currentTime + opts.dur)
    pan.pan.value = opts.pan
    gain.gain.setValueAtTime(0, c.currentTime)
    gain.gain.linearRampToValueAtTime(volume, c.currentTime + 0.05)
    gain.gain.setValueAtTime(volume, c.currentTime + opts.dur - 0.1)
    gain.gain.linearRampToValueAtTime(0, c.currentTime + opts.dur)
    osc.connect(gain).connect(pan).connect(c.destination)
    osc.start()
    osc.stop(c.currentTime + opts.dur)
    setPlaying(id)
    const end = () => setPlaying((p) => (p === id ? null : p))
    osc.onended = end
    stopRef.current = () => {
      try {
        osc.stop()
      } catch {
        /* zaten durdu */
      }
      end()
    }
  }

  const tests = [
    { id: 'left', label: 'Sol hoparlör', run: () => play('left', { pan: -1, freq: 440, dur: 1.5 }) },
    { id: 'right', label: 'Sağ hoparlör', run: () => play('right', { pan: 1, freq: 440, dur: 1.5 }) },
    { id: 'both', label: 'İki taraf', run: () => play('both', { pan: 0, freq: 660, dur: 1.5 }) },
    { id: 'bass', label: 'Bas (80 Hz)', run: () => play('bass', { pan: 0, freq: 80, dur: 2 }) },
    { id: 'sweep', label: 'Frekans taraması', run: () => play('sweep', { pan: 0, freq: 60, sweepTo: 14000, dur: 8 }) }
  ]

  return (
    <Card title={<><Volume2 className="size-4" /> Hoparlör</>}>
      <div className="space-y-3">
        <DeviceSelect list={outputs} value={sink} onChange={setSink} empty="Varsayılan çıkış" />
        <div className="grid grid-cols-2 gap-2">
          {tests.map((t) => (
            <Button key={t.id} onClick={t.run} className={clsx(playing === t.id && 'border-accent text-accent', t.id === 'sweep' && 'col-span-2')}>
              <Play className="size-3.5" /> {t.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted">Ses</span>
          <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(+e.target.value)} className="flex-1 accent-[var(--accent)]" />
          <span className="w-10 text-right tabular-nums">%{Math.round(volume * 100)}</span>
          <Button size="sm" variant="ghost" onClick={() => stopRef.current?.()} disabled={!playing}>
            <Square className="size-3.5" />
          </Button>
        </div>
        <p className="text-xs text-muted">Taramada cızırtı, titreşim veya kesilme olmamalı. Sol/sağ doğru taraftan gelmeli.</p>
        <ResultBar id="speaker" compact />
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- Mikrofon

function MicCard({ inputs }: { inputs: MediaDeviceInfo[] }) {
  const [dev, setDev] = useState('')
  const [level, setLevel] = useState(0)
  const [peak, setPeak] = useState(-Infinity)
  const [active, setActive] = useState(false)
  const [recording, setRecording] = useState(0)
  const [clip, setClip] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const rafRef = useRef(0)

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    ctxRef.current?.close().catch(() => undefined)
    ctxRef.current = null
    setActive(false)
    setLevel(0)
  }, [])

  useEffect(() => stop, [stop])
  useEffect(() => () => void (clip && URL.revokeObjectURL(clip)), [clip])

  const start = async (deviceId = dev) => {
    stop()
    setError(null)
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
      streamRef.current = s
      const c = new AudioContext()
      ctxRef.current = c
      const an = c.createAnalyser()
      an.fftSize = 2048
      c.createMediaStreamSource(s).connect(an)
      const buf = new Float32Array(an.fftSize)
      let peakDb = -Infinity
      const loop = () => {
        an.getFloatTimeDomainData(buf)
        let sum = 0
        for (const v of buf) sum += v * v
        const rms = Math.sqrt(sum / buf.length)
        const db = 20 * Math.log10(rms || 1e-8)
        if (db > peakDb) {
          peakDb = db
          setPeak(db)
        }
        setLevel(Math.max(0, Math.min(1, (db + 60) / 60)))
        rafRef.current = requestAnimationFrame(loop)
      }
      loop()
      setActive(true)
    } catch (e) {
      setError('Mikrofon açılamadı: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  const record = async () => {
    if (!streamRef.current) await start()
    const s = streamRef.current
    if (!s) return
    const rec = new MediaRecorder(s)
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    rec.onstop = () => {
      const url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }))
      setClip(url)
      setRecording(0)
      new Audio(url).play().catch(() => undefined)
    }
    rec.start()
    let left = 5
    setRecording(left)
    const t = setInterval(() => {
      left--
      setRecording(left)
      if (left <= 0) {
        clearInterval(t)
        if (rec.state === 'recording') rec.stop()
      }
    }, 1000)
  }

  return (
    <Card title={<><Mic className="size-4" /> Mikrofon</>}>
      <div className="space-y-3">
        <DeviceSelect
          list={inputs}
          value={dev}
          onChange={(v) => {
            setDev(v)
            if (active) start(v)
          }}
          empty="Mikrofon bulunamadı"
        />
        <div className="flex gap-2">
          <Button variant={active ? 'outline' : 'primary'} onClick={() => (active ? stop() : start())} className="flex-1">
            {active ? 'Durdur' : 'Dinlemeyi başlat'}
          </Button>
          <Button onClick={record} disabled={recording > 0} className="flex-1">
            {recording > 0 ? `Kaydediliyor… ${recording}` : '5 sn kaydet ve dinlet'}
          </Button>
        </div>
        <div>
          <div className="h-4 overflow-hidden rounded-full bg-panel-3">
            <div
              className={clsx('h-full rounded-full transition-[width] duration-75', level > 0.85 ? 'bg-bad' : level > 0.6 ? 'bg-warn' : 'bg-ok')}
              style={{ width: `${level * 100}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>Seviye</span>
            <span className="tabular-nums">En yüksek: {Number.isFinite(peak) ? `${peak.toFixed(1)} dB` : '—'}</span>
          </div>
        </div>
        {clip && <audio src={clip} controls className="h-9 w-full" />}
        {error && <ErrorBox error={error} />}
        <p className="text-xs text-muted">Konuşunca çubuk hareket etmeli; kayıtta cızırtı veya boğukluk olmamalı.</p>
        <ResultBar id="mic" compact />
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- Kamera

function CameraCard({ cams, onStarted }: { cams: MediaDeviceInfo[]; onStarted: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [dev, setDev] = useState('')
  const [info, setInfo] = useState<string | null>(null)
  const [mirror, setMirror] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setInfo(null)
  }, [])

  useEffect(() => stop, [stop])

  const start = async (deviceId = dev) => {
    stop()
    setError(null)
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 } }
      })
      streamRef.current = s
      videoRef.current!.srcObject = s
      await videoRef.current!.play()
      const st = s.getVideoTracks()[0].getSettings()
      setInfo(`${st.width} × ${st.height}${st.frameRate ? ` · ${Math.round(st.frameRate)} fps` : ''}`)
      onStarted()
    } catch (e) {
      setError('Kamera açılamadı: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  return (
    <Card
      title={<><Camera className="size-4" /> Kamera</>}
      right={info && <span className="text-xs font-semibold text-ok">{info}</span>}
    >
      <div className="space-y-3">
        <DeviceSelect
          list={cams}
          value={dev}
          onChange={(v) => {
            setDev(v)
            if (streamRef.current) start(v)
          }}
          empty="Kamera bulunamadı"
        />
        <div className="relative aspect-video overflow-hidden rounded-lg border border-line bg-black">
          <video ref={videoRef} muted playsInline className={clsx('size-full object-contain', mirror && '-scale-x-100')} />
          {!info && <div className="absolute inset-0 grid place-items-center text-sm text-subtle">Kamera kapalı</div>}
        </div>
        <div className="flex gap-2">
          <Button variant={info ? 'outline' : 'primary'} onClick={() => (info ? stop() : start())} className="flex-1">
            {info ? 'Kamerayı kapat' : 'Kamerayı aç'}
          </Button>
          <Button onClick={() => setMirror((m) => !m)}>Ayna</Button>
        </div>
        {error && <ErrorBox error={error} />}
        <p className="text-xs text-muted">Görüntü net olmalı; renk bozulması, çizgi, kararma olmamalı. Kamera ışığının yandığını kontrol edin.</p>
        <ResultBar id="camera" compact />
      </div>
    </Card>
  )
}
