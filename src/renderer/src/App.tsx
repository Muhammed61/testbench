import clsx from 'clsx'
import { Clock, Cpu, Plug, ShieldCheck, ShieldAlert, BatteryFull } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PowerStatus } from '@shared/types'
import { api } from './lib/api'
import { ACCENTS, RESULT_LABELS, StoreProvider, useStore, worstStatus, type ResultKey } from './lib/store'
import { MODULES, type PageId } from './modules'
import { StatusIcon } from './components/ui'
import { UpdateBanner } from './components/UpdateBanner'

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

function Shell() {
  const [page, setPage] = useState<PageId>('overview')
  const mod = MODULES.find((m) => m.id === page)!
  const Page = mod.page

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <UpdateBanner />
      <div className="flex min-h-0 flex-1">
        <Sidebar page={page} go={setPage} />
        <main className="min-w-0 flex-1 overflow-y-auto px-7 py-6">
          {Page ? <Page key={page} go={setPage} /> : <Upcoming phase={mod.phase ?? 2} label={mod.label} />}
        </main>
      </div>
      <StatusBar />
    </div>
  )
}

// ---------------------------------------------------------------- Üst bar

function TopBar() {
  const { settings, meta } = useStore()
  const [power, setPower] = useState<PowerStatus | null>(null)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let alive = true
    const read = () => api<PowerStatus>('battery.status').then((p) => alive && setPower(p)).catch(() => undefined)
    read()
    const t = setInterval(read, 30000)
    const off = window.bridge.onPower(() => read())
    const c = setInterval(() => setNow(new Date()), 15000)
    return () => {
      alive = false
      clearInterval(t)
      clearInterval(c)
      off()
    }
  }, [])

  return (
    <header className="drag flex h-[52px] shrink-0 items-center gap-4 border-b border-line bg-panel pr-[150px] pl-4">
      <div className="flex items-center gap-3">
        <div className="grid size-8 place-items-center rounded-lg bg-accent text-white">
          <Cpu className="size-[18px]" />
        </div>
        <div className="leading-tight">
          <div className="text-[15px] font-extrabold tracking-wide">TestBench</div>
          <div className="text-[11px] text-muted">{settings.company || 'Bilgisayar donanım test programı'}</div>
        </div>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {meta && (
          <Chip tone={meta.isAdmin ? 'ok' : 'warn'} icon={meta.isAdmin ? ShieldCheck : ShieldAlert}>
            {meta.isAdmin ? 'Yönetici modu' : 'Standart mod'}
          </Chip>
        )}
        {power?.present && (
          <Chip tone={power.onBattery ? 'muted' : 'ok'} icon={power.onBattery ? BatteryFull : Plug}>
            Pil %{power.percent ?? '—'} · {power.onBattery ? 'Pilde' : 'Adaptörde'}
          </Chip>
        )}
        <Chip tone="muted" icon={Clock}>
          {now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
        </Chip>
      </div>
    </header>
  )
}

function Chip({ tone, icon: Icon, children }: { tone: 'ok' | 'warn' | 'muted'; icon: typeof Cpu; children: React.ReactNode }) {
  return (
    <span
      className={clsx(
        'flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold',
        tone === 'ok' && 'border-ok/40 bg-ok/10 text-ok',
        tone === 'warn' && 'border-warn/40 bg-warn/10 text-warn',
        tone === 'muted' && 'border-line-strong bg-panel-2 text-muted'
      )}
    >
      <Icon className="size-3.5" />
      {children}
    </span>
  )
}

// ---------------------------------------------------------------- Sol menü

function Sidebar({ page, go }: { page: PageId; go: (id: PageId) => void }) {
  const { results, settings, updateSettings } = useStore()
  const groups = [...new Set(MODULES.map((m) => m.group))]

  return (
    <aside className="flex w-[236px] shrink-0 flex-col overflow-y-auto border-r border-line bg-panel py-3">
      {groups.map((g) => (
        <div key={g} className="mb-1">
          <div className="flex items-center gap-1.5 px-4 pt-2 pb-1.5 text-[10px] font-bold tracking-[0.14em] text-subtle uppercase">
            <span className="h-2.5 w-0.5 rounded-full bg-accent" />
            {g}
          </div>
          {MODULES.filter((m) => m.group === g).map((m) => {
            const active = m.id === page
            const status = m.results ? worstStatus(m.results.map((k) => results[k])) : null
            const Icon = m.icon
            return (
              <button
                key={m.id}
                onClick={() => go(m.id)}
                className={clsx(
                  'relative flex w-full items-center gap-3 px-4 py-[7px] text-left text-[13.5px] font-medium transition-colors',
                  active ? 'bg-accent/12 text-fg' : m.page ? 'text-muted hover:bg-panel-2 hover:text-fg' : 'text-subtle hover:bg-panel-2'
                )}
              >
                {active && <span className="absolute inset-y-1 left-0 w-[3px] rounded-r bg-accent" />}
                <Icon className={clsx('size-[17px]', active && 'text-accent')} />
                <span className="flex-1 truncate">{m.label}</span>
                {!m.page && <span className="rounded bg-panel-3 px-1.5 py-0.5 text-[9px] font-bold text-subtle uppercase">Yakında</span>}
                {status && <StatusIcon status={status} className="size-4" />}
              </button>
            )
          })}
        </div>
      ))}

      <div className="mt-auto px-4 pt-3">
        <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-subtle uppercase">
          <span className="h-2.5 w-0.5 rounded-full bg-accent" />
          Temalar
        </div>
        <div className="flex flex-wrap gap-2">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              title={a.id}
              onClick={() => updateSettings({ accent: a.color })}
              className={clsx('size-5 rounded-md transition-transform hover:scale-110', settings.accent === a.color && 'ring-2 ring-fg ring-offset-2 ring-offset-panel')}
              style={{ background: a.color }}
            />
          ))}
        </div>
      </div>
    </aside>
  )
}

// ---------------------------------------------------------------- Alt durum çubuğu

function StatusBar() {
  const { results, settings, meta } = useStore()
  const keys = Object.keys(results) as ResultKey[]
  const fails = keys.filter((k) => results[k]?.status === 'fail')
  return (
    <footer className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-panel px-4 text-[11.5px] text-muted">
      <span>Windows</span>
      <span>•</span>
      <span>{meta?.isAdmin ? 'Yönetici modu' : 'Standart mod (bazı bilgiler için yönetici gerekir)'}</span>
      <span>•</span>
      <span>{keys.length} test sonucu</span>
      {fails.length > 0 && (
        <span className="font-semibold text-bad">Arızalı: {fails.map((k) => RESULT_LABELS[k]).join(', ')}</span>
      )}
      <span className="ml-auto flex items-center gap-3">
        {settings.phone && <span className="font-semibold text-fg">{settings.phone}</span>}
        {settings.company && <span className="font-semibold text-fg">{settings.company}</span>}
        <span className="text-muted">TestBench</span>
        {meta && <span className="text-subtle">v{meta.version}</span>}
      </span>
    </footer>
  )
}

function Upcoming({ phase, label }: { phase: number; label: string }) {
  return (
    <div className="grid h-full place-items-center">
      <div className="max-w-md rounded-xl border border-dashed border-line-strong bg-panel p-8 text-center">
        <div className="text-lg font-bold">{label}</div>
        <p className="mt-2 text-sm text-muted">Bu modül {phase}. aşamada eklenecek.</p>
      </div>
    </div>
  )
}
