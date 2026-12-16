export {}


declare global {
  interface Window {
    bridge: {
      invoke: (path: string, args: unknown[]) => Promise<import('../shared/types').ApiResult>
      /** Adaptör takıldı/çıkarıldı olayı: onBattery=true ise pilden çalışıyor */
      onPower: (cb: (onBattery: boolean) => void) => () => void
      /** Harici ekran takıldı / çıkarıldı / ayarı değişti */
      onDisplaysChanged: (cb: (kind: 'added' | 'removed' | 'changed') => void) => () => void
      onUsbDevices: (cb: (list: import('../shared/types').UsbDevice[]) => void) => () => void
      onBtDevices: (cb: (list: import('../shared/types').BtScanDevice[]) => void) => () => void
      /** Sıcaklık sayfası açıkken her saniye sensör ölçümü */
      onSensors: (cb: (sample: import('../shared/types').SensorSample) => void) => () => void
      /** Güncelleme durumu değişince (yeni sürüm, indirme yüzdesi, kurulum) */
      onUpdateState: (cb: (state: import('../shared/types').UpdateState) => void) => () => void
    }
  }
}
