import { contextBridge, ipcRenderer } from 'electron'

/** Ana süreçten gelen bir olaya abone olur, aboneliği bırakan fonksiyon döner */
function on<T extends unknown[]>(channel: string, cb: (...args: T) => void) {
  const listener = (_e: unknown, ...args: unknown[]) => cb(...(args as T))
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

contextBridge.exposeInMainWorld('bridge', {
  invoke: (path: string, args: unknown[]) => ipcRenderer.invoke('api', path, args),
  onPower: (cb: (onBattery: boolean) => void) => on('power', cb),
  onDisplaysChanged: (cb: (kind: string) => void) => on('displays-changed', cb),
  onUsbDevices: (cb: (list: unknown[]) => void) => on('usb-devices', cb),
  onBtDevices: (cb: (list: unknown[]) => void) => on('bt-devices', cb),
  onSensors: (cb: (sample: unknown) => void) => on('sensors', cb),
  onUpdateState: (cb: (state: unknown) => void) => on('update-state', cb)
})
