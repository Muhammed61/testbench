import { execFile } from 'node:child_process'

/**
 * PowerShell betiğini çalıştırır. Betik -EncodedCommand ile gönderilir,
 * böylece tırnak / Türkçe karakter kaçış sorunları yaşanmaz.
 */
export function runPS(script: string, timeout = 30000): Promise<string> {
  const full =
    "$ProgressPreference='SilentlyContinue';$ErrorActionPreference='SilentlyContinue';" +
    '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;' +
    script
  const encoded = Buffer.from(full, 'utf16le').toString('base64')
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
