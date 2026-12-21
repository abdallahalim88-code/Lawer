import { useState, type FormEvent } from 'react';
import {
  DEVELOPER_CREDIT,
  PRODUCT_SUBTITLE,
  type DemoUser,
  type LicenseReason,
  type LicenseStatus,
  type OfficeBranding
} from '@shared/types';
import { ApiError, api } from '../services/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { SanadLogo } from '../components/SanadLogo';

interface ActivationPageProps {
  branding?: OfficeBranding;
  licenseStatus: LicenseStatus;
  onActivated: (status: LicenseStatus) => void;
  onMaintenanceLogin: (user: DemoUser) => void;
}

const REASON_MESSAGES: Record<LicenseReason, string> = {
  valid: 'الترخيص ساري ومفعل',
  unlicensed: 'لم يتم تفعيل هذا الجهاز بعد — يرجى إدخال مفتاح الترخيص (Serial Key)',
  expired: 'انتهت صلاحية ترخيص النظام — يرجى إدخال مفتاح تجديد ساري',
  machine_mismatch: 'مفتاح الترخيص المسجل لا يطابق كود هذا الجهاز',
  invalid: 'التوقيع الرقمي لمفتاح الترخيص غير صالح أو تالف',
  clock_tampered: 'تم رصد تلاعب أو إرجاع لتاريخ وساعة الجهاز — يرجى ضبط الوقت الصحيح أو الاتصال بالإنترنت للتحقق',
  offline_grace_exceeded: 'تم إيقاف النظام مؤقتاً لتجاوز المدة المسموح بها بدون إنترنت — يرجى توصيل الإنترنت للتحقق من الاشتراك',
  revoked_remote: 'تم إيقاف هذا الاشتراك مؤقتاً من لوحة المطور — يرجى التواصل مع الدعم الفني'
};

export default function ActivationPage({
  licenseStatus,
  onActivated,
  onMaintenanceLogin
}: ActivationPageProps) {
  const [serialKey, setSerialKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [activating, setActivating] = useState(false);
  const [checkingOnline, setCheckingOnline] = useState(false);
  const [onlineMessage, setOnlineMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showMaintLogin, setShowMaintLogin] = useState(false);
  const [maintUser, setMaintUser] = useState('');
  const [maintPass, setMaintPass] = useState('');
  const [maintLoading, setMaintLoading] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);

  async function handleCopyMachineId() {
    const ok = await copyTextToClipboard(licenseStatus.machineId);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleCheckOnline() {
    setCheckingOnline(true);
    setError(null);
    setOnlineMessage(null);
    try {
      const res = await api.license.checkOnline();
      if (res.license?.valid) {
        onActivated(res.license);
      } else {
        setOnlineMessage(res.message || 'لم يتم تفعيل الاشتراك بعد.');
        if (res.license) {
          onActivated(res.license);
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر الاتصال بخادم التحقق حالياً');
    } finally {
      setCheckingOnline(false);
    }
  }

  async function handleActivate(e: FormEvent) {
    e.preventDefault();
    if (!serialKey.trim()) {
      setError('يرجى لصق مفتاح الترخيص (Serial Key)');
      return;
    }
    setActivating(true);
    setError(null);
    try {
      const next = await api.license.activate(serialKey.trim());
      onActivated(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تفعيل الترخيص');
    } finally {
      setActivating(false);
    }
  }

  async function handleMaintLogin(e: FormEvent) {
    e.preventDefault();
    if (!maintUser.trim() || !maintPass) {
      setMaintError('يرجى إدخال بيانات حساب الصيانة');
      return;
    }
    setMaintLoading(true);
    setMaintError(null);
    try {
      const res = await api.auth.login({ username: maintUser.trim(), password: maintPass });
      if (res.user.role !== 'maintenance') {
        await api.auth.logout().catch(() => undefined);
        setMaintError('هذا الدخول مخصص لحساب مهندس الصيانة فقط — يرجى تفعيل الترخيص أولاً');
        return;
      }
      onMaintenanceLogin(res.user);
    } catch (err) {
      setMaintError(err instanceof ApiError ? err.message : 'تعذر تسجيل الدخول');
    } finally {
      setMaintLoading(false);
    }
  }

  return (
    <main className="login-page" dir="rtl">
      <div className="login-card activation-card">
        <div className="login-header">
          <SanadLogo size={80} showText />
          <h1 className="login-office-title" style={{ marginTop: 10 }}>
            تفعيل رخصة التشغيل التجاري
          </h1>
          <p className="login-subtitle">{PRODUCT_SUBTITLE}</p>
        </div>

        <div className={`alert ${licenseStatus.reason === 'unlicensed' ? 'alert-warning' : 'alert-danger'}`} style={{ marginBottom: 14 }}>
          <span>{REASON_MESSAGES[licenseStatus.reason]}</span>
        </div>

        {licenseStatus.expiresAt && (
          <p className="muted-caption" style={{ textAlign: 'center', marginBottom: 12 }}>
            تاريخ الانتهاء المسجل: <strong>{licenseStatus.expiresAt}</strong>
          </p>
        )}

        <div className="machine-id-box">
          <span className="machine-id-label">كود الجهاز الفريد (Machine ID) — أرسله للمورد لاستخراج السيريال:</span>
          <div className="machine-id-row">
            <code className="machine-id-code" dir="ltr" data-testid="machine-id-code">
              {licenseStatus.machineId}
            </code>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyMachineId}>
              {copied ? 'تم النسخ ✓' : 'نسخ الكود'}
            </button>
          </div>
        </div>

        {(licenseStatus.onlineCheckUrl ||
          licenseStatus.reason === 'offline_grace_exceeded' ||
          licenseStatus.reason === 'revoked_remote' ||
          licenseStatus.reason === 'clock_tampered') && (
          <div style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              className="btn btn-accent"
              disabled={checkingOnline}
              onClick={handleCheckOnline}
              style={{ width: '100%' }}
            >
              {checkingOnline
                ? 'جارٍ التحقق من الاشتراك عبر الإنترنت...'
                : 'إعادة التحقق من الاشتراك عبر الإنترنت الآن'}
            </button>
            {onlineMessage && (
              <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                <span>{onlineMessage}</span>
              </div>
            )}
          </div>
        )}

        <form className="login-form" onSubmit={handleActivate}>
          {error && (
            <div className="alert alert-danger">
              <span>{error}</span>
            </div>
          )}

          <div className="form-group">
            <label htmlFor="activation-serial">مفتاح الترخيص (Serial Key)</label>
            <textarea
              id="activation-serial"
              dir="ltr"
              rows={3}
              value={serialKey}
              onChange={(e) => setSerialKey(e.target.value)}
              placeholder="ELG1.xxxx.yyyy"
              style={{ fontFamily: 'monospace', fontSize: '0.88rem' }}
            />
          </div>

          <button type="submit" className="btn btn-primary login-submit-btn" disabled={activating}>
            {activating ? 'جاري التحقق من التوقيع الرقمي...' : 'تفعيل النظام'}
          </button>
        </form>

        <div className="activation-maint-box">
          <button
            type="button"
            className="btn-link-subtle"
            onClick={() => {
              setShowMaintLogin((prev) => !prev);
              setMaintError(null);
            }}
          >
            {showMaintLogin ? 'إخفاء دخول الصيانة' : 'دخول مهندس الصيانة والدعم الفني'}
          </button>

          {showMaintLogin && (
            <form className="login-form maint-inline-form" onSubmit={handleMaintLogin}>
              {maintError && (
                <div className="alert alert-danger">
                  <span>{maintError}</span>
                </div>
              )}
              <div className="form-group">
                <label htmlFor="maint-username">اسم مستخدم الصيانة</label>
                <input
                  id="maint-username"
                  type="text"
                  dir="ltr"
                  value={maintUser}
                  onChange={(e) => setMaintUser(e.target.value)}
                  placeholder="أدخل اسم مستخدم الصيانة"
                />
              </div>
              <div className="form-group">
                <label htmlFor="maint-password">كلمة مرور الصيانة</label>
                <input
                  id="maint-password"
                  type="password"
                  value={maintPass}
                  onChange={(e) => setMaintPass(e.target.value)}
                  placeholder="أدخل كلمة مرور الصيانة"
                />
              </div>
              <button type="submit" className="btn btn-secondary" disabled={maintLoading}>
                {maintLoading ? 'جاري الدخول...' : 'فتح لوحة الصيانة'}
              </button>
            </form>
          )}
        </div>

        <div className="sanad-developer-footer">{DEVELOPER_CREDIT}</div>
      </div>
    </main>
  );
}
