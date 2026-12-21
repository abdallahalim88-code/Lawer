import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { APP_THEMES, normalizeThemeId, type AppThemeId, type OfficeBranding } from '@shared/types';
import { ApiError, api } from '../services/api';
import OfficeLogo from './OfficeLogo';

interface BrandingEditorSectionProps {
  branding: OfficeBranding;
  onBrandingUpdated: (next: OfficeBranding) => void;
  onPreviewTheme?: (themeId: AppThemeId) => void;
}

export default function BrandingEditorSection({
  branding,
  onBrandingUpdated,
  onPreviewTheme
}: BrandingEditorSectionProps) {
  const [form, setForm] = useState({
    officeName: branding.officeName,
    counselorName: branding.counselorName,
    subtitle: branding.subtitle,
    logoDataUrl: branding.logoDataUrl,
    address: branding.address,
    phone: branding.phone,
    themeId: normalizeThemeId(branding.themeId) as AppThemeId
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setForm({
      officeName: branding.officeName,
      counselorName: branding.counselorName,
      subtitle: branding.subtitle,
      logoDataUrl: branding.logoDataUrl,
      address: branding.address,
      phone: branding.phone,
      themeId: normalizeThemeId(branding.themeId) as AppThemeId
    });
  }, [branding]);

  function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 650_000) {
      setError('حجم صورة الشعار كبير جداً (الحد الأقصى 650 كيلوبايت)');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (reader.result.length > 900_000) {
          setError('حجم صورة الشعار بعد الترميز يتجاوز الحد المسموح (650 كيلوبايت)');
          e.target.value = '';
          return;
        }
        setError(null);
        setForm((prev) => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.onerror = () => {
      setError('تعذر قراءة ملف الصورة المختار');
      e.target.value = '';
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    setFieldErrors({});
    try {
      const updated = await api.branding.update(form);
      onBrandingUpdated(updated);
      setMessage('تم حفظ إعدادات هوية المكتب وتطبيقها في الواجهة والتقارير بنجاح');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setError('تعذر حفظ إعدادات هوية المكتب');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack-md" onSubmit={handleSubmit}>
      {message && (
        <div className="alert alert-success">
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-danger">
          <span>{error}</span>
        </div>
      )}

      <div className="branding-logo-row">
        <div className="branding-logo-preview">
          <OfficeLogo logoDataUrl={form.logoDataUrl} officeName={form.officeName} size={64} />
        </div>
        <div className="stack-sm" style={{ flex: 1 }}>
          <label htmlFor="branding-logo-input">شعار المكتب (اختياري — PNG / JPG / SVG)</label>
          <div className="row-actions">
            <input
              id="branding-logo-input"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleLogoUpload}
            />
            {form.logoDataUrl && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: '' }))}
              >
                استعادة شعار الميزان الافتراضي
              </button>
            )}
          </div>
          {fieldErrors.logoDataUrl && <small className="field-error">{fieldErrors.logoDataUrl}</small>}
        </div>
      </div>

      <div className="form-grid-2">
        <div className="form-group">
          <label htmlFor="branding-office-name">اسم المكتب الكامل (العنوان الرئيسي) *</label>
          <input
            id="branding-office-name"
            type="text"
            value={form.officeName}
            onChange={(e) => setForm((prev) => ({ ...prev, officeName: e.target.value }))}
            required
          />
          {fieldErrors.officeName && <small className="field-error">{fieldErrors.officeName}</small>}
        </div>

        <div className="form-group">
          <label htmlFor="branding-counselor-name">اسم المستشار / المدير المسؤول *</label>
          <input
            id="branding-counselor-name"
            type="text"
            value={form.counselorName}
            onChange={(e) => setForm((prev) => ({ ...prev, counselorName: e.target.value }))}
            required
          />
          {fieldErrors.counselorName && <small className="field-error">{fieldErrors.counselorName}</small>}
        </div>

        <div className="form-group">
          <label htmlFor="branding-subtitle">الوصف الفرعي / التخصص</label>
          <input
            id="branding-subtitle"
            type="text"
            value={form.subtitle}
            onChange={(e) => setForm((prev) => ({ ...prev, subtitle: e.target.value }))}
          />
        </div>

        <div className="form-group">
          <label htmlFor="branding-phone">هاتف المكتب</label>
          <input
            id="branding-phone"
            type="text"
            dir="ltr"
            value={form.phone}
            onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
          />
        </div>

        <div className="form-group form-span-2">
          <label htmlFor="branding-address">عنوان المكتب (يظهر في ترويسة التقارير)</label>
          <input
            id="branding-address"
            type="text"
            value={form.address}
            onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
          />
        </div>

        <div className="form-group form-span-2">
          <label>ثيم وألوان التطبيق الافتراضية للمكتب</label>
          <div className="theme-swatch-grid">
            {APP_THEMES.map((theme) => {
              const selected = form.themeId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  className={`theme-swatch-card ${selected ? 'active' : ''}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setForm((prev) => ({ ...prev, themeId: theme.id }));
                    document.documentElement.setAttribute('data-theme', theme.id);
                    document.body.setAttribute('data-theme', theme.id);
                    onPreviewTheme?.(theme.id);
                  }}
                >
                  <span className="theme-swatch-dots" aria-hidden="true">
                    <span className="theme-swatch-dot" style={{ background: theme.previewPrimary }} />
                    <span className="theme-swatch-dot" style={{ background: theme.previewAccent }} />
                    <span className="theme-swatch-dot" style={{ background: theme.previewBg }} />
                  </span>
                  <span className="theme-swatch-meta">
                    <span className="theme-swatch-name">{theme.name}</span>
                    <span className="theme-swatch-desc">{theme.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="row-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'جاري حفظ الهوية...' : 'حفظ هوية المكتب'}
        </button>
      </div>
    </form>
  );
}

