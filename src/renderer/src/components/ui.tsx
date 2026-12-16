import clsx from 'clsx'
import { CircleCheck, CircleX, TriangleExclamationPoint, LoaderCircle } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { RESULT_LABELS, useStore, type ResultKey, type TestStatus } from '@/lib/store'

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="h-8 w-1.5 rounded-full bg-accent" />
        <div>
          <h1 className="text-[22px] leading-tight font-extrabold tracking-wide uppercase">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="flex items-center gap-2">{right}</div>}
    </div>
  )
}

export function Card({ title, right, className, children }: { title?: ReactNode; right?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={clsx('rounded-xl border border-line bg-panel', className)}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="flex items-center gap-2 text-[13px] font-bold tracking-wider text-fg uppercase">
            <span className="h-3.5 w-1 rounded-full bg-accent" />
            {title}
          </h2>
          {right}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: TestStatus | 'accent' }) {
  return (
    <div className="rounded-lg border border-line bg-panel-2 px-4 py-3">
      <div className="text-[11px] font-semibold tracking-wider text-subtle uppercase">{label}</div>
      <div
        className={clsx(
          'mt-1 text-xl font-bold tabular-nums',
          tone === 'pass' && 'text-ok',
          tone === 'warn' && 'text-warn',
          tone === 'fail' && 'text-bad',
          tone === 'accent' && 'text-accent'
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  )
}

export function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/70 py-2 text-sm last:border-0">
      <span className="shrink-0 text-muted">{label}</span>
      <span className="text-right font-medium break-all">{value ?? '—'}</span>
    </div>
  )
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'outline'; size?: 'sm' | 'md' }

export function Button({ variant = 'outline', size = 'md', className, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      className={clsx(
        'no-drag inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm',
        variant === 'primary' && 'bg-accent text-white hover:brightness-110',
        variant === 'outline' && 'border border-line-strong bg-panel-2 text-fg hover:bg-panel-3',
        variant === 'ghost' && 'text-muted hover:bg-panel-2 hover:text-fg',
        className
      )}
    />
  )
}

export function Loading({ text = 'Okunuyor…' }: { text?: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-muted">
      <LoaderCircle className="size-4 animate-spin" /> {text}
    </div>
  )
}

export function ErrorBox({ error }: { error: string }) {
  return <div className="rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</div>
}

export function StatusIcon({ status, className }: { status: TestStatus | null | undefined; className?: string }) {
  if (status === 'pass') return <CircleCheck className={clsx('text-ok', className)} />
  if (status === 'warn') return <TriangleExclamationPoint className={clsx('text-warn', className)} />
  if (status === 'fail') return <CircleX className={clsx('text-bad', className)} />
  return <span className={clsx('inline-block rounded-full border-2 border-line-strong', className)} />
}

export const STATUS_TEXT: Record<TestStatus, string> = { pass: 'Sorunsuz', warn: 'Kısmen / uyarı', fail: 'Arızalı' }
const SHORT_TEXT: Record<TestStatus, string> = { pass: 'Sorunsuz', warn: 'Kısmen', fail: 'Arızalı' }

/** Her testin altındaki sonuç çubuğu: teknisyen sonucu buradan işaretler */
export function ResultBar({ id, hint, compact }: { id: ResultKey; hint?: ReactNode; compact?: boolean }) {
  const { results, setResult } = useStore()
  const r = results[id]
  const opts: { s: TestStatus; cls: string }[] = [
    { s: 'pass', cls: 'border-ok bg-ok/15 text-ok' },
    { s: 'warn', cls: 'border-warn bg-warn/15 text-warn' },
    { s: 'fail', cls: 'border-bad bg-bad/15 text-bad' }
  ]
  return (
    <div className={clsx('rounded-xl border border-line bg-panel-2', compact ? 'p-3' : 'p-4')}>
      <div className={clsx(compact ? 'grid grid-cols-3 gap-2' : 'flex flex-wrap items-center gap-3')}>
        <div className={clsx('min-w-0', compact ? 'col-span-3' : 'mr-auto')}>
          <div className="text-xs font-bold tracking-wider text-subtle uppercase">Sonuç · {RESULT_LABELS[id]}</div>
          {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
          {r?.auto && <div className="mt-0.5 text-xs text-accent">Otomatik işaretlendi, değiştirebilirsiniz.</div>}
        </div>
        {opts.map((o) => (
          <button
            key={o.s}
            onClick={() => setResult(id, r?.status === o.s ? null : o.s)}
            className={clsx(
              'flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-semibold whitespace-nowrap transition-colors',
              compact && 'px-1.5 text-[13px]',
              r?.status === o.s ? o.cls : 'border-line-strong text-muted hover:bg-panel-3 hover:text-fg'
            )}
          >
            <StatusIcon status={o.s} className="size-4 shrink-0" />
            {compact ? SHORT_TEXT[o.s] : STATUS_TEXT[o.s]}
          </button>
        ))}
      </div>
      {!compact && (
        <input
          value={r?.note ?? ''}
          onChange={(e) => r && setResult(id, r.status, { note: e.target.value, auto: r.auto })}
          disabled={!r}
          placeholder={r ? 'Not (ör. sol alt köşede 2 ölü piksel)' : 'Not yazmak için önce bir sonuç seçin'}
          className="mt-3 h-9 w-full rounded-lg border border-line bg-panel px-3 text-sm outline-none placeholder:text-subtle focus:border-accent disabled:opacity-50"
        />
      )}
    </div>
  )
}

export function Check({ done, label, sub, onClick }: { done: boolean; label: string; sub?: string; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
        done ? 'border-ok/40 bg-ok/10' : 'border-line bg-panel-2',
        onClick ? 'hover:border-line-strong' : 'cursor-default'
      )}
    >
      {done ? <CircleCheck className="size-5 shrink-0 text-ok" /> : <span className="size-5 shrink-0 rounded-full border-2 border-line-strong" />}
      <span className="min-w-0">
        <span className={clsx('block text-sm font-semibold', done ? 'text-fg' : 'text-muted')}>{label}</span>
        {sub && <span className="block text-xs text-subtle">{sub}</span>}
      </span>
    </button>
  )
}
