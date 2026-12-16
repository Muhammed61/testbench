# TestBench

Dizüstü ve masaüstü bilgisayarlar için donanım test programı (Windows).

Ekran paneli, HDMI, touchpad, klavye, batarya, adaptör, ses ve kamera, Wi-Fi / Bluetooth / Ethernet, USB ve Type-C, disk / SSD testleri.

## Altyapı

Electron + React + TypeScript + Tailwind (electron-vite). Donanım bilgileri ana süreçte PowerShell / WMI ile okunur; derlenmesi gereken native modül yoktur.

## Çalıştırma

```
npm install
npm run dev
```

Ya da `TestBench-Ac.bat` dosyasına sağ tıklayıp **Yönetici olarak çalıştır** (pil, disk sıcaklığı / aşınma gibi bilgiler için yönetici gerekir).

## Kurulum dosyası

```
npm run dist
```

`dist/` klasörüne kurulumsuz çalışan (portable) exe ve kurulum dosyası çıkar.

## Branch düzeni

Geliştirme `TB-001` branch'inde yapılır, `main` ile birleştirilir.
