import clsx from 'clsx'
import { MonitorPlay, Play, RefreshCw, Volume2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { DisplayReport } from '@shared/types'
import { api, formatTime, useApi } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Button, Card, Check, ErrorBox, Loading, PageHeader, ResultBar, Row } from '@/components/ui'

type AudioCtxWithSink = AudioContext & { setSinkId?: (id: string) => Promise<void> }

// Ekran kartı / monitör üzerinden ses çıkışı olduğu anlaşılan cihaz adları
const HDMI_AUDIO = /hdmi|displayport|display audio|nvidia high definition|amd high definition|intel.*(display|hdmi)|monitor|monitör/i

interface LogItem {
  t: number
  text: string
}

export function HdmiPage() {
  const { data, error, loading, reload } = useApi<DisplayReport>('display.info')
  const { autoResult } = useStore()
  const [added, setAdded] = useState(false)
  const [removed, setRemoved] = useState(false)
  const [log, setLog] = useState<LogItem[]>([])
  const [patternErr, setPatternErr] = useState<string | null>(null)

  useEffect(() => {
    const off = window.bridge.onDisplaysChanged((kind) => {
      if (kind === 'added') {
        setAdded(true)
        setLog((l) => [{ t: Date.now(), text: 'Harici ekran takıldı' }, ...l])
      } else if (kind === 'removed') {
        setRemoved(true)
        setLog((l) => [{ t: Date.now(), text: 'Harici ekran çıkarıldı' }, ...l])
      }
      if (kind !== 'changed') reload()
    })
    return off
  }, [reload])

  const externals = useMemo(() => {
    if (!data) return []
    // Dizüstünde dahili panel dışındakiler; masaüstünde ana ekran dışındakiler harici sayılır
    const hasInternal = data.displays.some((d) => d.internal)
    return data.displays.filter((d) => (hasInternal ? !d.internal : !d.primary))
  }, [data])

  const detected = externals.length > 0 || added
  useEffect(() => {
    if (externals.length > 0) autoResult('hdmi', 'pass', `${externals[0].width}×${externals[0].height} @ ${Math.round(externals[0].frequency)} Hz`)
  }, [externals, autoResult])

  const openPattern = async (id: number) => {
    setPatternErr(null)
    try {
      await api('display.openPattern', id)
    } catch (e) {
      setPatternErr(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div>
      <PageHeader
        title="HDMI Testi"
        subtitle="Harici ekran çıkışı (HDMI / DisplayPort / Type-C) ve HDMI üzerinden ses"
        right={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={clsx('size-4', loading && 'animate-spin')} /> Yenile
          </Button>
        }
      />
      {loading && !data && <Loading />}
      {error && <ErrorBox error={error} />}
      {patternErr && <ErrorBox error={patternErr} />}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Bağlı ekranlar">
            {data && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {data.displays.map((d) => {
                  const ext = externals.some((x) => x.id === d.id)
                  return (
                    <div key={d.id} className={clsx('rounded-lg border p-3', ext ? 'border-ok/50 bg-ok/5' : 'border-line bg-panel-2')}>
                      <div className="mb-1 flex items-center gap-2 text-sm font-bold">
                        {ext ? 'Harici ekran' : d.internal ? 'Dahili panel' : 'Ana ekran'}
                        {d.primary && <span className="rounded bg-accent/20 px-1.5 text-[10px] text-accent uppercase">Ana</span>}
                      </div>
                      <Row label="Çözünürlük" value={`${d.width} × ${d.height}`} />
                      <Row label="Yenileme hızı" value={`${Math.round(d.frequency)} Hz`} />
                      <Button size="sm" className="mt-2 w-full" onClick={() => openPattern(d.id)}>
                        <MonitorPlay className="size-3.5" /> Bu ekranda test deseni aç
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
            {data && externals.length === 0 && (
              <p className="mt-3 rounded-lg border border-dashed border-line-strong p-4 text-sm text-muted">
                Harici ekran bulunamadı. HDMI kablosunu takın; Windows ekranı algılayınca burada otomatik görünür. Görüntü gelmiyorsa Win+P ile
                "Genişlet"i seçin.
              </p>
            )}
          </Card>

          <HdmiAudioCard />
        </div>

        <div className="space-y-4">
          <Card title="Adımlar" className="h-fit">
            <div className="space-y-2">
              <Check done={detected} label="Harici ekran algılandı" sub="HDMI kablosunu takın" />
              <Check done={added && removed} label="Çıkarıp takınca algılanıyor" sub="Gevşek port kontrolü" />
            </div>
            {log.length > 0 && (
              <div className="mt-3 space-y-1 border-t border-line pt-3">
                {log.slice(0, 8).map((l, i) => (
                  <div key={i} className="flex gap-2 text-xs">
                    <span className="font-mono text-subtle">{formatTime(l.t)}</span>
                    <span className="text-muted">{l.text}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <ResultBar id="hdmi" compact hint="Harici ekran algılanınca otomatik işaretlenir; desende sorun varsa değiştirin." />
          <ResultBar id="hdmiAudio" compact />
        </div>
      </div>
    </div>
  )
}

function HdmiAudioCard() {
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([])
  const [sink, setSink] = useState('')
  const [playing, setPlaying] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const refresh = async () => {
      try {
        // Adların görünmesi için bir kez izin alınır
        const s = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null)
        s?.getTracks().forEach((t) => t.stop())
        const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'communications')
        setOutputs(list)
        setSink((cur) => cur || list.find((d) => HDMI_AUDIO.test(d.label))?.deviceId || '')
      } catch {
        /* yoksay */
      }
    }
    refresh()
    navigator.mediaDevices.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh)
  }, [])

  const play = async () => {
    setErr(null)
    const ctx = new AudioContext() as AudioCtxWithSink
    try {
      if (sink && ctx.setSinkId) await ctx.setSinkId(sink === 'default' ? '' : sink)
      setPlaying(true)
      // Üç kısa bip: sol, sağ, ikisi
      for (const [i, pan] of [-1, 1, 0].entries()) {
        const t0 = ctx.currentTime + i * 0.7
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        const p = ctx.createStereoPanner()
        osc.frequency.value = 880
        p.pan.value = pan
        g.gain.setValueAtTime(0, t0)
        g.gain.linearRampToValueAtTime(0.4, t0 + 0.03)
        g.gain.setValueAtTime(0.4, t0 + 0.45)
        g.gain.linearRampToValueAtTime(0, t0 + 0.5)
        osc.connect(g).connect(p).connect(ctx.destination)
        osc.start(t0)
        osc.stop(t0 + 0.5)
      }
      await new Promise((r) => setTimeout(r, 2300))
    } catch (e) {
      setErr('Ses çalınamadı: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setPlaying(false)
      ctx.close().catch(() => undefined)
    }
  }

  const hdmiOutputs = outputs.filter((d) => HDMI_AUDIO.test(d.label))

  return (
    <Card
      title={
        <>
          <Volume2 className="size-4" /> HDMI ses çıkışı
        </>
      }
    >
      <div className="space-y-3">
        <select
          value={sink}
          onChange={(e) => setSink(e.target.value)}
          className="h-9 w-full rounded-lg border border-line-strong bg-panel-2 px-2 text-sm outline-none focus:border-accent"
        >
          <option value="">Varsayılan çıkış</option>
          {outputs.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {HDMI_AUDIO.test(d.label) ? '🖥 ' : ''}
              {d.label || 'Ses çıkışı'}
            </option>
          ))}
        </select>
        <Button variant="primary" onClick={play} disabled={playing}>
          <Play className="size-4" /> {playing ? 'Çalıyor…' : 'Seçili çıkışta test sesi çal'}
        </Button>
        {err && <ErrorBox error={err} />}
        <p className="text-xs text-muted">
          {hdmiOutputs.length
            ? `Ekran üzerinden ses çıkışı bulundu: ${hdmiOutputs.map((d) => d.label).join(', ')}. Ses TV / monitör hoparlöründen gelmeli.`
            : 'HDMI ses çıkışı henüz görünmüyor. Hoparlörlü bir TV / monitör takınca listede belirir.'}
        </p>
      </div>
    </Card>
  )
}
