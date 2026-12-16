import clsx from 'clsx'
import { Download, LoaderCircle, Rocket } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useUpdates } from '@/lib/updates'

/**
 * Ekranın üstündeki güncelleme şeridi (Kafestok'taki gibi).
 * "Sonra" denirse bu sürüm için gizlenir; Ayarlar'dan tekrar güncellenebilir.
 */
export function UpdateBanner() {
  const { state, download } = useUpdates()
  const [dismissed, setDismissed] = useState<string | null>(null)

  if (state.status === 'available' && dismissed !== state.version) {
    return (
      <Strip tone="accent">
        <Rocket className="size-[18px] shrink-0" />
        <span className="flex-1">
          <b>Yeni sürüm {state.version} hazır.</b>{' '}
          {state.portable
            ? 'Taşınabilir sürüm kendini güncelleyemez: yeni exe tarayıcıdan indirilir, eskisinin yerine kullanılır.'
            : 'Güncelleme yaklaşık bir dakika sürer, program kendini kapatıp yeniden açar.'}
        </span>
        <button
          onClick={() => download().catch(() => undefined)}
          className="no-drag rounded-lg bg-white px-3.5 py-1.5 text-[13px] font-semibold text-neutral-900 shadow-sm hover:bg-white/90"
        >
          {state.portable ? 'Yeni sürümü indir' : 'Şimdi güncelle'}
        </button>
        <button
          onClick={() => setDismissed(state.version)}
          className="no-drag rounded-lg px-2.5 py-1.5 text-[13px] text-white/85 hover:bg-white/15"
          title="Sonra hatırlat"
        >
          Sonra
        </button>
      </Strip>
    )
  }

  if (state.status === 'downloading') {
    return (
      <Strip tone="accent">
        <Download className="size-[18px] shrink-0" />
        <span className="flex-1">
          <b>Sürüm {state.version} indiriliyor…</b>
        </span>
        <span className="h-2 w-40 overflow-hidden rounded-full bg-white/25">
          <span className="block h-full rounded-full bg-white transition-all" style={{ width: `${state.percent}%` }} />
        </span>
        <span className="w-10 text-right text-[13px] font-semibold tabular-nums">%{state.percent}</span>
      </Strip>
    )
  }

  if (state.status === 'installing') {
    return (
      <Strip tone="ok">
        <LoaderCircle className="size-[18px] shrink-0 animate-spin" />
        <span className="flex-1">
          <b>Sürüm {state.version} kuruluyor, program birkaç saniye içinde yeniden açılacak…</b>
        </span>
      </Strip>
    )
  }

  return null
}

function Strip({ tone, children }: { tone: 'accent' | 'ok'; children: ReactNode }) {
  return (
    <div
      className={clsx(
        'flex shrink-0 items-center gap-3 px-5 py-2.5 text-[13.5px] text-white shadow-sm',
        tone === 'accent' ? 'bg-[linear-gradient(90deg,var(--accent),color-mix(in_srgb,var(--accent)_70%,#000))]' : 'bg-ok'
      )}
    >
      {children}
    </div>
  )
}
