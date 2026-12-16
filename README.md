# TestBench

Dizüstü ve masaüstü bilgisayarlar için donanım test programı (Windows).

Ekran paneli, HDMI, touchpad, klavye, batarya, adaptör, ses ve kamera, Wi-Fi / Bluetooth / Ethernet, USB ve Type-C, disk / SSD testleri.

**Sıcaklık ve Stres:** canlı işlemci yükü / hızı, ekran kartı sıcaklığı / fan / yük (Windows'un Görev Yöneticisi'nde kullandığı kaynak, sürücü kurulmaz), işlemci sıcaklığı (Windows'a bildiren bilgisayarlarda, çoğunlukla dizüstüler) ve 1-10 dakikalık işlemci + ekran kartı stres testi. İşlemci sıcaklığı okunamıyorsa soğutma, stres altındaki hız düşüşüyle değerlendirilir.

**Wi-Fi Analizi:** sinyal gücü (% ve dBm), 2.4 / 5 GHz bant ve kanal, komşu ağların kanal yoğunluğu ve önerilen en boş kanal, modeme ve internete ping (gecikme, dalgalanma, paket kaybı), Wi-Fi kartı ve sürücü yaşı, oda oda sinyal ölçümü ve bunlardan çıkarılan teşhis / öneriler.

**Yüz Tanıma:** kamerayla yüz algılama ve takip (Windows'un kendi yüz algılayıcısı, görüntü bilgisayar dışına çıkmaz), Windows Hello / IR kamera / biyometrik cihaz durumu ve Windows Hello doğrulaması.

Test bitince **Test Raporu** sayfasından müşteriye verilecek rapor PDF olarak kaydedilir veya yazdırılır (firma logosu, adres ve alt not **Ayarlar**'dan girilir). PDF'ler varsayılan olarak `Belgeler\TestBench Raporları` klasörüne kaydedilir.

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

`dist/` klasörüne iki dosya çıkar:

- `TestBench-Portable-<sürüm>.exe`: kurulum gerektirmez, USB bellekten müşteri bilgisayarında çalıştırılır.
- `TestBench-Setup-<sürüm>.exe`: dükkandaki bilgisayara kurulum.

İkisi de açılırken yönetici izni ister. Program ikonu `build/icon.png` dosyasıdır.

## Branch düzeni

Geliştirme `TB-001` branch'inde yapılır, `main` ile birleştirilir.
