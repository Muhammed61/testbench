// Ana süreç (main) ile arayüz (renderer) arasında paylaşılan veri tipleri

export interface RamModule {
  capacity: number
  speed: number | null
  maker: string | null
  part: string | null
  slot: string | null
}

export interface GpuInfo {
  name: string | null
  driver: string | null
  vram: number | null
}

export interface SystemInfo {
  manufacturer: string | null
  model: string | null
  /** Lenovo gibi markalarda "ThinkPad T480" gibi okunur ad */
  modelFriendly: string | null
  serial: string | null
  biosVersion: string | null
  board: string | null
  cpu: string | null
  cores: number | null
  threads: number | null
  cpuMaxMhz: number | null
  ramTotal: number | null
  ramModules: RamModule[]
  gpus: GpuInfo[]
  os: string | null
  osVersion: string | null
  osBuild: string | null
  arch: string | null
}

export interface PowerStatus {
  /** Cihazda pil var mı */
  present: boolean
  percent: number | null
  /** mWh */
  remaining: number | null
  /** mW (şarj olurken) */
  chargeRate: number | null
  /** mW (pilden çalışırken) */
  dischargeRate: number | null
  /** mV */
  voltage: number | null
  powerOnline: boolean | null
  charging: boolean | null
  discharging: boolean | null
  /** Electron powerMonitor: pilden mi çalışıyor */
  onBattery: boolean
}

export interface BatteryInfo {
  present: boolean
  /** Tasarım kapasitesi, mWh */
  design: number
  /** Tam şarj kapasitesi, mWh */
  full: number
  cycle: number | null
  chemistry: string | null
  maker: string | null
  name: string | null
  serial: string | null
  status: PowerStatus
}

export interface MonitorId {
  instance: string | null
  maker: string | null
  name: string | null
  product: string | null
  serial: string | null
  year: number | null
  week: number | null
  widthCm: number | null
  heightCm: number | null
}

export interface DisplayInfo {
  id: number
  label: string
  internal: boolean
  primary: boolean
  /** Gerçek (fiziksel) piksel */
  width: number
  height: number
  scaleFactor: number
  frequency: number
  colorDepth: number
  rotation: number
}

export interface DisplayReport {
  displays: DisplayInfo[]
  monitors: MonitorId[]
  /** 0-100, sadece dahili panelde okunabilir */
  brightness: number | null
}

// ---------------------------------------------------------------- Disk

export interface DiskVolume {
  letter: string
  label: string | null
  fs: string | null
  size: number
  free: number
}

export interface DiskInfo {
  number: number
  name: string
  /** SSD / HDD / Unspecified */
  media: string
  /** NVMe / SATA / USB ... */
  bus: string
  size: number
  /** Healthy / Warning / Unhealthy */
  health: string
  operational: string
  serial: string | null
  firmware: string | null
  temperature: number | null
  temperatureMax: number | null
  /** Kullanılan ömür % (SSD) */
  wear: number | null
  powerOnHours: number | null
  readErrors: number | null
  writeErrors: number | null
  startStop: number | null
  volumes: DiskVolume[]
}

export interface DiskReport {
  disks: DiskInfo[]
  /** SMART sayaçları okunabildi mi (yönetici gerekir) */
  reliabilityAvailable: boolean
}

export interface DiskBench {
  letter: string
  sizeMB: number
  /** MB/s */
  seqWrite: number
  seqRead: number
  rnd4kRead: number
  rnd4kIops: number
}

// ---------------------------------------------------------------- Ağ / Bluetooth

export interface NetAdapter {
  name: string
  desc: string
  status: string
  media: string
  speed: string
  mac: string
  wifi: boolean
}

export interface RadioInfo {
  name: string
  /** WiFi / Bluetooth / MobileBroadband */
  kind: string
  /** On / Off / Disabled */
  state: string
}

export interface WlanInterface {
  name: string | null
  desc: string | null
  state: string | null
  ssid: string | null
  radio: string | null
  band: string | null
  channel: string | null
  rx: string | null
  tx: string | null
  signal: number | null
}

export interface WlanNetwork {
  ssid: string
  signal: number
  channel: string | null
  band: string | null
}

export interface BtDevice {
  name: string
  status: string
  id: string
}

export interface NetworkReport {
  adapters: NetAdapter[]
  radios: RadioInfo[]
  wlan: WlanInterface[]
  networks: WlanNetwork[]
  /** Ağ taraması yapılamadıysa Windows'un verdiği mesaj */
  scanMessage: string | null
  btAdapters: BtDevice[]
  btPaired: BtDevice[]
}

export interface InternetCheck {
  ok: boolean
  ms: number | null
  error: string | null
}

export interface SpeedResult {
  mbps: number
  bytes: number
  seconds: number
}

/** Web Bluetooth taramasında bulunan cihaz */
export interface BtScanDevice {
  deviceId: string
  deviceName: string
}

// ---------------------------------------------------------------- USB

export interface UsbDevice {
  id: string
  name: string | null
  cls: string | null
  /** PCIROOT(0)#PCI(0801)#PCI(0003)#USBROOT(0)#USB(1)#USB(2) gibi fiziksel yol */
  path: string | null
}

export interface UsbController {
  name: string
  status: string
}

export interface AppMeta {
  isAdmin: boolean
  version: string
  isDev: boolean
}

export type ApiResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string }

// ---------------------------------------------------------------- Sıcaklık / sensörler

export interface GpuSensor {
  name: string
  /** °C (Windows'un Görev Yöneticisi'nde gösterdiği değer) */
  temp: number | null
  fan: number | null
  /** Güç kullanımı % */
  power: number | null
  /** 3D yük % */
  load: number | null
}

export interface SensorSample {
  t: number
  cpu: {
    /** İşlemci yükü % */
    load: number | null
    /** Anlık hız MHz (taban hız × performans %) */
    mhz: number | null
    baseMhz: number | null
  }
  /** Windows'a bildirilen termal bölgeler (çoğu dizüstünde işlemci sıcaklığı) */
  cpuTemps: { name: string; c: number }[]
  gpus: GpuSensor[]
}

// ---------------------------------------------------------------- Yüz tanıma

export interface FaceBox {
  x: number
  y: number
  w: number
  h: number
}

/** UserConsentVerifierAvailability: Available, DeviceNotPresent, NotConfiguredForUser, DisabledByPolicy, DeviceBusy */
export interface HelloStatus {
  availability: string | null
  biometric: { name: string; status: string }[]
  irCameras: { name: string; status: string }[]
  faceDetectorSupported: boolean
}

// ---------------------------------------------------------------- Wi-Fi analizi

export type WifiBand = '2.4' | '5' | '6'

/** Taramada görülen tek bir yayın noktası (modem / erişim noktası) */
export interface WifiBss {
  ssid: string
  bssid: string
  /** Windows sinyal kalitesi % */
  signal: number
  /** Yaklaşık dBm */
  dbm: number
  channel: number | null
  band: WifiBand | null
  radio: string | null
  auth: string | null
  /** Kanal doluluğu % (modem bildiriyorsa) */
  utilization: number | null
  /** Bağlı cihaz sayısı (modem bildiriyorsa) */
  stations: number | null
}

export interface WifiConnection {
  ssid: string
  bssid: string | null
  signal: number
  dbm: number
  channel: number | null
  band: WifiBand | null
  radio: string | null
  auth: string | null
  /** Mbps */
  rx: number | null
  tx: number | null
}

export interface WifiDriver {
  name: string | null
  vendor: string | null
  /** Sürücü tarihi (netsh'in yazdığı gibi) */
  date: string | null
  year: number | null
  version: string | null
  radios: string[]
}

export interface WifiReport {
  adapter: string | null
  /** Wi-Fi Windows'tan kapalı mı */
  radioOff: boolean
  connection: WifiConnection | null
  bss: WifiBss[]
  /** Ağ listesi alınamadıysa Windows'un mesajı */
  scanMessage: string | null
  driver: WifiDriver | null
  /** Modem (varsayılan ağ geçidi) adresi */
  gateway: string | null
}

export interface PingStats {
  host: string
  sent: number
  lost: number
  avg: number | null
  min: number | null
  max: number | null
  /** Gecikme dalgalanması (ardışık farkların ortalaması) ms */
  jitter: number | null
}

// ---------------------------------------------------------------- Güncelleme

/**
 * portable: USB'den çalışan tek exe kendini güncelleyemez; yeni sürüm tarayıcıdan indirilir.
 */
export type UpdateState =
  | { status: 'idle' | 'checking' | 'none' | 'dev' }
  | { status: 'available'; version: string; portable: boolean }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'installing'; version: string }
  | { status: 'error'; message: string }
