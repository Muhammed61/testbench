import { useEffect, useState } from 'react'
import type { UpdateState } from '@shared/types'
import { api } from './api'

/** Program sürümü ve güncelleme durumu (ana süreçten canlı gelir) */
export function useUpdates() {
  const [version, setVersion] = useState('')
  const [portable, setPortable] = useState(false)
  const [state, setState] = useState<UpdateState>({ status: 'idle' })

  useEffect(() => {
    api<{ version: string; portable: boolean; state: UpdateState }>('update.info')
      .then((i) => {
        setVersion(i.version)
        setPortable(i.portable)
        setState(i.state)
      })
      .catch(() => undefined)
    return window.bridge.onUpdateState(setState)
  }, [])

  return {
    version,
    portable,
    state,
    download: () => api<boolean>('update.download'),
    check: () => api<string>('update.check'),
    openReleases: () => api('update.openReleases')
  }
}
