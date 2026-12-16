import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'

/**
 * PowerShell betiğini çalıştırır. Betik -EncodedCommand ile gönderilir,
 * böylece tırnak / Türkçe karakter kaçış sorunları yaşanmaz.
 */
const PREFIX =
  "$ProgressPreference='SilentlyContinue';$ErrorActionPreference='SilentlyContinue';" +
  '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;'

const encode = (script: string) => Buffer.from(PREFIX + script, 'utf16le').toString('base64')

export function runPS(script: string, timeout = 30000): Promise<string> {
  const encoded = encode(script)
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message).trim()))
        else resolve(stdout)
      }
    )
  })
}

/** Betiğin çıktısını JSON olarak çözer (betik ConvertTo-Json ile bitmeli) */
export async function psJson<T>(script: string, timeout?: number): Promise<T | null> {
  const out = (await runPS(script, timeout)).trim()
  if (!out) return null
  return JSON.parse(out) as T
}

/** PowerShell tek elemanlı dizileri bazen nesneye çevirir, burada düzeltilir */
export function arr<T>(x: T | T[] | null | undefined): T[] {
  if (x == null) return []
  return Array.isArray(x) ? x : [x]
}

/**
 * Sürekli çalışan bir PowerShell başlatır; betiğin yazdığı her satır onLine ile gelir.
 * (Sensör izleme, yüz algılama gibi her seferinde yeniden başlatması pahalı işler için.)
 */
export function spawnPS(script: string, onLine: (line: string) => void): ChildProcessWithoutNullStreams {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(script)], {
    windowsHide: true
  })
  let buf = ''
  p.stdout.setEncoding('utf8')
  p.stdout.on('data', (chunk: string) => {
    buf += chunk
    let i: number
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (line) onLine(line)
    }
  })
  p.stderr.resume()
  return p
}

/** WinRT IAsyncOperation beklemek için PowerShell yardımcısı (Await $op ([Sonuç.Tipi])) */
export const PS_AWAIT = String.raw`
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1' })[0]
function Await($op, $t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
`
