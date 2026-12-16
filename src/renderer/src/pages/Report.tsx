import clsx from "clsx";
import {
  FileDown,
  FolderOpen,
  LoaderCircle,
  Printer,
  RotateCcw,
  SquareArrowOutUpRight,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type {
  AppMeta,
  BatteryInfo,
  DiskReport,
  DisplayReport,
  SystemInfo,
} from "@shared/types";
import { api, formatBytes, useApi } from "@/lib/api";
import {
  RESULT_LABELS,
  useStore,
  type ReportInfo,
  type ResultKey,
  type Settings,
  type TestResult,
  type TestStatus,
} from "@/lib/store";
import { MODULES, type PageId } from "@/modules";
import { Button, Card, ErrorBox, PageHeader } from "@/components/ui";
import { healthOf } from "./Battery";
import { HEALTH_TR } from "./Disk";

/**
 * Rapordaki test sırası: sol menüdeki sıra.
 * modules.tsx bu dosyayı içe aktardığı için MODULES ancak ilk kullanımda hazırdır (dosya yüklenirken değil).
 */
let orderCache: { key: ResultKey; page: PageId }[] | null = null;
function order() {
  return (orderCache ??= MODULES.filter((m) => m.results).flatMap((m) =>
    m.results!.map((key) => ({ key, page: m.id })),
  ));
}

interface HwData {
  system: SystemInfo | null;
  disks: DiskReport | null;
  battery: BatteryInfo | null;
  batteryError: string | null;
  display: DisplayReport | null;
}

function deviceName(s: SystemInfo | null): string {
  if (!s) return "";
  const model = s.modelFriendly || s.model;
  if (model) return [s.manufacturer, model].filter(Boolean).join(" ");
  // Toplama masaüstü bilgisayarlarda model yazmaz: anakart adını kullan
  return s.board ? `${s.board} (anakart)` : (s.manufacturer ?? "");
}

// ================================================================ Sayfa

export function ReportPage({ go }: { go: (id: PageId) => void }) {
  const { results, report, updateReport, resetResults, settings, meta } =
    useStore();
  const system = useApi<SystemInfo>("system.info");
  const disks = useApi<DiskReport>("disk.info");
  const battery = useApi<BatteryInfo>("battery.info");
  const display = useApi<DisplayReport>("display.info");

  const hw: HwData = {
    system: system.data,
    disks: disks.data,
    battery: battery.data,
    batteryError: battery.error,
    display: display.data,
  };
  const reading =
    system.loading || disks.loading || battery.loading || display.loading;

  const [busy, setBusy] = useState<"pdf" | "print" | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const untested = order().filter((o) => !results[o.key]);
  const counts = countStatuses(results);

  const savePdf = async () => {
    setBusy("pdf");
    setError(null);
    setSaved(null);
    try {
      const name = [report.no, report.customer.trim()]
        .filter(Boolean)
        .join(" ");
      const file = await api<string | null>("report.savePdf", name);
      if (file) setSaved(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const print = async () => {
    setBusy("print");
    setError(null);
    try {
      await api("report.print");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const inputCls =
    "w-full rounded-lg border border-line bg-panel-2 px-3 text-sm outline-none placeholder:text-subtle focus:border-accent";
  const field = (
    key:
      "no" | "customer" | "customerPhone" | "device" | "serial" | "technician",
    label: string,
    placeholder: string,
  ) => (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted">
        {label}
      </span>
      <input
        value={report[key]}
        onChange={(e) => updateReport({ [key]: e.target.value })}
        placeholder={placeholder}
        className={clsx(inputCls, "h-9")}
      />
    </label>
  );

  return (
    <div>
      <PageHeader
        title="Test Raporu"
        subtitle="Müşteriye verilecek rapor: PDF olarak kaydedin veya yazdırın"
        right={
          <>
            <Button
              onClick={() => {
                if (
                  confirm(
                    "Tüm test sonuçları ve müşteri bilgileri silinsin mi? (Yeni cihaza geçerken kullanın)",
                  )
                ) {
                  resetResults();
                  setSaved(null);
                }
              }}
            >
              <RotateCcw className="size-4" /> Yeni cihaz
            </Button>
            <Button onClick={print} disabled={!!busy || reading}>
              {busy === "print" ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Printer className="size-4" />
              )}{" "}
              Yazdır
            </Button>
            <Button
              variant="primary"
              onClick={savePdf}
              disabled={!!busy || reading}
            >
              {busy === "pdf" ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <FileDown className="size-4" />
              )}{" "}
              PDF kaydet
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-4">
          {error && <ErrorBox error={error} />}
          {saved && (
            <div className="rounded-xl border border-ok/40 bg-ok/10 p-3 text-sm">
              <div className="font-semibold text-ok">PDF kaydedildi</div>
              <div className="mt-0.5 text-xs break-all text-muted">{saved}</div>
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  onClick={() =>
                    api("report.open", saved).catch((e) =>
                      setError(String(e.message ?? e)),
                    )
                  }
                >
                  <SquareArrowOutUpRight className="size-3.5" /> Aç
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    api("report.showInFolder", saved).catch(() => undefined)
                  }
                >
                  <FolderOpen className="size-3.5" /> Klasörde göster
                </Button>
              </div>
            </div>
          )}

          <Card title="Müşteri ve cihaz">
            <div className="space-y-3">
              {field("no", "Rapor no", "TB-…")}
              {field("customer", "Müşteri adı", "Ad Soyad")}
              {field("customerPhone", "Müşteri telefonu", "05xx xxx xx xx")}
              {field(
                "device",
                "Cihaz",
                deviceName(hw.system) || "Marka / model",
              )}
              {field("serial", "Seri no", hw.system?.serial || "Seri numarası")}
              {field(
                "technician",
                "Teknisyen",
                settings.technician || "Ad Soyad",
              )}
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted">
                  Teknisyen notu
                </span>
                <textarea
                  value={report.notes}
                  onChange={(e) => updateReport({ notes: e.target.value })}
                  rows={4}
                  placeholder="Ör. menteşe gevşek, kasada çizik var, pil değişimi önerilir…"
                  className={clsx(inputCls, "resize-none py-2")}
                />
              </label>
              <p className="text-xs text-subtle">
                Cihaz ve seri no boş kalırsa sistemden okunan bilgi yazılır.
              </p>
            </div>
          </Card>

          <Card title="Test durumu">
            <div className="grid grid-cols-3 gap-2 text-center">
              <MiniCount label="Sorunsuz" value={counts.pass} cls="text-ok" />
              <MiniCount label="Kısmen" value={counts.warn} cls="text-warn" />
              <MiniCount label="Arızalı" value={counts.fail} cls="text-bad" />
            </div>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={report.hideUntested}
                onChange={(e) =>
                  updateReport({ hideUntested: e.target.checked })
                }
                className="size-4 accent-[var(--accent)]"
              />
              Test edilmeyenleri raporda gösterme
            </label>
            {untested.length > 0 && (
              <div className="mt-3">
                <div className="mb-1.5 text-xs font-semibold text-muted">
                  Test edilmeyenler ({untested.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {untested.map((o) => (
                    <button
                      key={o.key}
                      onClick={() => go(o.page)}
                      className="rounded-md border border-line-strong bg-panel-2 px-2 py-1 text-xs text-muted hover:border-accent hover:text-fg"
                    >
                      {RESULT_LABELS[o.key]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>

        <Preview>
          <ReportSheet
            hw={hw}
            reading={reading}
            report={report}
            settings={settings}
            results={results}
            meta={meta}
          />
        </Preview>
      </div>

      {/* Yazdırma / PDF için: ekranda görünmez, yazdırırken sadece bu basılır */}
      {createPortal(
        <div className="print-root">
          <ReportSheet
            hw={hw}
            reading={reading}
            report={report}
            settings={settings}
            results={results}
            meta={meta}
          />
        </div>,
        document.body,
      )}
    </div>
  );
}

function MiniCount({
  label,
  value,
  cls,
}: {
  label: string;
  value: number;
  cls: string;
}) {
  return (
    <div className="rounded-lg border border-line bg-panel-2 py-2">
      <div className={clsx("text-xl font-bold tabular-nums", cls)}>{value}</div>
      <div className="text-[11px] text-subtle">{label}</div>
    </div>
  );
}

function countStatuses(results: Partial<Record<ResultKey, TestResult>>) {
  const c = { pass: 0, warn: 0, fail: 0 };
  for (const o of order()) {
    const r = results[o.key];
    if (r) c[r.status]++;
  }
  return c;
}

/** A4 sayfa önizlemesi: genişliğe göre küçültülür */
function Preview({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setZoom(Math.min(1, el.clientWidth / A4_PX)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="min-w-0">
      <div
        className="rounded-sm bg-white shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
        style={{
          width: A4_PX,
          minHeight: A4_PX * 1.414,
          padding: MARGIN_PX,
          zoom,
        }}
      >
        {children}
      </div>
    </div>
  );
}

// A4 genişliği (96 dpi) ve yazdırmadaki 12 mm kenar boşluğu
const A4_PX = 794;
const MARGIN_PX = 45;

// ================================================================ Rapor kağıdı

const STATUS_LABEL: Record<TestStatus, string> = {
  pass: "Sorunsuz",
  warn: "Kısmen / uyarı",
  fail: "Arızalı",
};
const STATUS_CLS: Record<TestStatus, string> = {
  pass: "bg-[#dcfce7] text-[#166534]",
  warn: "bg-[#fef3c7] text-[#92400e]",
  fail: "bg-[#fee2e2] text-[#991b1b]",
};

interface SheetProps {
  hw: HwData;
  reading: boolean;
  report: ReportInfo;
  settings: Settings;
  results: Partial<Record<ResultKey, TestResult>>;
  meta: AppMeta | null;
}

function ReportSheet({
  hw,
  reading,
  report,
  settings,
  results,
  meta,
}: SheetProps) {
  const s = hw.system;
  const now = new Date();
  const rows = order().filter((o) => !report.hideUntested || results[o.key]);
  const counts = countStatuses(results);
  const tested = counts.pass + counts.warn + counts.fail;

  const verdict: { text: string; sub: string; cls: string } =
    tested === 0
      ? {
          text: "Test yapılmadı",
          sub: "Henüz hiçbir test sonucu işaretlenmedi.",
          cls: "border-neutral-300 bg-neutral-50 text-neutral-700",
        }
      : counts.fail > 0
        ? {
            text: "Arıza tespit edildi",
            sub: `Arızalı: ${order()
              .filter((o) => results[o.key]?.status === "fail")
              .map((o) => RESULT_LABELS[o.key])
              .join(", ")}`,
            cls: "border-[#fca5a5] bg-[#fef2f2] text-[#991b1b]",
          }
        : counts.warn > 0
          ? {
              text: "Uyarı içeren testler var",
              sub: `Kontrol önerilir: ${order()
                .filter((o) => results[o.key]?.status === "warn")
                .map((o) => RESULT_LABELS[o.key])
                .join(", ")}`,
              cls: "border-[#fcd34d] bg-[#fffbeb] text-[#92400e]",
            }
          : {
              text: "Tüm testler sorunsuz",
              sub: `${tested} testin hepsi başarıyla tamamlandı.`,
              cls: "border-[#86efac] bg-[#f0fdf4] text-[#166534]",
            };

  const technician = report.technician.trim() || settings.technician;
  const ram = s?.ramModules.length
    ? `${formatBytes(s.ramTotal)} (${s.ramModules.map((m) => `${formatBytes(m.capacity)}${m.speed ? ` ${m.speed} MHz` : ""}`).join(" + ")})`
    : formatBytes(s?.ramTotal);
  const b = hw.battery;
  const health = b?.present ? healthOf(b) : null;
  const batteryText = b
    ? b.present
      ? [
          b.design ? `Tasarım ${(b.design / 1000).toFixed(1)} Wh` : null,
          b.full ? `Tam şarj ${(b.full / 1000).toFixed(1)} Wh` : null,
          health != null ? `Sağlık %${health}` : null,
          b.cycle != null ? `${b.cycle} döngü` : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Pil var, kapasite okunamadı"
      : "Pil yok"
    : hw.batteryError
      ? "Okunamadı"
      : null;
  const displays = hw.display?.displays.map((d) =>
    `${d.label || "Ekran"}${d.internal ? " (dahili)" : ""} ${d.width}×${d.height} ${d.frequency ? `${Math.round(d.frequency)} Hz` : ""}`.trim(),
  );

  return (
    <div
      className="report-sheet text-[11.5px] leading-snug text-neutral-900"
      style={{ ["--rep" as string]: settings.accent }}
    >
      {/* Başlık */}
      <header className="flex items-start justify-between gap-6 border-b-[3px] border-[var(--rep)] pb-3">
        <div className="flex min-w-0 items-center gap-4">
          {settings.logo && (
            <img
              src={settings.logo}
              alt=""
              className="max-h-16 max-w-44 object-contain"
            />
          )}
          <div className="min-w-0">
            <div className="text-[17px] font-extrabold">
              {settings.company || "Teknik Servis"}
            </div>
            {settings.address && (
              <div className="text-neutral-600">{settings.address}</div>
            )}
            {settings.phone && (
              <div className="text-neutral-600">Tel: {settings.phone}</div>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[18px] font-extrabold tracking-wide text-[var(--rep)] uppercase">
            Donanım Test Raporu
          </div>
          <div className="mt-1 text-neutral-600">
            Rapor no: <b className="text-neutral-900">{report.no || "—"}</b>
          </div>
          <div className="text-neutral-600">
            Tarih:{" "}
            <b className="text-neutral-900">
              {now.toLocaleDateString("tr-TR")}{" "}
              {now.toLocaleTimeString("tr-TR", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </b>
          </div>
        </div>
      </header>

      {/* Müşteri / cihaz */}
      <Section title="Müşteri ve cihaz">
        <div className="grid grid-cols-2 gap-x-8">
          <KV k="Müşteri" v={report.customer} />
          <KV k="Cihaz" v={report.device.trim() || deviceName(s)} />
          <KV k="Telefon" v={report.customerPhone} />
          <KV k="Seri no" v={report.serial.trim() || s?.serial} />
          <KV k="Teknisyen" v={technician} />
          <KV
            k="İşletim sistemi"
            v={
              s?.os
                ? `${s.os.replace("Microsoft ", "")}${s.osBuild ? ` (${s.osBuild})` : ""}`
                : null
            }
          />
        </div>
      </Section>

      {/* Genel sonuç */}
      <div
        className={clsx(
          "avoid-break mt-3 rounded-md border px-4 py-2.5",
          verdict.cls,
        )}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="text-[14px] font-extrabold">{verdict.text}</div>
          {tested > 0 && (
            <div className="shrink-0 font-semibold">
              {counts.pass} sorunsuz · {counts.warn} uyarı · {counts.fail}{" "}
              arızalı
            </div>
          )}
        </div>
        <div className="mt-0.5">{verdict.sub}</div>
      </div>

      {/* Test sonuçları */}
      <Section title="Test sonuçları">
        {rows.length === 0 ? (
          <div className="text-neutral-500">
            Raporda gösterilecek test sonucu yok.
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left text-[10px] tracking-wider text-neutral-500 uppercase">
                <th className="w-[34%] border-b border-neutral-300 py-1.5 font-bold">
                  Test
                </th>
                <th className="w-[20%] border-b border-neutral-300 py-1.5 font-bold">
                  Sonuç
                </th>
                <th className="border-b border-neutral-300 py-1.5 font-bold">
                  Not
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const r = results[o.key];
                return (
                  <tr key={o.key} className="avoid-break align-top">
                    <td className="border-b border-neutral-200 py-1 font-semibold">
                      {RESULT_LABELS[o.key]}
                    </td>
                    <td className="border-b border-neutral-200 py-1">
                      {r ? (
                        <span
                          className={clsx(
                            "inline-block rounded px-2 py-0.5 text-[10.5px] font-bold",
                            STATUS_CLS[r.status],
                          )}
                        >
                          {STATUS_LABEL[r.status]}
                        </span>
                      ) : (
                        <span className="text-neutral-400">Test edilmedi</span>
                      )}
                    </td>
                    <td className="border-b border-neutral-200 py-1 text-neutral-700">
                      {r?.note || ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Section>

      {/* Donanım */}
      <Section title="Donanım bilgileri">
        <div className="grid grid-cols-2 gap-x-8">
          <KV
            k="İşlemci"
            v={
              s?.cpu
                ? `${s.cpu}${s.cores ? ` (${s.cores} çekirdek / ${s.threads} izlek)` : ""}`
                : null
            }
          />
          <KV k="Bellek (RAM)" v={s ? ram : null} />
          <KV
            k="Ekran kartı"
            v={s?.gpus
              .map((g) => g.name)
              .filter(Boolean)
              .join(", ")}
          />
          <KV k="Anakart" v={s?.board} />
          <KV k="BIOS" v={s?.biosVersion} />
          <KV k="Batarya" v={batteryText} />
        </div>
        {displays && displays.length > 0 && (
          <KV k="Ekranlar" v={displays.join(", ")} />
        )}

        {hw.disks && hw.disks.disks.length > 0 && (
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr className="text-left text-[10px] tracking-wider text-neutral-500 uppercase">
                <th className="border-b border-neutral-300 py-1.5 font-bold">
                  Disk
                </th>
                <th className="border-b border-neutral-300 py-1.5 font-bold">
                  Tür
                </th>
                <th className="border-b border-neutral-300 py-1.5 font-bold">
                  Kapasite
                </th>
                <th className="border-b border-neutral-300 py-1.5 font-bold">
                  Sağlık
                </th>
                <th className="border-b border-neutral-300 py-1.5 font-bold">
                  Kalan ömür
                </th>
                <th className="border-b border-neutral-300 py-1.5 font-bold">
                  Çalışma
                </th>
              </tr>
            </thead>
            <tbody>
              {hw.disks.disks.map((d) => (
                <tr key={d.number} className="avoid-break">
                  <td className="border-b border-neutral-200 py-1 font-semibold">
                    {d.name}
                  </td>
                  <td className="border-b border-neutral-200 py-1">
                    {[d.media !== "Unspecified" ? d.media : null, d.bus]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                  <td className="border-b border-neutral-200 py-1">
                    {formatBytes(d.size)}
                  </td>
                  <td className="border-b border-neutral-200 py-1">
                    {HEALTH_TR[d.health] ?? d.health}
                  </td>
                  <td className="border-b border-neutral-200 py-1">
                    {d.wear != null ? `%${100 - d.wear}` : "—"}
                  </td>
                  <td className="border-b border-neutral-200 py-1">
                    {d.powerOnHours != null
                      ? `${d.powerOnHours.toLocaleString("tr-TR")} saat`
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {reading && (
          <div className="mt-2 text-neutral-400">
            Donanım bilgileri okunuyor…
          </div>
        )}
      </Section>

      {report.notes.trim() && (
        <Section title="Teknisyen notu">
          <div className="whitespace-pre-wrap">{report.notes.trim()}</div>
        </Section>
      )}

      {/* İmzalar ve alt not: sayfa bölünürse birlikte taşınsın */}
      <div className="avoid-break">
        <div className="mt-5 grid grid-cols-2 gap-10">
          {["Teknisyen", "Müşteri"].map((t) => (
            <div key={t}>
              <div className="h-10 border-b border-neutral-400" />
              <div className="mt-1 flex justify-between text-neutral-600">
                <span className="font-semibold">{t}</span>
                <span>{t === "Teknisyen" ? technician : report.customer}</span>
              </div>
            </div>
          ))}
        </div>

        <footer className="mt-4 border-t border-neutral-200 pt-2 text-[10px] text-neutral-500">
          {settings.reportNote && (
            <p className="whitespace-pre-wrap">{settings.reportNote}</p>
          )}
          <p className="mt-0.5">
            TestBench{meta ? ` v${meta.version}` : ""} ile oluşturuldu.
          </p>
        </footer>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-3.5">
      <h3 className="avoid-after mb-2 flex items-center gap-2 text-[11px] font-extrabold tracking-[0.12em] text-neutral-800 uppercase">
        <span className="h-3 w-1 rounded-sm bg-[var(--rep)]" />
        {title}
      </h3>
      {children}
    </section>
  );
}

function KV({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-neutral-200 py-1">
      <span className="w-28 shrink-0 text-neutral-500">{k}</span>
      <span className="min-w-0 font-semibold break-words">{v || "—"}</span>
    </div>
  );
}
