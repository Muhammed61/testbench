import { RotateCcw } from 'lucide-react'
import type { SystemInfo } from '@shared/types'
import { formatBytes, useApi } from '@/lib/api'
import { RESULT_LABELS, useStore, type ResultKey } from '@/lib/store'
import { MODULES, type PageId } from '@/modules'
import { Button, Card, ErrorBox, Loading, PageHeader, Row, STATUS_TEXT, StatusIcon } from '@/components/ui'

export function OverviewPage({ go }: { go: (id: PageId) => void }) {
  const { data: s, error, loading } = useApi<SystemInfo>('system.info')
  const { results, resetResults } = useStore()

  const model = s ? [s.manufacturer, s.modelFriendly && s.modelFriendly !== s.model ? s.modelFriendly : null, s.model].filter(Boolean).join(' · ') : ''

  return (
    <div>
      <PageHeader
        title="Sistem Özeti"
        subtitle="Cihaz bilgileri ve test durumu"
        right={
          <Button
            onClick={() => {
              if (confirm('Tüm test sonuçları ve müşteri bilgileri silinsin mi? (Yeni cihaza geçerken kullanın)')) resetResults()
            }}
          >
            <RotateCcw className="size-4" /> Yeni cihaz
          </Button>
        }
      />

      {error && <ErrorBox error={error} />}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Cihaz" className="xl:col-span-2">
          {loading ? (
            <Loading text="Sistem bilgisi okunuyor…" />
          ) : s ? (
            <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
              <div>
                <Row label="Model" value={model} />
                <Row label="Seri no" value={s.serial} />
                <Row label="Anakart" value={s.board} />
                <Row label="BIOS" value={s.biosVersion} />
                <Row label="İşletim sistemi" value={s.os && `${s.os.replace('Microsoft ', '')} (${s.osBuild})`} />
              </div>
              <div>
                <Row label="İşlemci" value={s.cpu} />
                <Row label="Çekirdek / izlek" value={s.cores && `${s.cores} / ${s.threads}`} />
                <Row label="Bellek (RAM)" value={formatBytes(s.ramTotal)} />
                <Row
                  label="RAM modülleri"
                  value={
                    s.ramModules.length
                      ? s.ramModules.map((m) => `${formatBytes(m.capacity)}${m.speed ? ` ${m.speed} MHz` : ''}`).join(' + ')
                      : '—'
                  }
                />
                <Row label="Ekran kartı" value={s.gpus.map((g) => g.name).filter(Boolean).join(', ')} />
              </div>
            </div>
          ) : null}
        </Card>

        <Card title="Test durumu">
          <div className="space-y-1">
            {MODULES.filter((m) => m.results).flatMap((m) =>
              m.results!.map((k: ResultKey) => (
                <button
                  key={k}
                  onClick={() => go(m.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-panel-2"
                >
                  <StatusIcon status={results[k]?.status} className="size-4" />
                  <span className="flex-1">{RESULT_LABELS[k]}</span>
                  <span className="text-xs text-muted">{results[k] ? STATUS_TEXT[results[k]!.status] : 'Test edilmedi'}</span>
                </button>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
