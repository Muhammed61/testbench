import clsx from 'clsx'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { BatteryInfo } from '@shared/types'
import { api, useApi } from '@/lib/api'
import { useStore, type TestStatus } from '@/lib/store'
import { Button, Card, ErrorBox, Loading, PageHeader, ResultBar, Row, Stat } from '@/components/ui'

const wh = (mwh: number | null | undefined) => (mwh ? `${(mwh / 1000).toFixed(1)} Wh` : '—')
const watt = (mw: number | null | undefined) => (mw ? `${(mw / 1000).toFixed(1)} W` : '—')

export function healthOf(b: BatteryInfo): number | null {
  if (!b.design || !b.full) return null
  return Math.min(100, Math.round((b.full / b.design) * 1000) / 10)
}

function statusOfHealth(h: number): TestStatus {
  return h >= 80 ? 'pass' : h >= 60 ? 'warn' : 'fail'
}

export function BatteryPage() {
  const { data: b, error, loading, reload } = useApi<BatteryInfo>('battery.info')
  const { autoResult } = useStore()
  const [reportErr, setReportErr] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)

  const health = b ? healthOf(b) : null

  useEffect(() => {
    if (health != null) autoResult('battery', statusOfHealth(health), `Pil sağlığı %${health}`)
  }, [health, autoResult])

  const openReport = async () => {
    setOpening(true)
    setReportErr(null)
    try {
      await api('battery.openReport')
    } catch (e) {
      setReportErr(e instanceof Error ? e.message : String(e))
    } finally {
      setOpening(false)
    }
  }

  const tone = health == null ? undefined : statusOfHealth(health)
  const st = b?.status

  return (
    <div>
      <PageHeader
        title="Batarya Testi"
        subtitle="Pil sağlığı, kapasite ve döngü sayısı"
        right={
          <>
            <Button onClick={openReport} disabled={opening || !b?.present}>
              <ExternalLink className="size-4" /> {opening ? 'Hazırlanıyor…' : 'Windows pil raporu'}
            </Button>
            <Button onClick={reload} disabled={loading}>
              <RefreshCw className={clsx('size-4', loading && 'animate-spin')} /> Yenile
            </Button>
          </>
        }
      />

      {loading && !b && <Loading text="Pil bilgisi okunuyor (birkaç saniye sürebilir)…" />}
      {error && <ErrorBox error={error} />}
      {reportErr && <ErrorBox error={reportErr} />}

      {b && !b.present && (
        <Card>
          <p className="text-sm text-muted">Bu cihazda pil bulunamadı (masaüstü bilgisayar olabilir veya pil hiç algılanmıyor).</p>
        </Card>
      )}

      {b?.present && (
        <>
          <Card className="mb-4">
            <div className="flex flex-wrap items-center gap-6">
              <div className="min-w-[220px]">
                <div className="text-xs font-bold tracking-wider text-subtle uppercase">Pil sağlığı</div>
                <div
                  className={clsx(
                    'text-5xl font-extrabold tabular-nums',
                    tone === 'pass' && 'text-ok',
                    tone === 'warn' && 'text-warn',
                    tone === 'fail' && 'text-bad'
                  )}
                >
                  {health == null ? '—' : `%${health}`}
                </div>
                <div className="mt-1 text-xs text-muted">Tam şarj kapasitesi ÷ tasarım kapasitesi</div>
              </div>
              <div className="min-w-[260px] flex-1">
                <div className="h-5 overflow-hidden rounded-full bg-panel-3">
                  <div
                    className={clsx('h-full rounded-full', tone === 'pass' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : 'bg-bad')}
                    style={{ width: `${health ?? 0}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] text-subtle">
                  <span>0</span>
                  <span className="text-bad">60 · zayıf</span>
                  <span className="text-warn">80 · iyi</span>
                  <span>100</span>
                </div>
              </div>
            </div>
          </Card>

          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Tasarım kapasitesi" value={wh(b.design)} />
            <Stat label="Tam şarj kapasitesi" value={wh(b.full)} />
            <Stat label="Döngü sayısı" value={b.cycle ?? '—'} sub={!b.cycle ? 'Üretici bildirmiyor olabilir' : undefined} />
            <Stat label="Şarj seviyesi" value={st?.percent != null ? `%${st.percent}` : '—'} sub={wh(st?.remaining)} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="Pil kimliği">
              <Row label="Üretici" value={b.maker} />
              <Row label="Model" value={b.name} />
              <Row label="Seri no" value={b.serial} />
              <Row label="Kimya" value={b.chemistry} />
            </Card>
            <Card title="Anlık durum">
              <Row label="Güç kaynağı" value={st?.onBattery ? 'Pil' : 'Adaptör'} />
              <Row label="Durum" value={st?.charging ? 'Şarj oluyor' : st?.discharging ? 'Deşarj oluyor' : 'Beklemede / dolu'} />
              <Row label="Şarj hızı" value={watt(st?.chargeRate)} />
              <Row label="Tüketim" value={watt(st?.dischargeRate)} />
              <Row label="Voltaj" value={st?.voltage ? `${(st.voltage / 1000).toFixed(2)} V` : '—'} />
            </Card>
          </div>
        </>
      )}

      <div className="mt-4">
        <ResultBar id="battery" hint="Sağlık %80 ve üzeri: sorunsuz · %60–80: uyarı · %60 altı: arızalı (otomatik önerilir)." />
      </div>
    </div>
  )
}
