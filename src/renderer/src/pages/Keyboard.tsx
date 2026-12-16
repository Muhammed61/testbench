import clsx from 'clsx'
import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '@/lib/store'
import { Button, Card, PageHeader, ResultBar, Stat } from '@/components/ui'

interface KeyDef {
  code: string
  label: string
  /** Genişlik (birim) */
  w?: number
  /** Her dizüstünde olmayabilir, tamamlama sayısına katılmaz */
  optional?: boolean
  /** Hiçbir program algılayamaz (Fn) */
  dead?: boolean
}

const k = (code: string, label: string, w = 1, extra: Partial<KeyDef> = {}): KeyDef => ({ code, label, w, ...extra })

// Türkçe Q dizüstü klavye düzeni (KeyboardEvent.code = fiziksel tuş konumu)
const ROWS: KeyDef[][] = [
  [
    k('Escape', 'Esc'),
    ...Array.from({ length: 12 }, (_, i) => k(`F${i + 1}`, `F${i + 1}`)),
    k('PrintScreen', 'PrtSc'),
    k('Insert', 'Ins', 1, { optional: true }),
    k('Delete', 'Del')
  ],
  [
    k('Backquote', '"'),
    k('Digit1', '1'),
    k('Digit2', '2'),
    k('Digit3', '3'),
    k('Digit4', '4'),
    k('Digit5', '5'),
    k('Digit6', '6'),
    k('Digit7', '7'),
    k('Digit8', '8'),
    k('Digit9', '9'),
    k('Digit0', '0'),
    k('Minus', '*'),
    k('Equal', '-'),
    k('Backspace', '⌫ Geri', 2)
  ],
  [
    k('Tab', 'Tab', 1.5),
    ...'QWERTYUIOP'.split('').map((c) => k(`Key${c}`, c)),
    k('BracketLeft', 'Ğ'),
    k('BracketRight', 'Ü'),
    k('Enter', 'Enter', 1.5)
  ],
  [
    k('CapsLock', 'Caps Lock', 1.75),
    ...'ASDFGHJKL'.split('').map((c) => k(`Key${c}`, c)),
    k('Semicolon', 'Ş'),
    k('Quote', 'İ'),
    k('Backslash', ','),
    k('Enter', 'Enter', 1.25)
  ],
  [
    k('ShiftLeft', 'Shift', 1.25),
    k('IntlBackslash', '<'),
    ...'ZXCVBNM'.split('').map((c) => k(`Key${c}`, c)),
    k('Comma', 'Ö'),
    k('Period', 'Ç'),
    k('Slash', '.'),
    k('ShiftRight', 'Shift', 2.75)
  ],
  [
    k('ControlLeft', 'Ctrl', 1.25),
    k('Fn', 'Fn', 1, { dead: true }),
    k('MetaLeft', 'Win'),
    k('AltLeft', 'Alt', 1.25),
    k('Space', 'Boşluk', 5),
    k('AltRight', 'Alt Gr', 1.25),
    k('ContextMenu', 'Menü', 1, { optional: true }),
    k('ControlRight', 'Ctrl', 1, { optional: true })
  ]
]

const ARROWS = ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight']

const ALL_CODES = new Set([...ROWS.flat().map((x) => x.code), ...ARROWS])
const REQUIRED = new Set([...ROWS.flat().filter((x) => !x.optional && !x.dead).map((x) => x.code), ...ARROWS])

interface LogItem {
  id: number
  code: string
  key: string
}

export function KeyboardPage() {
  const { autoResult } = useStore()
  const [pressed, setPressed] = useState<Set<string>>(new Set())
  const [down, setDown] = useState<Set<string>>(new Set())
  const [log, setLog] = useState<LogItem[]>([])
  const seq = useRef(0)

  useEffect(() => {
    // Menüdeki düğme odakta kalırsa Boşluk/Enter onu tıklamasın
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const mark =(code: string, key: string) => {
      const c = code || `Bilinmeyen (${key})`
      setPressed((p) => (p.has(c) ? p : new Set(p).add(c)))
      setLog((l) => [{ id: ++seq.current, code: c, key }, ...l].slice(0, 14))
    }
    // Not alanına yazarken tuşları teste sayma
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    const onDown = (e: KeyboardEvent) => {
      if (typing(e)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat) return
      mark(e.code, e.key)
      setDown((d) => new Set(d).add(e.code))
    }
    const onUp = (e: KeyboardEvent) => {
      if (typing(e)) return
      e.preventDefault()
      // Windows'ta PrtSc sadece bırakılınca olay gönderir
      if (e.code === 'PrintScreen') mark(e.code, e.key)
      setDown((d) => {
        const n = new Set(d)
        n.delete(e.code)
        return n
      })
    }
    // Pencere odağı kaybolursa basılı görünen tuşları temizle
    const onBlur = () => setDown(new Set())
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown, true)
      window.removeEventListener('keyup', onUp, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const doneCount = useMemo(() => [...REQUIRED].filter((c) => pressed.has(c)).length, [pressed])
  const extras = useMemo(() => [...pressed].filter((c) => !ALL_CODES.has(c)), [pressed])
  const missing = useMemo(() => [...REQUIRED].filter((c) => !pressed.has(c)), [pressed])
  const pct = Math.round((doneCount / REQUIRED.size) * 100)

  useEffect(() => {
    if (doneCount === REQUIRED.size) autoResult('keyboard', 'pass', 'Tüm tuşlar çalıştı')
  }, [doneCount, autoResult])

  const reset = () => {
    setPressed(new Set())
    setDown(new Set())
    setLog([])
  }

  const keyEl = (d: KeyDef, i: number) => {
    const isDown = down.has(d.code)
    const ok = pressed.has(d.code)
    return (
      <div
        key={`${d.code}-${i}`}
        style={{ flex: `${d.w ?? 1} 1 0` }}
        className={clsx(
          'flex h-full min-w-0 items-center justify-center rounded-md border text-[13px] font-semibold transition-colors duration-75',
          d.dead
            ? 'border-dashed border-line-strong bg-transparent text-subtle'
            : isDown
              ? 'border-accent bg-accent text-white'
              : ok
                ? 'border-ok/60 bg-ok/25 text-ok'
                : d.optional
                  ? 'border-dashed border-line-strong bg-panel-2 text-muted'
                  : 'border-line-strong bg-panel-3 text-fg'
        )}
        title={d.dead ? 'Fn tuşu donanım içinde çalışır, hiçbir program algılayamaz' : d.code}
      >
        {d.label}
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Klavye Testi"
        subtitle="Tüm tuşlara sırayla basın; çalışan tuşlar yeşile döner"
        right={
          <Button onClick={reset}>
            <RotateCcw className="size-4" /> Sıfırla
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="İlerleme" value={`%${pct}`} tone={pct === 100 ? 'pass' : 'accent'} />
        <Stat label="Çalışan tuş" value={`${doneCount} / ${REQUIRED.size}`} />
        <Stat label="Kalan" value={missing.length} tone={missing.length ? undefined : 'pass'} />
        <Stat label="Ek tuşlar" value={extras.length} sub="Numpad, medya, Home/End…" />
      </div>

      <Card>
        <div className="mx-auto max-w-[1100px] space-y-1.5">
          {ROWS.map((row, ri) => (
            <div key={ri} className={clsx('flex gap-1.5', ri === 0 ? 'h-9' : 'h-[52px]')}>
              {row.map(keyEl)}
              {ri === 5 && (
                <div className="flex gap-1.5" style={{ flex: '3 1 0' }}>
                  {keyEl({ code: 'ArrowLeft', label: '←' }, 0)}
                  <div className="flex min-w-0 flex-col gap-1" style={{ flex: '1 1 0' }}>
                    <div className="min-h-0 flex-1">{keyEl({ code: 'ArrowUp', label: '↑' }, 0)}</div>
                    <div className="min-h-0 flex-1">{keyEl({ code: 'ArrowDown', label: '↓' }, 0)}</div>
                  </div>
                  {keyEl({ code: 'ArrowRight', label: '→' }, 0)}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted">
          <Legend cls="border-line-strong bg-panel-3" text="Test edilmedi" />
          <Legend cls="border-ok/60 bg-ok/25" text="Çalışıyor" />
          <Legend cls="border-accent bg-accent" text="Şu an basılı" />
          <Legend cls="border-dashed border-line-strong bg-panel-2" text="Her cihazda olmayabilir" />
          <span>
            <b>Fn</b> tuşu yazılımla algılanamaz; Fn+F tuşlarını (ses, parlaklık) ekranda gözlemleyin.
          </span>
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Son basılan tuşlar">
          {log.length === 0 ? (
            <p className="text-sm text-muted">Henüz tuşa basılmadı.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {log.map((l) => (
                <span key={l.id} className="rounded-md border border-line-strong bg-panel-2 px-2 py-1 font-mono text-xs">
                  {l.code} <span className="text-subtle">{l.key === ' ' ? '␣' : l.key}</span>
                </span>
              ))}
            </div>
          )}
        </Card>
        <Card title="Ek tuşlar / henüz basılmayanlar">
          {extras.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {extras.map((c) => (
                <span key={c} className="rounded-md border border-ok/50 bg-ok/15 px-2 py-1 font-mono text-xs text-ok">
                  {c}
                </span>
              ))}
            </div>
          )}
          {missing.length === 0 ? (
            <p className="text-sm text-ok">Bütün tuşlar test edildi.</p>
          ) : (
            <p className="text-xs leading-relaxed text-muted">
              Basılmayan: <span className="font-mono">{missing.join(', ')}</span>
            </p>
          )}
        </Card>
      </div>

      <div className="mt-4">
        <ResultBar id="keyboard" hint="Tüm tuşlar basılınca otomatik 'Sorunsuz' işaretlenir. Takılan / çift basan tuş varsa not düşün." />
      </div>
    </div>
  )
}

function Legend({ cls, text }: { cls: string; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={clsx('size-3.5 rounded border', cls)} />
      {text}
    </span>
  )
}
