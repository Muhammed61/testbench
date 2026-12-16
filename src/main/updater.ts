import { app, BrowserWindow, net, shell } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '@shared/types'

const { autoUpdater } = electronUpdater

// Sürümler bu reponun Releases bölümüne yüklenir (GitHub Actions: .github/workflows/release.yml)
const REPO = 'Muhammed61/testbench'

/** electron-builder'ın portable başlatıcısı bu değişkeni koyar */
const isPortable = () => !!process.env.PORTABLE_EXECUTABLE_FILE

let state: UpdateState = { status: app.isPackaged ? 'idle' : 'dev' }
let available = ''
let checking = false
let lastCheck = 0
const busy = () => checking || state.status === 'downloading' || state.status === 'installing'

function set(next: UpdateState): void {
  state = next
  for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send('update-state', state)
}

/** electron-updater'ın uzun İngilizce hata metnini kısa bir açıklamaya çevirir */
function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '')
  if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ECONNRESET|EAI_AGAIN|net::ERR_/i.test(msg)) return 'İnternet bağlantısı yok; güncellemeler denetlenemedi.'
  if (/latest\.yml|404/i.test(msg)) return 'GitHub’da güncelleme bilgisi bulunamadı. Yeni sürüm yayınlandığında tekrar deneyin.'
  if (/sha512|checksum/i.test(msg)) return 'İndirilen dosya doğrulanamadı. Lütfen tekrar deneyin.'
  return `Güncelleme sırasında bir sorun oluştu: ${msg.split('\n')[0].slice(0, 140)}`
}

/** "1.0.10" > "1.0.9" */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

/** Portable sürüm: en son sürümün latest.yml dosyasından sürüm numarasını okur */
async function checkPortable(): Promise<boolean> {
  const res = await net.fetch(`https://github.com/${REPO}/releases/latest/download/latest.yml`, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error(`latest.yml ${res.status}`)
  const v = (await res.text()).match(/^version:\s*['"]?([\d.]+)/m)?.[1]
  if (!v) throw new Error('latest.yml okunamadı')
  if (compareVersions(v, app.getVersion()) > 0) {
    available = v
    set({ status: 'available', version: v, portable: true })
    return true
  }
  set({ status: 'none' })
  return false
}

async function runCheck(): Promise<boolean> {
  if (!app.isPackaged || busy()) return false
  checking = true
  lastCheck = Date.now()
  try {
    if (isPortable()) return await checkPortable()
    const r = await autoUpdater.checkForUpdates()
    return !!r?.isUpdateAvailable
  } finally {
    checking = false
  }
}

export function initUpdater(): void {
  if (!app.isPackaged) return
  if (!isPortable()) {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.on('checking-for-update', () => {
      if (state.status !== 'available') set({ status: 'checking' })
    })
    autoUpdater.on('update-not-available', () => set({ status: 'none' }))
    autoUpdater.on('update-available', (info) => {
      available = info.version
      if (state.status !== 'downloading' && state.status !== 'installing') set({ status: 'available', version: info.version, portable: false })
    })
    autoUpdater.on('download-progress', (p) => set({ status: 'downloading', version: available, percent: Math.round(p.percent) }))
    autoUpdater.on('update-downloaded', (info) => {
      set({ status: 'installing', version: info.version })
      // Sessiz kurulum, ardından program yeniden açılır
      setTimeout(() => autoUpdater.quitAndInstall(true, true), 1500)
    })
    autoUpdater.on('error', (e) => {
      // İndirme yarıda kalırsa tekrar denenebilsin
      if (available && state.status === 'downloading') set({ status: 'available', version: available, portable: false })
      else set({ status: 'error', message: friendlyError(e) })
    })
  }

  const quiet = () => {
    runCheck().catch((e) => {
      // Açılışta internet yoksa şerit gösterme, sadece Ayarlar'da görünsün
      if (state.status !== 'available') set({ status: 'error', message: friendlyError(e) })
    })
  }
  setTimeout(quiet, 5000)
  setInterval(quiet, 30 * 60 * 1000)
  app.on('browser-window-focus', () => Date.now() - lastCheck > 5 * 60 * 1000 && quiet())
}

export const updates = {
  info() {
    return { version: app.getVersion(), portable: isPortable(), state }
  },

  async check(): Promise<string> {
    if (!app.isPackaged) return 'Geliştirme modunda güncelleme denetlenmez.'
    if (busy()) return ''
    try {
      const found = await runCheck()
      return found ? '' : `Program güncel (sürüm ${app.getVersion()}).`
    } catch (e) {
      const message = friendlyError(e)
      set({ status: 'error', message })
      throw new Error(message)
    }
  },

  /** Kurulu sürüm: indirip kurar. Portable: yeni exe'yi tarayıcıda indirir. */
  async download(): Promise<boolean> {
    if (state.status !== 'available') return false
    if (state.portable) {
      await shell.openExternal(`https://github.com/${REPO}/releases/download/v${state.version}/TestBench-Portable-${state.version}.exe`)
      return true
    }
    set({ status: 'downloading', version: available, percent: 0 })
    autoUpdater.downloadUpdate().catch(() => undefined)
    return true
  },

  openReleases(): Promise<void> {
    return shell.openExternal(`https://github.com/${REPO}/releases`)
  }
}
