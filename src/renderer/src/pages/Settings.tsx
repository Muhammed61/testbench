import clsx from "clsx";
import { ImageUp, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { ACCENTS, DEFAULT_REPORT_NOTE, useStore } from "@/lib/store";
import { Button, Card, PageHeader } from "@/components/ui";

type TextKey = "company" | "phone" | "address" | "technician";

/** Seçilen resmi en fazla 480x200 boyutuna küçültüp PNG data adresine çevirir (rapor ve ayarlar küçük kalsın) */
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 480 / img.width, 200 / img.height);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Resim açılamadı"));
    };
    img.src = url;
  });
}

export function SettingsPage() {
  const { settings, updateSettings, meta } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [logoError, setLogoError] = useState<string | null>(null);

  const inputCls =
    "w-full rounded-lg border border-line bg-panel-2 px-3 text-sm outline-none placeholder:text-subtle focus:border-accent";

  const field = (
    key: TextKey,
    label: string,
    placeholder: string,
    wide = false,
  ) => (
    <label className={clsx("block", wide && "md:col-span-2")}>
      <span className="mb-1 block text-xs font-semibold text-muted">
        {label}
      </span>
      <input
        value={settings[key]}
        onChange={(e) => updateSettings({ [key]: e.target.value })}
        placeholder={placeholder}
        className={clsx(inputCls, "h-10")}
      />
    </label>
  );

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError(null);
    try {
      updateSettings({ logo: await shrinkImage(file) });
    } catch (e) {
      setLogoError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Ayarlar"
        subtitle="Firma bilgileri, rapor ve görünüm"
      />
      <div className="space-y-4">
        <Card title="Firma bilgileri">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {field(
              "company",
              "Firma adı (üst barda ve raporda görünür)",
              "Firma adınız",
            )}
            {field("phone", "Telefon", "05xx xxx xx xx")}
            {field(
              "address",
              "Adres (raporda görünür)",
              "Mahalle, cadde, ilçe / il",
              true,
            )}
            {field(
              "technician",
              "Teknisyen adı (raporda varsayılan)",
              "Ad Soyad",
            )}
          </div>
        </Card>

        <Card title="Rapor">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid h-20 w-48 place-items-center overflow-hidden rounded-lg border border-dashed border-line-strong bg-white">
              {settings.logo ? (
                <img
                  src={settings.logo}
                  alt="Logo"
                  className="max-h-full max-w-full object-contain p-2"
                />
              ) : (
                <span className="text-xs text-neutral-400">Logo yok</span>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex gap-2">
                <Button onClick={() => fileRef.current?.click()}>
                  <ImageUp className="size-4" /> Logo seç
                </Button>
                {settings.logo && (
                  <Button
                    variant="ghost"
                    onClick={() => updateSettings({ logo: "" })}
                  >
                    <Trash2 className="size-4" /> Kaldır
                  </Button>
                )}
              </div>
              <p className="text-xs text-subtle">
                PNG veya JPG. Raporun sol üst köşesinde görünür.
              </p>
              {logoError && <p className="text-xs text-bad">{logoError}</p>}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/bmp"
              className="hidden"
              onChange={(e) => {
                pickLogo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          <label className="mt-4 block">
            <span className="mb-1 flex items-center justify-between text-xs font-semibold text-muted">
              Rapor alt notu
              {settings.reportNote !== DEFAULT_REPORT_NOTE && (
                <button
                  className="text-accent hover:underline"
                  onClick={() =>
                    updateSettings({ reportNote: DEFAULT_REPORT_NOTE })
                  }
                >
                  Varsayılana dön
                </button>
              )}
            </span>
            <textarea
              value={settings.reportNote}
              onChange={(e) => updateSettings({ reportNote: e.target.value })}
              rows={3}
              placeholder="Ör. garanti koşulları, teslim bilgisi…"
              className={clsx(inputCls, "resize-none py-2")}
            />
          </label>
        </Card>

        <Card title="Tema rengi">
          <div className="flex flex-wrap gap-3">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                onClick={() => updateSettings({ accent: a.color })}
                className={clsx(
                  "size-10 rounded-lg",
                  settings.accent === a.color &&
                    "ring-2 ring-fg ring-offset-2 ring-offset-panel",
                )}
                style={{ background: a.color }}
              />
            ))}
          </div>
        </Card>

        <Card title="Program">
          <p className="text-sm text-muted">
            Sürüm {meta?.version ?? "—"} ·{" "}
            {meta?.isAdmin
              ? "Yönetici olarak çalışıyor"
              : "Standart kullanıcı olarak çalışıyor"}
          </p>
        </Card>
      </div>
    </div>
  );
}
