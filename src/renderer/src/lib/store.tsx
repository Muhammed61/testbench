import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppMeta } from '@shared/types'
import { api } from './api'

// ---------------------------------------------------------------- Test sonuçları

export type TestStatus = 'pass' | 'warn' | 'fail'

export interface TestResult {
  status: TestStatus
  note: string
  at: number
  /** Otomatik mi işaretlendi (teknisyen değiştirebilir) */
  auto?: boolean
}

export type ResultKey =
  | 'disk'
  | 'screen'
  | 'brightness'
  | 'hdmi'
  | 'hdmiAudio'
  | 'keyboard'
  | 'touchpad'
  | 'speaker'
  | 'mic'
  | 'camera'
  | 'battery'
  | 'adapter'
  | 'wifi'
  | 'bluetooth'
  | 'ethernet'
  | 'usb'
  | 'typec'

export const RESULT_LABELS: Record<ResultKey, string> = {
  disk: 'Disk / SSD',
  screen: 'Ekran paneli',
  brightness: 'Parlaklık kontrolü',
  keyboard: 'Klavye',
  touchpad: 'Touchpad',
  speaker: 'Hoparlör',
  mic: 'Mikrofon',
  camera: 'Kamera',
  battery: 'Batarya',
  adapter: 'Adaptör / şarj',
  hdmi: 'HDMI görüntü',
  hdmiAudio: 'HDMI ses',
  wifi: 'Wi-Fi',
  bluetooth: 'Bluetooth',
  ethernet: 'Ethernet (LAN)',
  usb: 'USB portları',
  typec: 'Type-C'
}

// ---------------------------------------------------------------- Ayarlar

export const ACCENTS = [
  { id: 'red', color: '#e5484d' },
  { id: 'orange', color: '#f76b15' },
  { id: 'amber', color: '#f5a524' },
  { id: 'green', color: '#30a46c' },
  { id: 'cyan', color: '#0ea5e9' },
  { id: 'violet', color: '#8b5cf6' },
  { id: 'pink', color: '#e93d82' }
] as const

export interface Settings {
  accent: string
  company: string
  phone: string
  technician: string
}

const DEFAULT_SETTINGS: Settings = { accent: ACCENTS[0].color, company: '', phone: '', technician: '' }

// ---------------------------------------------------------------- Bağlam

interface Store {
  results: Partial<Record<ResultKey, TestResult>>
  setResult: (key: ResultKey, status: TestStatus | null, opts?: { note?: string; auto?: boolean }) => void
  /** Sadece daha önce elle işaretlenmemişse otomatik sonuç yazar */
  autoResult: (key: ResultKey, status: TestStatus, note?: string) => void
  resetResults: () => void
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  meta: AppMeta | null
}

const Ctx = createContext<Store | null>(null)

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [results, setResults] = useState<Store['results']>(() => load('pctest.results', {}))
  const [settings, setSettings] = useState<Settings>(() => load('pctest.settings', DEFAULT_SETTINGS))
  const [meta, setMeta] = useState<AppMeta | null>(null)

  useEffect(() => {
    localStorage.setItem('pctest.results', JSON.stringify(results))
  }, [results])

  useEffect(() => {
    localStorage.setItem('pctest.settings', JSON.stringify(settings))
    document.documentElement.style.setProperty('--accent', settings.accent)
  }, [settings])

  useEffect(() => {
    api<AppMeta>('app.meta').then(setMeta).catch(() => undefined)
  }, [])

  const setResult = useCallback<Store['setResult']>((key, status, opts) => {
    setResults((prev) => {
      const next = { ...prev }
      if (status === null) delete next[key]
      else next[key] = { status, note: opts?.note ?? prev[key]?.note ?? '', at: Date.now(), auto: opts?.auto }
      return next
    })
  }, [])

  const autoResult = useCallback<Store['autoResult']>((key, status, note) => {
    setResults((prev) => {
      const cur = prev[key]
      if (cur && !cur.auto) return prev
      if (cur && cur.status === status) return prev
      return { ...prev, [key]: { status, note: note ?? cur?.note ?? '', at: Date.now(), auto: true } }
    })
  }, [])

  const resetResults = useCallback(() => setResults({}), [])
  const updateSettings = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), [])

  const value = useMemo(
    () => ({ results, setResult, autoResult, resetResults, settings, updateSettings, meta }),
    [results, setResult, autoResult, resetResults, settings, updateSettings, meta]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider eksik')
  return s
}

/** Birden çok sonucun en kötüsü (modül durum noktası için) */
export function worstStatus(list: (TestResult | undefined)[]): TestStatus | null {
  const set = list.filter(Boolean).map((r) => r!.status)
  if (set.includes('fail')) return 'fail'
  if (set.includes('warn')) return 'warn'
  if (set.includes('pass')) return 'pass'
  return null
}
