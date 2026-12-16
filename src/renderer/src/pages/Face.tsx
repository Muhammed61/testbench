import clsx from 'clsx'
import { Fingerprint, RefreshCw, ScanFace, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FaceBox, HelloStatus } from '@shared/types'
import { api, useApi } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Button, Card, Check, ErrorBox, Loading, PageHeader, ResultBar, Row } from '@/components/ui'
import { DeviceSelect, useDevices } from './AudioCamera'

const AVAILABILITY_TR: Record<string, string> = {
  Available: 'Kurulu ve kullanılabilir',
  DeviceNotPresent: 'Biyometrik cihaz yok',
  NotConfiguredForUser: 'Bu kullanıcı için kurulmamış',
  DisabledByPolicy: 'Yönetici politikasıyla kapatılmış',
  DeviceBusy: 'Cihaz meşgul'
}

const VERIFY_TR: Record<string, string> = {
  Verified: 'Doğrulandı',
  DeviceNotPresent: 'Biyometrik cihaz yok',
  NotConfiguredForUser: 'Bu kullanıcı için kurulmamış',
  DisabledByPolicy: 'Yönetici politikasıyla kapatılmış',
  DeviceBusy: 'Cihaz meşgul',
  RetriesExhausted: 'Çok fazla başarısız deneme',
  Canceled: 'İptal edildi'
}

/** Algılama için kameradan alınan karenin genişliği (küçük kare hızlı işlenir) */
const DETECT_W = 320

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export function FacePage() {
  return (
    <div>
      <PageHeader title="Yüz Tanıma" subtitle="Kamera ile yüz algılama ve Windows Hello kontrolü" />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <FaceDetectCard />
        <div className="space-y-4">
          <HelloCard />
          <ResultBar id="face" hint="Kamera yüzü algılayıp takip ediyorsa ve Windows Hello yüz ile açılıyorsa sorunsuz işaretleyin." />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Kamera ile yüz algılama

function FaceDetectCard() {
  const { autoResult } = useStore()
  const { devices, refresh } = useDevices()
  const cams = devices.filter((d) => d.kind === 'videoinput')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const loopRef = useRef(0)
  const [dev, setDev] = useState('')
  const [aspect, setAspect] = useState(16 / 9)
  const [running, setRunning] = useState(false)
  const [faces, setFaces] = useState<FaceBox[]>([])
  const [frame, setFrame] = useState({ w: DETECT_W, h: 180 })
  const [error, setError] = useState<string | null>(null)
  const [seen, setSeen] = useState({ video: false, face: false, moved: false })
  const xs = useRef({ min: 1, max: 0 })

  const stop = useCallback(() => {
    loopRef.current++
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setRunning(false)
    setFaces([])
  }, [])

  useEffect(
    () => () => {
      stop()
      api('face.stop').catch(() => undefined)
    },
    [stop]
  )

  // Üç adım tamamlanınca sonucu otomatik işaretle
  useEffect(() => {
    if (seen.video && seen.face && seen.moved) autoResult('face', 'pass', 'Kamera yüzü algıladı ve takip etti')
  }, [seen, autoResult])

  const detectLoop = async (id: number) => {
    const video = videoRef.current!
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    while (loopRef.current === id) {
      if (video.videoWidth) {
        const w = DETECT_W
        const h = Math.round((video.videoHeight / video.videoWidth) * w)
        canvas.width = w
        canvas.height = h
        ctx.drawImage(video, 0, 0, w, h)
        const rgba = ctx.getImageData(0, 0, w, h).data
        const gray = new Uint8Array(w * h)
        for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8
        try {
          const list = await api<FaceBox[]>('face.detect', w, h, toBase64(gray))
          if (loopRef.current !== id) break
          setFrame({ w, h })
          setFaces(list)
          if (list.length) {
            const f = list.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a))
            const cx = (f.x + f.w / 2) / w
            xs.current = { min: Math.min(xs.current.min, cx), max: Math.max(xs.current.max, cx) }
            const moved = xs.current.max - xs.current.min >= 0.25
            setSeen((s) => (s.face && s.moved === moved ? s : { ...s, face: true, moved: s.moved || moved }))
          }
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
          break
        }
      }
      await new Promise((r) => setTimeout(r, 120))
    }
  }

  const start = async (deviceId = dev) => {
    stop()
    setError(null)
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1280 }, height: { ideal: 720 } }
      })
      streamRef.current = s
      const v = videoRef.current!
      v.srcObject = s
      await v.play()
      const st = s.getVideoTracks()[0].getSettings()
      if (st.width && st.height) setAspect(st.width / st.height)
      setRunning(true)
      setSeen((x) => ({ ...x, video: true }))
      xs.current = { min: 1, max: 0 }
      refresh()
      detectLoop(++loopRef.current)
    } catch (e) {
      setError('Kamera açılamadı: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  const camLabel = (d: MediaDeviceInfo) => /\bIR\b|infrared|kızılötesi/i.test(d.label)
  const irCams = cams.filter(camLabel)

  return (
    <Card
      title={
        <>
          <ScanFace className="size-4" /> Kamera ile yüz algılama
        </>
      }
      right={
        running && (
          <span className={clsx('text-xs font-semibold', faces.length ? 'text-ok' : 'text-muted')}>
            {faces.length ? `${faces.length} yüz algılandı` : 'Yüz aranıyor…'}
          </span>
        )
      }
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
        {irCams.length > 0 && <p className="text-xs text-accent">IR (kızılötesi) kamera listede görünüyor: {irCams.map((c) => c.label).join(', ')}</p>}

        <div className="relative mx-auto max-h-[460px] overflow-hidden rounded-lg border border-line bg-black" style={{ aspectRatio: aspect }}>
          {/* Ayna görüntüsü: kutular da videoyla birlikte çevrilir */}
          <div className="relative size-full -scale-x-100">
            <video ref={videoRef} muted playsInline className="size-full object-cover" />
            {faces.map((f, i) => (
              <div
                key={i}
                className="absolute rounded-md border-2 border-ok"
                style={{
                  left: `${(f.x / frame.w) * 100}%`,
                  top: `${(f.y / frame.h) * 100}%`,
                  width: `${(f.w / frame.w) * 100}%`,
                  height: `${(f.h / frame.h) * 100}%`
                }}
              />
            ))}
          </div>
          {!running && <div className="absolute inset-0 grid place-items-center text-sm text-subtle">Kamera kapalı</div>}
        </div>

        <div className="flex gap-2">
          <Button variant={running ? 'outline' : 'primary'} onClick={() => (running ? stop() : start())} className="flex-1">
            {running ? 'Kamerayı kapat' : 'Kamerayı aç ve yüz ara'}
          </Button>
          <Button
            onClick={() => {
              setSeen({ video: running, face: false, moved: false })
              xs.current = { min: 1, max: 0 }
            }}
          >
            <RefreshCw className="size-4" /> Sıfırla
          </Button>
        </div>
        {error && <ErrorBox error={error} />}

        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <Check done={seen.video} label="Kamera görüntüsü" sub="Kamera açıldı" />
          <Check done={seen.face} label="Yüz algılandı" sub="Kameraya bakın" />
          <Check done={seen.moved} label="Takip" sub="Başınızı sağa sola kaydırın" />
        </div>
        <p className="text-xs text-muted">
          Algılama Windows'un kendi yüz algılayıcısıyla bilgisayarın içinde yapılır; görüntü kaydedilmez ve hiçbir yere gönderilmez.
        </p>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- Windows Hello

function HelloCard() {
  const { data, error, loading, reload } = useApi<HelloStatus>('hello.status')
  const [verifying, setVerifying] = useState(false)
  const [verify, setVerify] = useState<string | null>(null)

  const runVerify = async () => {
    setVerifying(true)
    setVerify(null)
    try {
      setVerify(await api<string>('hello.verify'))
    } catch (e) {
      setVerify('Error: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setVerifying(false)
    }
  }

  const hasHardware = !!data && (data.irCameras.length > 0 || data.biometric.length > 0)

  return (
    <Card
      title={
        <>
          <Fingerprint className="size-4" /> Windows Hello
        </>
      }
      right={
        <Button size="sm" variant="ghost" onClick={reload} disabled={loading}>
          <RefreshCw className={clsx('size-3.5', loading && 'animate-spin')} />
        </Button>
      }
    >
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data ? (
        <div className="space-y-3">
          <div>
            <Row label="Windows Hello" value={data.availability ? (AVAILABILITY_TR[data.availability] ?? data.availability) : 'Okunamadı'} />
            <Row
              label="IR kamera"
              value={data.irCameras.length ? data.irCameras.map((c) => `${c.name}${c.status !== 'OK' ? ` (${c.status})` : ''}`).join(', ') : 'Bulunamadı'}
            />
            <Row
              label="Biyometrik cihaz"
              value={data.biometric.length ? data.biometric.map((c) => `${c.name}${c.status !== 'OK' ? ` (${c.status})` : ''}`).join(', ') : 'Bulunamadı'}
            />
          </div>

          {!hasHardware && (
            <div className="rounded-lg border border-line bg-panel-2 px-3 py-2 text-xs text-muted">
              Bu bilgisayarda Windows Hello yüz tanıma donanımı (IR kamera) görünmüyor. Yüz ile giriş, IR kameralı dizüstülerde bulunur;
              normal kamerayla yüz algılama testi soldan yapılabilir.
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button onClick={runVerify} disabled={verifying || data.availability !== 'Available'}>
              <ScanFace className="size-4" /> {verifying ? 'Windows Hello bekleniyor…' : 'Windows Hello ile doğrula'}
            </Button>
            <Button variant="ghost" onClick={() => api('hello.openSettings').catch(() => undefined)}>
              <Settings2 className="size-4" /> Oturum açma seçenekleri
            </Button>
          </div>
          {verify && (
            <div
              className={clsx(
                'rounded-lg border px-3 py-2 text-sm font-semibold',
                verify === 'Verified' ? 'border-ok/40 bg-ok/10 text-ok' : 'border-warn/40 bg-warn/10 text-warn'
              )}
            >
              {VERIFY_TR[verify] ?? verify}
            </div>
          )}
          <p className="text-xs text-subtle">
            Doğrulama penceresinde yüz ile giriş seçilmeli; PIN ile geçilirse yüz tanıma test edilmiş olmaz. Yüz tanıma kurulu değilse
            "Oturum açma seçenekleri"nden kurulum ekranı açılır: orada IR kamera görüntüsü geliyorsa kamera çalışıyordur.
          </p>
        </div>
      ) : null}
    </Card>
  )
}
