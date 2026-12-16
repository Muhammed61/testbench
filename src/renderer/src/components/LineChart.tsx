export interface Series {
  label: string
  color: string
  values: (number | null)[]
  unit?: string
}

/** Basit canlı çizgi grafik (son N ölçüm) */
export function LineChart({ series, min, max, height = 130, unit = '' }: { series: Series[]; min?: number; max?: number; height?: number; unit?: string }) {
  const W = 600
  const H = height
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null))
  let lo = min ?? (all.length ? Math.min(...all) : 0)
  let hi = max ?? (all.length ? Math.max(...all) : 1)
  if (min == null) lo = Math.floor(lo - (hi - lo) * 0.15 - 1)
  if (max == null) hi = Math.ceil(hi + (hi - lo) * 0.15 + 1)
  if (hi <= lo) hi = lo + 1
  const n = Math.max(2, ...series.map((s) => s.values.length))
  const x = (i: number) => (i / (n - 1)) * W
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H

  const path = (vals: (number | null)[]) => {
    let d = ''
    let pen = false
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false
        return
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    })
    return d
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {series.map((s) => {
          const last = [...s.values].reverse().find((v) => v != null)
          return (
            <span key={s.label} className="flex items-center gap-1.5 text-muted">
              <span className="h-2 w-3 rounded-sm" style={{ background: s.color }} />
              {s.label}
              <b className="text-fg tabular-nums">{last != null ? `${Math.round(last)}${s.unit ?? unit}` : '—'}</b>
            </span>
          )
        })}
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full rounded-md bg-panel-2" style={{ height: H }}>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {series.map((s) => (
            <path key={s.label} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          ))}
        </svg>
        <span className="absolute top-1 left-2 text-[10px] text-subtle tabular-nums">
          {Math.round(hi)}
          {unit}
        </span>
        <span className="absolute bottom-1 left-2 text-[10px] text-subtle tabular-nums">
          {Math.round(lo)}
          {unit}
        </span>
      </div>
    </div>
  )
}
