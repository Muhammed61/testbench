import clsx from 'clsx'
import { ACCENTS, useStore, type Settings } from '@/lib/store'
import { Card, PageHeader } from '@/components/ui'

export function SettingsPage() {
  const { settings, updateSettings, meta } = useStore()

  const field = (key: keyof Settings, label: string, placeholder: string) => (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      <input
        value={settings[key]}
        onChange={(e) => updateSettings({ [key]: e.target.value })}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-line bg-panel-2 px-3 text-sm outline-none placeholder:text-subtle focus:border-accent"
      />
    </label>
  )

  return (
    <div className="max-w-3xl">
      <PageHeader title="Ayarlar" subtitle="Firma bilgileri ve görünüm" />
      <div className="space-y-4">
        <Card title="Firma bilgileri">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {field('company', 'Firma adı (üst barda ve raporda görünür)', 'Firma adınız')}
            {field('phone', 'Telefon', '05xx xxx xx xx')}
            {field('technician', 'Teknisyen adı', 'Ad Soyad')}
          </div>
        </Card>
        <Card title="Tema rengi">
          <div className="flex flex-wrap gap-3">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                onClick={() => updateSettings({ accent: a.color })}
                className={clsx('size-10 rounded-lg', settings.accent === a.color && 'ring-2 ring-fg ring-offset-2 ring-offset-panel')}
                style={{ background: a.color }}
              />
            ))}
          </div>
        </Card>
        <Card title="Program">
          <p className="text-sm text-muted">
            Sürüm {meta?.version ?? '—'} · {meta?.isAdmin ? 'Yönetici olarak çalışıyor' : 'Standart kullanıcı olarak çalışıyor'}
          </p>
          <p className="mt-1 text-xs text-subtle">Dil seçenekleri (English / العربية) 3. aşamada eklenecek.</p>
        </Card>
      </div>
    </div>
  )
}
