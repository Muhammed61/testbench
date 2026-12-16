import clsx from 'clsx'
import { Gauge, HardDrive, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { DiskBench, DiskInfo, DiskReport } from '@shared/types'
import { api, formatBytes, useApi } from '@/lib/api'
import { useStore, type TestStatus } from '@/lib/store'
import { Button, Card, ErrorBox, Loading, PageHeader, ResultBar, Row, Stat } from '@/components/ui'

export const HEALTH_TR: Record<string, string> = { Healthy: 'Sağlıklı', Warning: 'Uyarı', Unhealthy: 'Arızalı', Unknown: 'Bilinmiyor' }

/** Disk sağlığından önerilen sonuç */
function diskStatus(d: DiskInfo): TestStatus {
  if (d.health === 'Unhealthy') return 'fail'
  if (d.health === 'Warning') return 'warn'
  if (d.wear != null && d.wear >= 90) return 'fail'
  if (d.wear != null && d.wear >= 70) return 'warn'
  if ((d.readErrors ?? 0) > 0 || (d.writeErrors ?? 0) > 0) return 'warn'
  if (d.temperature != null && d.temperature >= 70) return 'warn'
  return 'pass'
}

function worst(list: TestStatus[]): TestStatus {
  return list.includes('fail') ? 'fail' : list.includes('warn') ? 'warn' : 'pass'
}

const fmtSpeed = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('tr-TR') : v.toFixed(1))

export function DiskPage() {
  const { data, error, loading, reload } = useApi<DiskReport>('disk.info')
  const { autoResult, meta } = useStore()
  const [bench, setBench] = useState<Record<string, DiskBench>>({})
  const [running, setRunning] = useState<string | null>(null)
  const [benchErr, setBenchErr] = useState<string | null>(null)

  useEffect(() => {
    if (!data?.disks.length) return
    const sts = data.disks.map(diskStatus)
    const bad = data.disks.filter((_, i) => sts[i] !== 'pass').map((d) => d.name)
    const note = bad.length ? `Kontrol edilmeli: ${bad.join(', ')}` : `${data.disks.length} disk sağlıklı`
    autoResult('disk', worst(sts), data.reliabilityAvailable ? note : `${note} (SMART sayaçları okunamadı)`)
  }, [data, autoResult])

  const runBench = async (letter: string) => {
    setRunning(letter)
    setBenchErr(null)
    try {
      const r = await api<DiskBench>('disk.bench', letter)
      setBench((b) => ({ ...b, [letter]: r }))
    } catch (e) {
      setBenchErr(`${letter}: sürücüsü test edilemedi: ` + (e instanceof Error ? e.message : String(e)))
    } finally {
      setRunning(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Disk / SSD Testi"
        subtitle="Sağlık durumu, SMART sayaçları ve okuma/yazma hızı"
        right={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={clsx('size-4', loading && 'animate-spin')} /> Yenile
          </Button>
        }
      />

      {loading && !data && <Loading text="Diskler okunuyor…" />}
      {error && <ErrorBox error={error} />}
      {data && !data.reliabilityAvailable && (
        <div className="mb-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
          {meta?.isAdmin
            ? 'Bu diskler sıcaklık / aşınma / çalışma saati bilgisi vermiyor.'
            : 'Sıcaklık, aşınma ve çalışma saati için programı yönetici olarak açın (TestBench-Ac.bat → sağ tık → Yönetici olarak çalıştır).'}
        </div>
      )}
      {benchErr && (
        <div className="mb-4">
          <ErrorBox error={benchErr} />
        </div>
      )}

      <div className="space-y-4">
        {data?.disks.map((d) => {
          const st = diskStatus(d)
          return (
            <Card
              key={d.number}
              title={
                <>
                  <HardDrive className="size-4" /> {d.name}
                </>
              }
              right={
                <span
                  className={clsx(
                    'rounded-md px-2 py-1 text-xs font-bold',
                    st === 'pass' && 'bg-ok/15 text-ok',
                    st === 'warn' && 'bg-warn/15 text-warn',
                    st === 'fail' && 'bg-bad/15 text-bad'
                  )}
                >
                  {HEALTH_TR[d.health] ?? d.health}
                </span>
              }
            >
              <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Stat label="Tür" value={`${d.media === 'Unspecified' ? '—' : d.media} · ${d.bus}`} />
                <Stat label="Kapasite" value={formatBytes(d.size)} />
                <Stat
                  label="Sıcaklık"
                  value={d.temperature != null ? `${d.temperature} °C` : '—'}
                  tone={d.temperature != null && d.temperature >= 70 ? 'warn' : undefined}
                  sub={d.temperatureMax ? `En yüksek ${d.temperatureMax} °C` : undefined}
                />
                <Stat
                  label="Kalan ömür"
                  value={d.wear != null ? `%${100 - d.wear}` : '—'}
                  tone={d.wear == null ? undefined : d.wear >= 90 ? 'fail' : d.wear >= 70 ? 'warn' : 'pass'}
                  sub={d.wear != null ? `%${d.wear} kullanılmış` : d.media === 'HDD' ? 'HDD için geçerli değil' : undefined}
                />
                <Stat label="Çalışma süresi" value={d.powerOnHours != null ? `${d.powerOnHours.toLocaleString('tr-TR')} sa` : '—'} />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <Row label="Seri no" value={d.serial || '—'} />
                  <Row label="Yazılım (firmware)" value={d.firmware} />
                  <Row label="Okuma / yazma hatası" value={d.readErrors != null ? `${d.readErrors} / ${d.writeErrors ?? 0}` : '—'} />
                  <Row label="Açma-kapama sayısı" value={d.startStop ?? '—'} />
                </div>
                <div className="space-y-2">
                  {d.volumes.length === 0 && <p className="text-sm text-muted">Bu diskte harf atanmış bölüm yok.</p>}
                  {d.volumes.map((v) => {
                    const b = bench[v.letter]
                    const used = v.size ? (v.size - v.free) / v.size : 0
                    return (
                      <div key={v.letter} className="rounded-lg border border-line bg-panel-2 p-3">
                        <div className="flex items-center gap-3">
                          <div className="text-lg font-extrabold">{v.letter}:</div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold">{v.label || 'Yerel Disk'}</div>
                            <div className="text-xs text-muted">
                              {formatBytes(v.free)} boş / {formatBytes(v.size)} · {v.fs}
                            </div>
                          </div>
                          <Button size="sm" onClick={() => runBench(v.letter)} disabled={running !== null}>
                            <Gauge className="size-3.5" /> {running === v.letter ? 'Ölçülüyor…' : 'Hız testi'}
                          </Button>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel-3">
                          <div className={clsx('h-full rounded-full', used > 0.9 ? 'bg-bad' : 'bg-muted')} style={{ width: `${used * 100}%` }} />
                        </div>
                        {running === v.letter && <p className="mt-2 text-xs text-muted">Test 10–40 saniye sürer, programı kapatmayın…</p>}
                        {b && (
                          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                            <BenchCell label="Sıralı okuma" value={`${fmtSpeed(b.seqRead)} MB/s`} />
                            <BenchCell label="Sıralı yazma" value={`${fmtSpeed(b.seqWrite)} MB/s`} />
                            <BenchCell label="4K rastgele okuma" value={`${fmtSpeed(b.rnd4kRead)} MB/s`} sub={`${Math.round(b.rnd4kIops).toLocaleString('tr-TR')} IOPS`} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      <Card title="Hız değerleri ne olmalı?" className="mt-4">
        <div className="grid grid-cols-1 gap-2 text-sm text-muted md:grid-cols-3">
          <div>
            <b className="text-fg">HDD:</b> 80–200 MB/s sıralı, 4K çok düşük (≈1 MB/s) normaldir.
          </div>
          <div>
            <b className="text-fg">SATA SSD:</b> 400–560 MB/s sıralı, 4K 20–50 MB/s.
          </div>
          <div>
            <b className="text-fg">NVMe SSD:</b> 1.500–7.000 MB/s sıralı, 4K 40–90 MB/s.
          </div>
        </div>
        <p className="mt-2 text-xs text-subtle">Test geçici bir dosya yazar ve sonra siler; diskteki verilere dokunmaz. Önbellek atlanır.</p>
      </Card>

      <div className="mt-4">
        <ResultBar id="disk" hint="Disk sağlığı, aşınma ve hatalara göre otomatik önerilir. Hız beklenenden çok düşükse not edin." />
      </div>
    </div>
  )
}

function BenchCell({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border border-line bg-panel px-2 py-2">
      <div className="text-[10px] font-bold tracking-wider text-subtle uppercase">{label}</div>
      <div className="text-sm font-bold text-accent tabular-nums">{value}</div>
      {sub && <div className="text-[10px] text-muted">{sub}</div>}
    </div>
  )
}
