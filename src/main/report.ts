import { app, BrowserWindow, dialog, shell, type WebContents } from "electron";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";

/** Dosya adında Windows'un kabul etmediği karakterleri temizler */
function safeName(name: string): string {
  const clean = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return clean || "TestBench Raporu";
}

/**
 * Pencerenin koyu arka plan rengi PDF / yazdırmada sayfa kenarlarına basılıyor;
 * işlem süresince beyaz yapıp sonra geri alır (arayüz kendi rengini çizdiği için ekranda fark edilmez).
 */
async function onWhite<T>(wc: WebContents, fn: () => Promise<T>): Promise<T> {
  const win = BrowserWindow.fromWebContents(wc);
  const prev = win?.getBackgroundColor();
  win?.setBackgroundColor("#ffffff");
  try {
    return await fn();
  } finally {
    if (win && prev && !win.isDestroyed()) win.setBackgroundColor(prev);
  }
}

/**
 * Raporu PDF olarak kaydeder. Arayüz rapor sayfasındayken çağrılır:
 * yazdırma CSS'i sayesinde sadece rapor kağıdı basılır.
 * Kullanıcı vazgeçerse null döner.
 */
export async function saveReportPdf(
  wc: WebContents,
  name: string,
): Promise<string | null> {
  const win = BrowserWindow.fromWebContents(wc);
  const dir = join(app.getPath("documents"), "TestBench Raporları");
  await mkdir(dir, { recursive: true }).catch(() => undefined);

  const opts = {
    title: "Raporu PDF olarak kaydet",
    defaultPath: join(dir, `${safeName(String(name ?? ""))}.pdf`),
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  };
  const { canceled, filePath } = win
    ? await dialog.showSaveDialog(win, opts)
    : await dialog.showSaveDialog(opts);
  if (canceled || !filePath) return null;

  const pdf = await onWhite(wc, () =>
    wc.printToPDF({
      pageSize: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<div></div>",
      footerTemplate:
        '<div style="width:100%;font-size:8px;color:#9ca3af;text-align:right;padding:0 12mm">Sayfa <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    }),
  );
  const file =
    extname(filePath).toLowerCase() === ".pdf" ? filePath : `${filePath}.pdf`;
  await writeFile(file, pdf);
  return file;
}

/** Windows yazdırma penceresini açar */
export function printReport(wc: WebContents): Promise<boolean> {
  return onWhite(
    wc,
    () =>
      new Promise<boolean>((resolve, reject) => {
        wc.print({ printBackground: true }, (ok, reason) => {
          if (ok || /cancel/i.test(reason)) resolve(ok);
          else reject(new Error(`Yazdırılamadı: ${reason}`));
        });
      }),
  );
}

function assertPdf(file: string): string {
  const f = String(file ?? "");
  if (extname(f).toLowerCase() !== ".pdf")
    throw new Error("Sadece PDF dosyası açılabilir");
  return f;
}

export async function openReport(file: string): Promise<boolean> {
  const err = await shell.openPath(assertPdf(file));
  if (err) throw new Error(err);
  return true;
}

export function showReportInFolder(file: string): boolean {
  shell.showItemInFolder(assertPdf(file));
  return true;
}
