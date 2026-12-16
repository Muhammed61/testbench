import { app, BrowserWindow, ipcMain, Menu, powerMonitor, screen, shell, type WebContents } from 'electron'
import { join } from 'node:path'
import type { ApiResult } from '@shared/types'
import {
  getBatteryInfo,
  getDisplayReport,
  getPowerStatus,
  getSystemInfo,
  isAdmin,
  openBatteryReport,
  setBrightness
} from './hardware'
import { benchDisk, getDiskReport } from './storage'
import { checkInternet, getNetworkReport, speedTest } from './network'
import { getUsbControllers, stopUsbWatch, unwatchUsb, watchUsb } from './usb'
import { openReport, printReport, saveReportPdf, showReportInFolder } from './report'
import { stopSensors, unwatchSensors, watchSensors } from './sensors'
import { detectFaces, getHelloStatus, stopFaceDetector, verifyHello } from './face'
import { getWifiReport, getWifiSignal, openRouterPage, pingHost } from './wifi'
import { initUpdater, updates } from './updater'

process.removeAllListeners('warning')

// Taşınabilir kullanım / test için ayar klasörü değiştirilebilir
if (process.env.PCTEST_DATA_DIR) app.setPath('userData', process.env.PCTEST_DATA_DIR)

interface Ctx {
  wc: WebContents
}

/** Bağlam gerektirmeyen işlemler için kısayol */
const plain =
  <A extends unknown[]>(fn: (...a: A) => unknown) =>
  (_ctx: Ctx, ...a: A) =>
    fn(...a)

// Bluetooth taraması bitince Electron'a verilecek geri çağrı (pencere başına)
const btCallbacks = new Map<number, (id: string) => void>()

// Arayüzün çağırabileceği işlemler (Kafestok'taki api yapısı gibi)
const routes: Record<string, (ctx: Ctx, ...args: never[]) => unknown> = {
  'app.meta': plain(async () => ({ isAdmin: await isAdmin(), version: app.getVersion(), isDev: !app.isPackaged })),
  'system.info': plain(getSystemInfo),
  'battery.info': plain(getBatteryInfo),
  'battery.status': plain(getPowerStatus),
  'battery.openReport': plain(openBatteryReport),
  'display.info': plain(getDisplayReport),
  'display.setBrightness': plain(setBrightness),
  'display.openPattern': plain((id: number) => openPatternWindow(Number(id))),
  'disk.info': plain(getDiskReport),
  'disk.bench': plain(benchDisk),
  'network.info': plain(getNetworkReport),
  'network.internet': plain(checkInternet),
  'network.speed': plain(speedTest),
  'bt.stopScan': ({ wc }: Ctx) => {
    btCallbacks.get(wc.id)?.('')
    btCallbacks.delete(wc.id)
    return true
  },
  'usb.watch': ({ wc }: Ctx) => watchUsb(wc),
  'usb.unwatch': ({ wc }: Ctx) => unwatchUsb(wc),
  'usb.controllers': plain(getUsbControllers),
  'report.savePdf': ({ wc }: Ctx, name: string) => saveReportPdf(wc, name),
  'report.print': ({ wc }: Ctx) => printReport(wc),
  'report.open': plain(openReport),
  'report.showInFolder': plain(showReportInFolder),
  'sensors.watch': ({ wc }: Ctx) => watchSensors(wc),
  'sensors.unwatch': ({ wc }: Ctx) => unwatchSensors(wc),
  'face.detect': plain(detectFaces),
  'face.stop': plain(stopFaceDetector),
  'hello.status': plain(getHelloStatus),
  'hello.verify': plain(verifyHello),
  'hello.openSettings': plain(() => shell.openExternal('ms-settings:signinoptions')),
  'wifi.report': plain(getWifiReport),
  'wifi.signal': plain(getWifiSignal),
  'wifi.ping': plain(pingHost),
  'wifi.openRouter': plain(openRouterPage),
  'update.info': plain(updates.info),
  'update.check': plain(updates.check),
  'update.download': plain(updates.download),
  'update.openReleases': plain(updates.openReleases),
  'wifi.openSettings': plain((page: string) =>
    shell.openExternal(page === 'location' ? 'ms-settings:privacy-location' : 'ms-settings:network-wifi')
  )
}

ipcMain.handle('api', async (event, path: string, args: unknown[]): Promise<ApiResult> => {
  const fn = routes[String(path)]
  if (!fn) return { ok: false, error: `Bilinmeyen işlem: ${path}` }
  try {
    const data = await (fn as (ctx: Ctx, ...a: unknown[]) => unknown)({ wc: event.sender }, ...(Array.isArray(args) ? args : []))
    return { ok: true, data: data ?? null }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
})

function loadRenderer(win: BrowserWindow, hash = ''): void {
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (hash ? `#${hash}` : ''))
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
  }
}

const webPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  sandbox: true,
  contextIsolation: true
}

/** HDMI / harici ekran testi: seçilen ekranda tam ekran test desenleri açar */
function openPatternWindow(displayId: number): boolean {
  const d = screen.getAllDisplays().find((x) => x.id === displayId)
  if (!d) throw new Error('Ekran bulunamadı (bağlantı kesilmiş olabilir)')
  const win = new BrowserWindow({
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    frame: false,
    show: false,
    backgroundColor: '#000000',
    webPreferences
  })
  win.once('ready-to-show', () => {
    win.setFullScreen(true)
    win.show()
    win.focus()
  })
  loadRenderer(win, 'pattern')
  return true
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    title: 'TestBench',
    backgroundColor: '#0b0c10',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#9aa1ad', height: 52 },
    webPreferences
  })

  win.once('ready-to-show', () => {
    win.maximize()
    win.show()
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  const wc = win.webContents
  const send = (channel: string, ...args: unknown[]): void => {
    if (!wc.isDestroyed()) wc.send(channel, ...args)
  }

  // Adaptör takılıp çıkarılınca arayüze anında haber ver
  const onAc = (): void => send('power', false)
  const onBat = (): void => send('power', true)
  powerMonitor.on('on-ac', onAc)
  powerMonitor.on('on-battery', onBat)

  // HDMI / harici ekran takılıp çıkarılınca
  const onAdded = (): void => send('displays-changed', 'added')
  const onRemoved = (): void => send('displays-changed', 'removed')
  const onMetrics = (): void => send('displays-changed', 'changed')
  screen.on('display-added', onAdded)
  screen.on('display-removed', onRemoved)
  screen.on('display-metrics-changed', onMetrics)

  // Web Bluetooth taraması: Electron cihaz seçme penceresi göstermez, listeyi arayüze iletiriz
  wc.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault()
    btCallbacks.set(wc.id, callback)
    send(
      'bt-devices',
      devices.map((d) => ({ deviceId: d.deviceId, deviceName: d.deviceName }))
    )
  })

  win.on('closed', () => {
    powerMonitor.off('on-ac', onAc)
    powerMonitor.off('on-battery', onBat)
    screen.off('display-added', onAdded)
    screen.off('display-removed', onRemoved)
    screen.off('display-metrics-changed', onMetrics)
    btCallbacks.delete(wc.id)
    // Ana pencere kapanınca test desen pencereleri de kapansın
    for (const w of BrowserWindow.getAllWindows()) if (w !== win) w.close()
  })

  loadRenderer(win)
}

const single = app.requestSingleInstanceLock()
if (!single) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.testbench.desktop')
    // Menü yok: klavye testinde Alt / F10 / Ctrl+R gibi kısayollar araya girmesin
    Menu.setApplicationMenu(null)
    createWindow()
    initUpdater()
  })

  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    stopUsbWatch()
    stopSensors()
    stopFaceDetector()
  })
}
