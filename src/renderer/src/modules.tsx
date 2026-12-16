import {
  BatteryFull,
  Camera,
  FileText,
  HardDrive,
  Keyboard,
  LayoutDashboard,
  Monitor,
  MousePointer2,
  Plug,
  Router,
  ScanFace,
  Settings,
  Thermometer,
  Tv,
  Usb,
  Wifi,
  type LucideIcon
} from 'lucide-react'
import type { ComponentType } from 'react'
import type { ResultKey } from './lib/store'
import { OverviewPage } from './pages/Overview'
import { ScreenPage } from './pages/Screen'
import { KeyboardPage } from './pages/Keyboard'
import { TouchpadPage } from './pages/Touchpad'
import { AudioCameraPage } from './pages/AudioCamera'
import { BatteryPage } from './pages/Battery'
import { AdapterPage } from './pages/Adapter'
import { SettingsPage } from './pages/Settings'
import { DiskPage } from './pages/Disk'
import { NetworkPage } from './pages/Network'
import { UsbPage } from './pages/Usb'
import { HdmiPage } from './pages/Hdmi'
import { ReportPage } from './pages/Report'
import { ThermalPage } from './pages/Thermal'
import { FacePage } from './pages/Face'
import { WifiDoctorPage } from './pages/WifiDoctor'

export type PageId =
  | 'overview'
  | 'disk'
  | 'thermal'
  | 'screen'
  | 'hdmi'
  | 'touchpad'
  | 'keyboard'
  | 'battery'
  | 'adapter'
  | 'audio'
  | 'wifi'
  | 'usb'
  | 'face'
  | 'wifiDoctor'
  | 'report'
  | 'settings'

export interface ModuleDef {
  id: PageId
  label: string
  icon: LucideIcon
  group: string
  /** Hangi test sonuçlarından oluşuyor (sol menüdeki durum noktası için) */
  results?: ResultKey[]
  /** Henüz yapılmadıysa hangi aşamada gelecek */
  phase?: number
  page?: ComponentType<{ go: (id: PageId) => void }>
}

export const MODULES: ModuleDef[] = [
  { id: 'overview', label: 'Sistem Özeti', icon: LayoutDashboard, group: 'Genel', page: OverviewPage },
  { id: 'disk', label: 'Disk / SSD', icon: HardDrive, group: 'Depolama', results: ['disk'], page: DiskPage },
  { id: 'thermal', label: 'Sıcaklık ve Stres', icon: Thermometer, group: 'Donanım Testleri', results: ['cooling'], page: ThermalPage },
  { id: 'screen', label: 'Ekran Paneli', icon: Monitor, group: 'Donanım Testleri', results: ['screen', 'brightness'], page: ScreenPage },
  { id: 'hdmi', label: 'HDMI Testi', icon: Tv, group: 'Donanım Testleri', results: ['hdmi', 'hdmiAudio'], page: HdmiPage },
  { id: 'touchpad', label: 'Touchpad', icon: MousePointer2, group: 'Donanım Testleri', results: ['touchpad'], page: TouchpadPage },
  { id: 'keyboard', label: 'Klavye', icon: Keyboard, group: 'Donanım Testleri', results: ['keyboard'], page: KeyboardPage },
  { id: 'battery', label: 'Batarya', icon: BatteryFull, group: 'Donanım Testleri', results: ['battery'], page: BatteryPage },
  { id: 'adapter', label: 'Adaptör Testi', icon: Plug, group: 'Donanım Testleri', results: ['adapter'], page: AdapterPage },
  { id: 'audio', label: 'Ses ve Kamera', icon: Camera, group: 'Donanım Testleri', results: ['speaker', 'mic', 'camera'], page: AudioCameraPage },
  { id: 'wifi', label: 'Wi-Fi ve Bluetooth', icon: Wifi, group: 'Donanım Testleri', results: ['wifi', 'bluetooth', 'ethernet'], page: NetworkPage },
  { id: 'usb', label: 'USB ve Type-C', icon: Usb, group: 'Donanım Testleri', results: ['usb', 'typec'], page: UsbPage },
  { id: 'face', label: 'Yüz Tanıma', icon: ScanFace, group: 'Donanım Testleri', results: ['face'], page: FacePage },
  { id: 'wifiDoctor', label: 'Wi-Fi Analizi', icon: Router, group: 'Araçlar', page: WifiDoctorPage },
  { id: 'report', label: 'Test Raporu', icon: FileText, group: 'Sonuç', page: ReportPage },
  { id: 'settings', label: 'Ayarlar', icon: Settings, group: 'Sonuç', page: SettingsPage }
]
