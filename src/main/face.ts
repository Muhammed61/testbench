import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import type { FaceBox, HelloStatus } from '@shared/types'
import { arr, psJson, PS_AWAIT, runPS, spawnPS } from './powershell'

// Windows'un kendi yüz algılayıcısı (Windows.Media.FaceAnalysis). Arayüz kameradan aldığı
// küçük gri kareyi gönderir ("genişlik yükseklik base64" satırı), yüz kutuları JSON olarak döner.
const DETECT_SCRIPT = String.raw`
${PS_AWAIT}
[Windows.Media.FaceAnalysis.FaceDetector,Windows.Media.FaceAnalysis,ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime] | Out-Null
$fd = Await ([Windows.Media.FaceAnalysis.FaceDetector]::CreateAsync()) ([Windows.Media.FaceAnalysis.FaceDetector])
$listT = [System.Collections.Generic.IList[Windows.Media.FaceAnalysis.DetectedFace]]
[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $out = '[]'
  try {
    $parts = $line.Split(' ')
    $w = [int]$parts[0]; $h = [int]$parts[1]
    $bytes = [Convert]::FromBase64String($parts[2])
    $buf = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes)
    $bmp = [Windows.Graphics.Imaging.SoftwareBitmap]::CreateCopyFromBuffer($buf, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8, $w, $h)
    $faces = Await ($fd.DetectFacesAsync($bmp)) $listT
    $bmp.Dispose()
    $list = @($faces | ForEach-Object { [pscustomobject]@{ x = $_.FaceBox.X; y = $_.FaceBox.Y; w = $_.FaceBox.Width; h = $_.FaceBox.Height } })
    $out = ConvertTo-Json -InputObject $list -Compress
  } catch {}
  [Console]::Out.WriteLine($out); [Console]::Out.Flush()
}
`

let proc: ChildProcessWithoutNullStreams | null = null
let ready: Promise<void> | null = null
/** Sırayla gönderilen karelerin cevap bekleyenleri (PowerShell satır satır, sırayla cevaplar) */
let waiting: ((line: string) => void)[] = []

function ensure(): Promise<void> {
  if (proc && ready) return ready
  waiting = []
  let markReady: () => void = () => undefined
  let failReady: (e: Error) => void = () => undefined
  ready = new Promise<void>((res, rej) => {
    markReady = res
    failReady = rej
  })
  let isReady = false
  const p = spawnPS(DETECT_SCRIPT, (line) => {
    if (!isReady) {
      if (line === 'ready') {
        isReady = true
        markReady()
      }
      return
    }
    waiting.shift()?.(line)
  })
  proc = p
  p.on('exit', () => {
    if (proc !== p) return
    proc = null
    ready = null
    failReady(new Error('Windows yüz algılayıcısı başlatılamadı'))
    for (const w of waiting) w('[]')
    waiting = []
  })
  return ready
}

/** Gri (Gray8) kareyi Windows yüz algılayıcısına gönderir */
export async function detectFaces(w: number, h: number, gray64: string): Promise<FaceBox[]> {
  const W = Math.round(Number(w))
  const H = Math.round(Number(h))
  if (!(W > 0 && H > 0 && W <= 1280 && H <= 1280) || typeof gray64 !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(gray64)) {
    throw new Error('Geçersiz görüntü')
  }
  await ensure()
  const p = proc
  if (!p) throw new Error('Yüz algılayıcı kapandı')
  const line = await new Promise<string>((resolve) => {
    const timer = setTimeout(() => resolve('[]'), 5000)
    waiting.push((l) => {
      clearTimeout(timer)
      resolve(l)
    })
    p.stdin.write(`${W} ${H} ${gray64}\n`)
  })
  try {
    return arr(JSON.parse(line) as FaceBox | FaceBox[])
  } catch {
    return []
  }
}

export function stopFaceDetector(): void {
  proc?.kill()
  proc = null
  ready = null
}

// ---------------------------------------------------------------- Windows Hello

const HELLO_SCRIPT = String.raw`
${PS_AWAIT}
$av = $null
try {
  [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null
  $av = [string](Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]))
} catch {}
$fds = $false
try {
  [Windows.Media.FaceAnalysis.FaceDetector,Windows.Media.FaceAnalysis,ContentType=WindowsRuntime] | Out-Null
  $fds = [bool][Windows.Media.FaceAnalysis.FaceDetector]::IsSupported
} catch {}
$bio = @(Get-PnpDevice -Class Biometric -PresentOnly | ForEach-Object { [pscustomobject]@{ name = $_.FriendlyName; status = [string]$_.Status } })
$ir = @(Get-PnpDevice -Class Camera,Image -PresentOnly | Where-Object { $_.FriendlyName -match '\bIR\b|Infrared|Kızılötesi|Hello|Depth' } | ForEach-Object { [pscustomobject]@{ name = $_.FriendlyName; status = [string]$_.Status } })
[pscustomobject]@{ availability = $av; biometric = $bio; irCameras = $ir; faceDetectorSupported = $fds } | ConvertTo-Json -Compress -Depth 3
`

export async function getHelloStatus(): Promise<HelloStatus> {
  const raw = await psJson<HelloStatus>(HELLO_SCRIPT, 30000)
  if (!raw) throw new Error('Windows Hello durumu okunamadı')
  return { ...raw, biometric: arr(raw.biometric), irCameras: arr(raw.irCameras) }
}

/**
 * Windows Hello doğrulama penceresini açar (yüz / parmak izi / PIN).
 * Sonuç: Verified, DeviceNotPresent, NotConfiguredForUser, DisabledByPolicy, DeviceBusy, RetriesExhausted, Canceled
 */
export async function verifyHello(): Promise<string> {
  const out = await runPS(
    String.raw`
${PS_AWAIT}
[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null
try {
  [string](Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('TestBench: Windows Hello testi')) ([Windows.Security.Credentials.UI.UserConsentVerificationResult]))
} catch { 'Error: ' + $_.Exception.InnerException.Message + $_.Exception.Message }
`,
    180000
  )
  return out.trim()
}
