import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  DEFAULT_OFFICE_BRANDING,
  DEVELOPER_CREDIT,
  PRODUCT_SUBTITLE,
  type DemoUser,
  type OfficeBranding
} from '@shared/types';
import { validateFirstTimeSetupInput } from '@shared/validation';
import { ApiError, api } from '../services/api';
import { OfficeLogo } from '../components/OfficeLogo';
import { SanadLogo } from '../components/SanadLogo';

interface SetupWizardPageProps {
  onSetupCompleted: (branding: OfficeBranding, adminUser: DemoUser) => void;
}

export default function SetupWizardPage({ onSetupCompleted }: SetupWizardPageProps) {
  const [officeName, setOfficeName] = useState('');
  const [counselorName, setCounselorName] = useState('');
  const [subtitle, setSubtitle] = useState(DEFAULT_OFFICE_BRANDING.subtitle);
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');

  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminEmail, setAdminEmail] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 650_000) {
      setServerError('حجم صورة الشعار كبير جداً (الحد الأقصى 650 كيلوبايت)');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (reader.result.length > 900_000) {
          setServerError('حجم صورة الشعار بعد الترميز يتجاوز الحد المسموح (650 كيلوبايت)');
          e.target.value = '';
          return;
        }
        setServerError(null);
        setLogoDataUrl(reader.result);
      }
    };
    reader.onerror = () => {
      setServerError('تعذر قراءة ملف الصورة المختار');
      e.target.value = '';
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setServerError(null);

    if (adminPassword !== confirmPassword) {
      setErrors({ confirmPassword: 'تأكيد كلمة المرور غير متطابق' });
      return;
    }

    const payload = {
      officeName: officeName.trim(),
      counselorName: counselorName.trim(),
      subtitle: subtitle.trim(),
      logoDataUrl,
      address: address.trim(),
      phone: phone.trim(),
      adminFullName: counselorName.trim(),
      adminUsername: adminUsername.trim(),
      adminPassword,
      adminEmail: adminEmail.trim()
    };

    const validation = validateFirstTimeSetupInput(payload);
    if (!validation.valid) {
      setErrors(validation.errors);
      setServerError('يرجى استكمال الحقول المطلوبة لإعداد المكتب');
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const res = await api.license.setup(payload);
      onSetupCompleted(res.branding, res.user);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      setServerError(err instanceof ApiError ? err.message : 'تعذر حفظ إعدادات المكتب الأولية');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="login-page" dir="rtl">
      <div className="login-card setup-wizard-card">
        <div className="login-header">
          <SanadLogo size={72} showText />
          <h1 className="login-office-title" style={{ marginTop: 10 }}>
            معالج الإعداد الأولي للمكتب الجديد
          </h1>
          <p className="login-subtitle">{PRODUCT_SUBTITLE}</p>
        </div>

        {serverError && (
          <div className="alert alert-danger" style={{ marginBottom: 14 }} role="alert">
            <span>{serverError}</span>
          </div>
        )}

        <form className="stack-md" onSubmit={handleSubmit} noValidate>
          <div className="branding-logo-row">
            <div className="branding-logo-preview">
              <OfficeLogo logoDataUrl={logoDataUrl} officeName={officeName} size={62} />
            </div>
            <div className="stack-sm" style={{ flex: 1 }}>
              <label htmlFor="setup-logo-input">رفع لوجو المكتب الخاص بالعميل (اختياري)</label>
              <div className="row-actions">
                <input
                  id="setup-logo-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoUpload}
                />
                {logoDataUrl && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setLogoDataUrl('')}
                  >
                    إزالة الشعار
                  </button>
                )}
              </div>
              {errors.logoDataUrl && <small className="field-error">{errors.logoDataUrl}</small>}
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label htmlFor="setup-office-name">اسم المكتب الكامل *</label>
              <input
                id="setup-office-name"
                type="text"
                value={officeName}
                onChange={(e) => setOfficeName(e.target.value)}
                placeholder="مثال: مكتب الأستاذ ... للمحاماة والتحكيم"
                required
              />
              {errors.officeName && <small className="field-error">{errors.officeName}</small>}
            </div>

            <div className="form-group">
              <label htmlFor="setup-counselor-name">اسم المستشار / المدير المسؤول *</label>
              <input
                id="setup-counselor-name"
                type="text"
                value={counselorName}
                onChange={(e) => setCounselorName(e.target.value)}
                placeholder="مثال: المستشار ..."
                required
              />
              {errors.counselorName && <small className="field-error">{errors.counselorName}</small>}
            </div>

            <div className="form-group">
              <label htmlFor="setup-address">عنوان المكتب</label>
              <input
                id="setup-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="المدينة — الشارع — رقم المكتب"
              />
            </div>

            <div className="form-group">
              <label htmlFor="setup-phone">أرقام الهواتف</label>
              <input
                id="setup-phone"
                type="text"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01000000000"
              />
            </div>

            <div className="form-group form-span-2">
              <label htmlFor="setup-subtitle">التخصص / الوصف الفرعي</label>
              <input
                id="setup-subtitle"
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </div>
          </div>

          <div className="muted-box stack-sm">
            <strong>بيانات حساب مدير المكتب (Admin)</strong>
            <div className="form-grid-2">
              <div className="form-group">
                <label htmlFor="setup-admin-username">اسم المستخدم للمدير *</label>
                <input
                  id="setup-admin-username"
                  type="text"
                  dir="ltr"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder="admin"
                  required
                />
                {errors.adminUsername && <small className="field-error">{errors.adminUsername}</small>}
              </div>

              <div className="form-group">
                <label htmlFor="setup-admin-email">البريد الإلكتروني (اختياري)</label>
                <input
                  id="setup-admin-email"
                  type="email"
                  dir="ltr"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@office-law.local"
                />
                {errors.adminEmail && <small className="field-error">{errors.adminEmail}</small>}
              </div>

              <div className="form-group">
                <label htmlFor="setup-admin-password">كلمة المرور *</label>
                <input
                  id="setup-admin-password"
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="6 أحرف على الأقل"
                  required
                />
                {errors.adminPassword && <small className="field-error">{errors.adminPassword}</small>}
              </div>

              <div className="form-group">
                <label htmlFor="setup-admin-confirm">تأكيد كلمة المرور *</label>
                <input
                  id="setup-admin-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="أعد إدخال كلمة المرور"
                  required
                />
                {errors.confirmPassword && <small className="field-error">{errors.confirmPassword}</small>}
              </div>
            </div>
          </div>

          <button type="submit" className="btn btn-primary login-submit-btn" disabled={saving}>
            {saving ? 'جارٍ حفظ بيانات المكتب وتجهيز الحساب...' : 'حفظ الإعدادات وبدء استخدام سند سيستم'}
          </button>
        </form>

        <div className="sanad-developer-footer">{DEVELOPER_CREDIT}</div>
      </div>
    </main>
  );
}

