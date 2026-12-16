import clsx from 'clsx'
import { CircleCheck, Usb as UsbIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { UsbController, UsbDevice } from '@shared/types'
import { api, formatTime, useApi } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Button, Card, Check, PageHeader, ResultBar, Stat } from '@/components/ui'

interface PortHit {
  key: string
  label: string
  device: string
  at: number
}

interface LogItem {
  t: number
  text: string
  tone: 'ok' | 'muted'
}

/** "PCIROOT(0)#PCI(0801)#PCI(0003)#USBROOT(0)#USB(1)#USB(2)" → kontrolcü + port zinciri */
function parsePath(path: string | null): { controller: string; ports: number[] } | null {
  if (!path) return null
  const i = path.indexOf('#USBROOT')
  if (i < 0) return null
  const ports = [...path.slice(i).matchAll(/#USB\((\d+)\)/g)].map((m) => Number(m[1]))
  if (!ports.length) return null
  return { controller: path.slice(0, i), ports }
}

const STORAGE_KEY = 'pctest.usb.expected'

export function UsbPage() {
  const { autoResult } = useStore()
  const { data: controllers } = useApi<UsbController[]>('usb.controllers')
  const [devices, setDevices] = useState<UsbDevice[] | null>(null)
  const [hits, setHits] = useState<PortHit[]>([])
  const [log, setLog] = useState<LogItem[]>([])
  const [expected, setExpected] = useState<number>(() => Number(localStorage.getItem(STORAGE_KEY)) || 0)
  const [typec, setTypec] = useState({ data: false, charge: false, video: false })
  const prev = useRef<Map<string, UsbDevice> | null>(null)
  const ctrlOrder = useRef<string[]>([])

  const ctrlLetter = (c: string) => {
    if (!ctrlOrder.current.includes(c)) ctrlOrder.current = [...ctrlOrder.current, c].sort()
    return String.fromCharCode(65 + ctrlOrder.current.indexOf(c))
  }

  const portLabel = (d: UsbDevice) => {
    const p = parsePath(d.path)
    if (!p) return { key: d.id, label: 'Port bilinmiyor' }
    const label = `Kontrolcü ${ctrlLetter(p.controller)} · Port ${p.ports[0]}${p.ports.length > 1 ? ' (hub üzerinden)' : ''}`
    return { key: `${p.controller}|${p.ports[0]}`, label }
  }

  // USB izlemeyi başlat; liste her değiştiğinde farkı bul
  useEffect(() => {
    const apply = (list: UsbDevice[]) => {
      // Tüm kontrolcüleri önceden sırala ki harfler sabit kalsın
      for (const d of list) {
        const p = parsePath(d.path)
        if (p) ctrlLetter(p.controller)
      }
      const map = new Map(list.map((d) => [d.id, d]))
      const old = prev.current
      if (old) {
        for (const d of list) {
          if (old.has(d.id)) continue
          const { key, label } = portLabel(d)
          setHits((h) => [{ key, label, device: d.name ?? 'USB cihazı', at: Date.now() }, ...h])
          setLog((l) => [{ t: Date.now(), text: `Takıldı: ${d.name ?? 'USB cihazı'} → ${label}`, tone: 'ok' as const }, ...l].slice(0, 40))
        }
        for (const [id, d] of old) {
          if (!map.has(id)) setLog((l) => [{ t: Date.now(), text: `Çıkarıldı: ${d.name ?? 'USB cihazı'}`, tone: 'muted' as const }, ...l].slice(0, 40))
        }
      }
      prev.current = map
      setDevices(list)
    }
    const off = window.bridge.onUsbDevices(apply)
    api<UsbDevice[] | null>('usb.watch').then((list) => list && apply(list))
    // Type-C görüntü: bu sayfadayken harici ekran takılırsa
    const offDisp = window.bridge.onDisplaysChanged((k) => k === 'added' && setTypec((t) => ({ ...t, video: true })))
    return () => {
      off()
      offDisp()
      api('usb.unwatch').catch(() => undefined)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const ports = useMemo(() => {
    const m = new Map<string, PortHit[]>()
    for (const h of hits) {
      if (h.label === 'Port bilinmiyor') continue
      m.set(h.key, [...(m.get(h.key) ?? []), h])
    }
    return [...m.entries()].map(([key, list]) => ({ key, label: list[0].label, devices: [...new Set(list.map((x) => x.device))] }))
  }, [hits])

  useEffect(() => {
    if (expected > 0 && ports.length >= expected) autoResult('usb', 'pass', `${ports.length} port test edildi`)
  }, [ports.length, expected, autoResult])

  useEffect(() => {
    if (typec.data && typec.charge && typec.video) autoResult('typec', 'pass', 'Veri, şarj ve görüntü çalıştı')
  }, [typec, autoResult])

  const setExp = (n: number) => {
    const v = Math.max(0, Math.min(12, n))
    setExpected(v)
    localStorage.setItem(STORAGE_KEY, String(v))
  }

  const usb3 = controllers?.some((c) => /3\.\d|xhci|extensible/i.test(c.name))
  const usb4 = controllers?.some((c) => /usb4|thunderbolt/i.test(c.name))

  return (
    <div>
      <PageHeader
        title="USB ve Type-C Testi"
        subtitle="Her porta sırayla bir flash bellek / fare takın; port port işaretlenir"
        right={
          <Button
            onClick={() => {
              setHits([])
              setLog([])
              setTypec({ data: false, charge: false, video: false })
            }}
          >
            Sıfırla
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Test edilen port" value={expected ? `${ports.length} / ${expected}` : ports.length} tone={expected && ports.length >= expected ? 'pass' : 'accent'} />
        <Stat label="Takılı USB cihazı" value={devices?.length ?? '…'} />
        <Stat label="USB kontrolcü" value={controllers?.length ?? '…'} sub={usb4 ? 'USB4 / Thunderbolt var' : usb3 ? 'USB 3.x destekli' : undefined} />
        <div className="rounded-lg border border-line bg-panel-2 px-4 py-3">
          <div className="text-[11px] font-semibold tracking-wider text-subtle uppercase">Cihazdaki port sayısı</div>
          <div className="mt-1 flex items-center gap-2">
            <Button size="sm" onClick={() => setExp(expected - 1)}>
              −
            </Button>
            <span className="w-8 text-center text-xl font-bold tabular-nums">{expected || '—'}</span>
            <Button size="sm" onClick={() => setExp(expected + 1)}>
              +
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Çalışan portlar">
            {ports.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg border border-dashed border-line-strong p-6 text-sm text-muted">
                <UsbIcon className="size-6 text-accent" />
                Bir USB cihazı takın. Program açıldığında zaten takılı olanlar sayılmaz.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {ports.map((p) => (
                  <div key={p.key} className="flex items-start gap-3 rounded-lg border border-ok/40 bg-ok/10 p-3">
                    <CircleCheck className="mt-0.5 size-5 shrink-0 text-ok" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold">{p.label}</div>
                      <div className="truncate text-xs text-muted">{p.devices.join(', ')}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs text-subtle">
              Not: USB 3 portlarda USB 2 ve USB 3 cihazlar farklı port numarası gösterebilir. Tutarlı sonuç için hep aynı flash belleği kullanın.
            </p>
          </Card>

          <Card title="Olay günlüğü">
            {log.length === 0 ? (
              <p className="text-sm text-muted">{devices ? 'Takma / çıkarma bekleniyor…' : 'USB izleme başlatılıyor…'}</p>
            ) : (
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {log.map((l, i) => (
                  <div key={i} className="flex gap-3 text-sm">
                    <span className="font-mono text-xs text-subtle tabular-nums">{formatTime(l.t)}</span>
                    <span className={clsx(l.tone === 'ok' ? 'text-ok' : 'text-muted')}>{l.text}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Şu an takılı USB cihazları">
            <div className="max-h-64 space-y-1 overflow-y-auto">
              {devices?.map((d) => (
                <div key={d.id} className="flex items-center gap-3 rounded-md px-2 py-1 text-sm hover:bg-panel-2">
                  <span className="min-w-0 flex-1 truncate">{d.name}</span>
                  <span className="text-xs text-subtle">{portLabel(d).label}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Type-C kontrolü" className="h-fit">
            <div className="space-y-2">
              <Check
                done={typec.data}
                label="Veri (flash / telefon)"
                sub="Type-C cihaz takın, yukarıda port olarak görünmeli"
                onClick={() => setTypec((t) => ({ ...t, data: !t.data }))}
              />
              <Check
                done={typec.charge}
                label="Şarj (USB-C PD)"
                sub="Type-C şarj aletiyle şarj oluyor mu? Adaptör sayfasına bakın"
                onClick={() => setTypec((t) => ({ ...t, charge: !t.charge }))}
              />
              <Check
                done={typec.video}
                label="Görüntü (DisplayPort Alt Mode)"
                sub="Type-C → HDMI/DP ile ekran takılınca otomatik işaretlenir"
                onClick={() => setTypec((t) => ({ ...t, video: !t.video }))}
              />
            </div>
            <p className="mt-3 text-xs text-muted">Her Type-C port görüntü ve şarjı desteklemeyebilir; cihazın özelliklerine bakın.</p>
          </Card>
          <ResultBar id="usb" compact hint="Port sayısı girildiyse hepsi test edilince otomatik işaretlenir." />
          <ResultBar id="typec" compact />
        </div>
      </div>
    </div>
  )
}
