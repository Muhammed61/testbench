import { useCallback, useEffect, useRef, useState } from 'react'

/** Ana süreçteki bir işlemi çağırır; hata olursa Error fırlatır */
export async function api<T>(path: string, ...args: unknown[]): Promise<T> {
  const res = await window.bridge.invoke(path, args)
  if (!res.ok) throw new Error(res.error)
  return res.data as T
}

/** Sayfa açılınca veriyi yükleyen basit kanca */
export function useApi<T>(path: string, ...args: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const argsRef = useRef(args)
  argsRef.current = args

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await api<T>(path, ...argsRef.current))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [path])

  useEffect(() => {
    reload()
  }, [reload])

  return { data, error, loading, reload, setData }
}

export function formatBytes(n: number | null | undefined): string {
  if (!n || n <= 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}
