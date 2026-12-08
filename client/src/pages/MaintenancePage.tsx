import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { DbHealthReport, DemoUser, LicenseStatus, OfficeBranding } from '@shared/types';
import { ApiError, api } from '../services/api';
import BrandingEditorSection from '../components/BrandingEditorSection';

interface MaintenancePageProps {
  currentUser: DemoUser;
  branding: OfficeBranding;
  licenseStatus: LicenseStatus | null;
  onBrandingUpdated: (next: OfficeBranding) => void;
  onLicenseUpdated: (next: LicenseStatus) => void;
}

const TABLE_LABELS: Record<string, string> = {
  clients: 'العملاء',
  cases: 'القضايا',
  hearings: 'الجلسات',
  powers_of_attorney: 'التوكيلات',
  admin_works: 'الأعمال الإدارية',
  account_entries: 'قيود الحسابات',
  tasks: 'المهام والتنبيهات',
  documents: 'المستندات الرقمية',
  archive_folders: 'مجلدات الأرشيف',
  users: 'المستخدمون'
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export default function MaintenancePage({
  currentUser,
  branding,
  licenseStatus,
  onBrandingUpdated,
  onLicenseUpdated
}: MaintenancePageProps) {
  const [serialKey, setSerialKey] = useState('');
  const [licLoading, setLicLoading] = useState(false);
  const [licMessage, setLicMessage] = useState<string | null>(null);
  const [licError, setLicError] = useState<string | null>(null);

  const [health, setHealth] = useState<DbHealthReport | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (currentUser.role === 'maintenance') {
      void loadHealth();
    }
  }, [currentUser.role]);

  if (currentUser.role !== 'maintenance') {
    return (
      <div className="alert alert-danger">
        <span>هذه الصفحة مخصصة لحساب مهندس الصيانة المخفي فقط.</span>
      </div>
    );
  }

  async function loadHealth() {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const report = await api.maintenance.dbHealth();
      setHealth(report);
    } catch (err) {
      setHealthError(err instanceof ApiError ? err.message : 'تعذر فحص قاعدة البيانات');
    } finally {
      setHealthLoading(false);
    }
  }

  async function handleActivate(e: FormEvent) {
    e.preventDefault();
    if (!serialKey.trim()) {
      setLicError('يرجى إدخال مفتاح الترخيص');
      return;
    }
    setLicLoading(true);
    setLicMessage(null);
    setLicError(null);
    try {
      const next = await api.license.activate(serialKey.trim());
      onLicenseUpdated(next);
      setSerialKey('');
      const expText = next.expiresAt === '9999-12-31' ? 'مدى الحياة' : (next.expiresAt ?? 'مدى الحياة');
      setLicMessage(`تم تفعيل / تجديد باقة (${next.plan || 'PRO'}) بنجاح — الصلاحية حتى ${expText}`);
    } catch (err) {
      setLicError(err instanceof ApiError ? err.message : 'تعذر تفعيل الترخيص');
    } finally {
      setLicLoading(false);
    }
  }

  async function handleRevoke() {
    setLicLoading(true);
    setLicMessage(null);
    setLicError(null);
    try {
      const next = await api.license.revoke();
      onLicenseUpdated(next);
      setLicMessage('تم سحب الترخيص مؤقتاً — سيُطلب من المستخدمين التفعيل عند الدخول');
    } catch (err) {
      setLicError(err instanceof ApiError ? err.message : 'تعذر سحب الترخيص');
    } finally {
      setLicLoading(false);
    }
  }

  async function handleExportBackup() {
    setBackupMessage(null);
    setBackupError(null);
    try {
      const filename = await api.downloadBackup();
      setBackupMessage(`تم تصدير النسخة الاحتياطية بنجاح: ${filename}`);
    } catch (err) {
      setBackupError(err instanceof ApiError ? err.message : 'تعذر تصدير النسخة الاحتياطية');
    }
  }

  async function handleRestoreFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!window.confirm(`هل أنت متأكد من استعادة النسخة الاحتياطية (${file.name})؟ سيتم استبدال بيانات المكتب الحالية بمحتوى الملف.`)) {
      return;
    }

    setRestoring(true);
    setBackupMessage(null);
    setBackupError(null);
    try {
      const buf = await file.arrayBuffer();
      const base64Data = arrayBufferToBase64(buf);
      const res = await api.maintenance.restore(base64Data);
      setHealth(res.health);
      setBackupMessage(res.message);
      const [freshBrand, freshLic] = await Promise.all([api.branding.get(), api.license.status()]);
      onBrandingUpdated(freshBrand);
      onLicenseUpdated(freshLic);
    } catch (err) {
      setBackupError(err instanceof ApiError ? err.message : 'تعذر استيراد النسخة الاحتياطية');
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h2>لوحة مهندس الصيانة والدعم الفني (حساب مخفي)</h2>
          <p className="muted-caption">
            إدارة الترخيص والتجديد، هوية المكتب (White-Label)، فحص سلامة SQLite، وتصدير/استيراد النسخ الاحتياطية.
          </p>
        </div>
        <span className="badge badge-open">حساب الصيانة المخفي: {currentUser.username}</span>
      </div>

      {/* 1. License Management */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">إدارة الترخيص والتجديد (Hardware ID &amp; Serial Key)</h3>
          <span className={`badge ${licenseStatus?.valid ? 'badge-open' : 'badge-closed'}`}>
            {licenseStatus?.valid ? 'الترخيص ساري ومفعل' : 'غير مفعل / منتهي'}
          </span>
        </div>
        <div className="card-body">

        <div className="stats-grid" style={{ marginBottom: 16 }}>
          <div className="stat-card">
            <span className="stat-label">كود الجهاز الفريد (Machine ID)</span>
            <strong dir="ltr" style={{ fontSize: '1.05rem', fontFamily: 'monospace' }}>
              {licenseStatus?.machineId ?? '—'}
            </strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">الباقة / الحالة</span>
            <strong>{(licenseStatus?.plan || (licenseStatus?.valid ? 'PRO' : licenseStatus?.reason ?? 'unlicensed')).toUpperCase()}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">تاريخ الانتهاء</span>
            <strong dir="ltr">
              {licenseStatus?.expiresAt === '9999-12-31' ? 'مدى الحياة (Lifetime)' : (licenseStatus?.expiresAt ?? '—')}
            </strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">الأيام المتبقية</span>
            <strong>
              {licenseStatus?.daysRemaining === null || licenseStatus?.daysRemaining === undefined
                ? 'مدى الحياة / غير محدد'
                : `${licenseStatus.daysRemaining} يوم`}
            </strong>
          </div>
        </div>

        {licMessage && (
          <div className="alert alert-success" style={{ marginBottom: 12 }}>
            <span>{licMessage}</span>
          </div>
        )}
        {licError && (
          <div className="alert alert-danger" style={{ marginBottom: 12 }}>
            <span>{licError}</span>
          </div>
        )}

        <form className="stack-md" onSubmit={handleActivate}>
          <div className="form-group">
            <label htmlFor="maint-serial-input">تفعيل أو تجديد مفتاح الترخيص (Serial Key)</label>
            <textarea
              id="maint-serial-input"
              dir="ltr"
              rows={2}
              value={serialKey}
              onChange={(e) => setSerialKey(e.target.value)}
              placeholder="ELG1...."
              style={{ fontFamily: 'monospace' }}
            />
          </div>
          <div className="row-actions">
            <button type="submit" className="btn btn-primary" disabled={licLoading}>
              {licLoading ? 'جاري التفعيل...' : 'تطبيق مفتاح الترخيص'}
            </button>
            {licenseStatus?.valid && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleRevoke}
                disabled={licLoading}
              >
                إلغاء / تعليق الترخيص مؤقتاً
              </button>
            )}
          </div>
        </form>

        <div className="muted-box" style={{ marginTop: 14 }}>
          <small>
            لتوليد سيريال جديد لهذا الجهاز من جهاز المورد:
            <code dir="ltr" style={{ display: 'block', marginTop: 6 }}>
              node scripts/keygen.ts --machine {licenseStatus?.machineId ?? 'XXXX-XXXX-XXXX-XXXX'} --days 365
            </code>
          </small>
        </div>
        </div>
      </section>

      {/* 2. White-Label Branding */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">هوية المكتب التجارية (White-Label Branding)</h3>
        </div>
        <div className="card-body">
          <BrandingEditorSection branding={branding} onBrandingUpdated={onBrandingUpdated} />
        </div>
      </section>

      {/* 3. SQLite Integrity & Health Check */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">فحص سلامة قاعدة البيانات (SQLite Integrity Check)</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadHealth} disabled={healthLoading}>
            {healthLoading ? 'جاري الفحص...' : 'إعادة الفحص الآن'}
          </button>
        </div>
        <div className="card-body">

        {healthError && (
          <div className="alert alert-danger" style={{ marginBottom: 12 }}>
            <span>{healthError}</span>
          </div>
        )}

        {health && (
          <div className="stack-md">
            <div className="row-actions" style={{ flexWrap: 'wrap', gap: 12 }}>
              <span className={`badge ${health.integrityOk ? 'badge-open' : 'badge-closed'}`}>
                سلامة القاعدة: {health.integrityOk ? 'سليمة 100% (OK)' : health.integrityMessage}
              </span>
              <span className="badge badge-pending">مخالفات المفاتيح الخارجية: {health.foreignKeyViolations}</span>
              <span className="badge badge-pending">
                الحجم: {(health.dbSizeBytes / 1024).toFixed(1)} KB
              </span>
              <span className="badge badge-pending">إصدار SQLite: {health.sqliteVersion}</span>
              <span className="muted-caption">آخر فحص: {health.checkedAt}</span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>الجدول</th>
                    <th>عدد السجلات</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(health.tableCounts).map(([table, count]) => (
                    <tr key={table}>
                      <td>{TABLE_LABELS[table] ?? table}</td>
                      <td>
                        <strong>{count}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
      </section>

      {/* 4. Backup Export & Import/Restore */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">النسخ الاحتياطي واستعادة قاعدة البيانات</h3>
        </div>
        <div className="card-body">

        {backupMessage && (
          <div className="alert alert-success" style={{ marginBottom: 12 }}>
            <span>{backupMessage}</span>
          </div>
        )}
        {backupError && (
          <div className="alert alert-danger" style={{ marginBottom: 12 }}>
            <span>{backupError}</span>
          </div>
        )}

        <div className="form-grid-2">
          <div className="muted-box stack-sm">
            <strong>تصدير نسخة احتياطية كاملة (.sqlite)</strong>
            <p className="muted-caption">إنشاء نسخة متماسكة عبر VACUUM INTO وتحميلها مباشرة.</p>
            <button type="button" className="btn btn-primary" onClick={handleExportBackup}>
              تحميل نسخة احتياطية الآن
            </button>
          </div>

          <div className="muted-box stack-sm">
            <strong>استيراد / استعادة من ملف (.sqlite)</strong>
            <p className="muted-caption">يتم فحص سلامة الملف تلقائياً قبل استبدال الجداول، مع الحفاظ على جلسة الصيانة.</p>
            <label className="btn btn-secondary" style={{ textAlign: 'center', cursor: 'pointer' }}>
              {restoring ? 'جاري الاستيراد والفحص...' : 'اختيار ملف .sqlite للاستعادة'}
              <input
                type="file"
                accept=".sqlite,.db"
                onChange={handleRestoreFile}
                disabled={restoring}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>
        </div>
      </section>
    </div>
  );
}
