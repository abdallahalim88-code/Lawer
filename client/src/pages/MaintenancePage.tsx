import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Pencil,
  Plus,
  Power,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  UserX
} from 'lucide-react';
import {
  EMPTY_USER_PERMISSIONS,
  FULL_USER_PERMISSIONS,
  LOOKUP_TERM_CATEGORIES,
  LOOKUP_TERM_CATEGORY_LABELS,
  resolveUserPermissions,
  USER_PERMISSION_KEYS,
  USER_PERMISSION_LABELS,
  USER_ROLE_LABELS,
  type AppThemeId,
  type DbHealthReport,
  type DemoUser,
  type LicenseStatus,
  type LookupTerm,
  type LookupTermCategory,
  type OfficeBranding,
  type UserPermissionKey,
  type UserPermissions,
  type UserRole
} from '@shared/types';
import { validateDemoUserInput, type DemoUserInput } from '@shared/validation';
import { ApiError, api } from '../services/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { BackupListSection } from '../components/BackupListSection';
import BrandingEditorSection from '../components/BrandingEditorSection';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, RoleBadge } from '../components/UiPrimitives';

interface MaintenancePageProps {
  currentUser: DemoUser;
  branding: OfficeBranding;
  licenseStatus: LicenseStatus | null;
  onBrandingUpdated: (next: OfficeBranding) => void;
  onPreviewTheme?: (themeId: AppThemeId) => void;
  onLicenseUpdated: (next: LicenseStatus) => void;
}

type MaintenanceSectionTab = 'all' | 'users' | 'license' | 'database' | 'terms' | 'reset';

interface MaintUserFormState extends DemoUserInput {
  isActive: boolean;
  permissions: UserPermissions;
}

function emptyMaintUserForm(): MaintUserFormState {
  return {
    username: '',
    password: '',
    fullName: '',
    email: '',
    phone: '',
    role: 'admin',
    specialty: '',
    isActive: true,
    permissions: { ...FULL_USER_PERMISSIONS }
  };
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
  onPreviewTheme,
  onLicenseUpdated
}: MaintenancePageProps) {
  const [activeSection, setActiveSection] = useState<MaintenanceSectionTab>('all');

  // License state
  const [serialKey, setSerialKey] = useState('');
  const [licLoading, setLicLoading] = useState(false);
  const [licMessage, setLicMessage] = useState<string | null>(null);
  const [licError, setLicError] = useState<string | null>(null);
  const [copiedMachineId, setCopiedMachineId] = useState(false);

  // Users Super-Admin Management state
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userMessage, setUserMessage] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<DemoUser | null>(null);
  const [userForm, setUserForm] = useState<MaintUserFormState>(emptyMaintUserForm());
  const [userFieldErrors, setUserFieldErrors] = useState<Record<string, string>>({});
  const [userSaving, setUserSaving] = useState(false);
  const [deletingUser, setDeletingUser] = useState<DemoUser | null>(null);
  const [deletingUserBusy, setDeletingUserBusy] = useState(false);

  // DB Health & Backup state
  const [health, setHealth] = useState<DbHealthReport | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  // Developer Custom Terms Manager
  const { terms, refreshTerms, setTermsDirect } = useLookupTerms();
  const [termCategory, setTermCategory] = useState<LookupTermCategory>('case_types');
  const [newTermLabel, setNewTermLabel] = useState('');
  const [newTermAppealDays, setNewTermAppealDays] = useState('40');
  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editTermLabel, setEditTermLabel] = useState('');
  const [editTermAppealDays, setEditTermAppealDays] = useState('40');
  const [termSaving, setTermSaving] = useState(false);
  const [termMessage, setTermMessage] = useState<string | null>(null);
  const [termError, setTermError] = useState<string | null>(null);

  // Exclusive Maintenance Data Clearing & Factory Reset
  const [clearDataConfirmOpen, setClearDataConfirmOpen] = useState(false);
  const [clearingBusinessData, setClearingBusinessData] = useState(false);
  const [keepTermsOnReset, setKeepTermsOnReset] = useState(true);
  const [factoryResetting, setFactoryResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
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
  }, []);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setUserError(null);
    try {
      const list = await api.users.list();
      setUsers(list);
    } catch (err) {
      setUserError(err instanceof ApiError ? err.message : 'تعذر تحميل حسابات المستخدمين');
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser.role === 'maintenance') {
      void loadHealth();
      void loadUsers();
    }
  }, [currentUser.role, loadHealth, loadUsers]);

  if (currentUser.role !== 'maintenance') {
    return (
      <div className="alert alert-danger">
        <span>هذه الصفحة مخصصة لحساب مهندس الصيانة المخفي فقط.</span>
      </div>
    );
  }

  async function handleCopyMachineId() {
    if (!licenseStatus?.machineId) return;
    const copied = await copyTextToClipboard(licenseStatus.machineId);
    if (copied) {
      setCopiedMachineId(true);
      window.setTimeout(() => setCopiedMachineId(false), 2000);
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

  // Super-Admin User Management handlers
  function openCreateUserModal() {
    setEditingUser(null);
    setUserForm(emptyMaintUserForm());
    setUserFieldErrors({});
    setUserMessage(null);
    setUserError(null);
    setUserModalOpen(true);
  }

  function openEditUserModal(u: DemoUser) {
    setEditingUser(u);
    setUserForm({
      username: u.username,
      password: '',
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      role: u.role,
      specialty: u.specialty,
      isActive: u.isActive,
      permissions: resolveUserPermissions(u.role, u.permissions)
    });
    setUserFieldErrors({});
    setUserMessage(null);
    setUserError(null);
    setUserModalOpen(true);
  }

  function toggleUserPermission(key: UserPermissionKey) {
    setUserForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions[key]
      }
    }));
  }

  async function handleSaveUser(e: FormEvent) {
    e.preventDefault();
    setUserMessage(null);
    setUserError(null);
    const validation = validateDemoUserInput(userForm, {
      requireCredentials: true,
      requirePassword: !editingUser
    });
    if (!validation.valid) {
      setUserFieldErrors(validation.errors);
      return;
    }

    setUserSaving(true);
    try {
      if (editingUser) {
        const updated = await api.users.update(editingUser.id, userForm);
        setUserMessage(`تم تحديث حساب "${updated.fullName}" بنجاح.`);
      } else {
        const created = await api.users.create(userForm);
        setUserMessage(`تم إنشاء حساب "${created.fullName}" (${USER_ROLE_LABELS[created.role]}) بنجاح.`);
      }
      setUserModalOpen(false);
      await Promise.all([loadUsers(), loadHealth()]);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setUserFieldErrors(err.fieldErrors);
      }
      setUserError(err instanceof ApiError ? err.message : 'تعذر حفظ بيانات المستخدم');
    } finally {
      setUserSaving(false);
    }
  }

  async function handleToggleUserActive(u: DemoUser) {
    const nextActive = !u.isActive;
    setTogglingUserId(u.id);
    setUserMessage(null);
    setUserError(null);
    try {
      const updated = await api.maintenance.toggleUserActive(u.id, nextActive);
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setUserMessage(
        updated.isActive
          ? `تم تفعيل حساب "${updated.fullName}" بنجاح ويمكنه تسجيل الدخول الآن.`
          : `تم إيقاف حساب "${updated.fullName}" وإنهاء جلساته النشطة فوراً.`
      );
    } catch (err) {
      setUserError(err instanceof ApiError ? err.message : 'تعذر تغيير حالة الحساب');
    } finally {
      setTogglingUserId(null);
    }
  }

  async function handleConfirmDeleteUser() {
    if (!deletingUser) return;
    setDeletingUserBusy(true);
    setUserMessage(null);
    setUserError(null);
    try {
      await api.users.delete(deletingUser.id);
      const deletedName = deletingUser.fullName;
      setDeletingUser(null);
      setUserMessage(`تم حذف المستخدم "${deletedName}" نهائياً من النظام.`);
      await Promise.all([loadUsers(), loadHealth()]);
    } catch (err) {
      setUserError(err instanceof ApiError ? err.message : 'تعذر حذف المستخدم');
      setDeletingUser(null);
    } finally {
      setDeletingUserBusy(false);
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
      await Promise.all([refreshTerms(), loadUsers()]);
    } catch (err) {
      setBackupError(err instanceof ApiError ? err.message : 'تعذر استيراد النسخة الاحتياطية');
    } finally {
      setRestoring(false);
    }
  }

  async function handleAddTerm(e: FormEvent) {
    e.preventDefault();
    setTermMessage(null);
    setTermError(null);
    const label = newTermLabel.trim();
    if (!label) {
      setTermError('يرجى إدخال نص المصطلح قبل الإضافة');
      return;
    }

    const appealDays =
      termCategory === 'litigation_degrees' ? Number(newTermAppealDays || '40') : null;

    setTermSaving(true);
    try {
      await api.maintenance.createTerm({ category: termCategory, label, appealDays });
      await refreshTerms();
      setNewTermLabel('');
      setTermMessage(`تمت إضافة "${label}" إلى قائمة ${LOOKUP_TERM_CATEGORY_LABELS[termCategory]} بنجاح.`);
    } catch (err) {
      setTermError(err instanceof ApiError ? err.message : 'تعذر إضافة المصطلح');
    } finally {
      setTermSaving(false);
    }
  }

  function startEditTerm(item: LookupTerm) {
    setEditingTermId(item.id);
    setEditTermLabel(item.label);
    setEditTermAppealDays(item.appealDays !== null ? String(item.appealDays) : '40');
    setTermMessage(null);
    setTermError(null);
  }

  async function handleSaveTerm(item: LookupTerm) {
    setTermMessage(null);
    setTermError(null);
    const label = editTermLabel.trim();
    if (!label) {
      setTermError('نص المصطلح لا يمكن أن يكون فارغًا');
      return;
    }
    const appealDays =
      item.category === 'litigation_degrees' ? Number(editTermAppealDays || '40') : null;

    setTermSaving(true);
    try {
      await api.maintenance.updateTerm(item.id, { label, appealDays });
      await refreshTerms();
      setEditingTermId(null);
      setTermMessage(`تم تحديث المصطلح "${label}" بنجاح.`);
    } catch (err) {
      setTermError(err instanceof ApiError ? err.message : 'تعذر تعديل المصطلح');
    } finally {
      setTermSaving(false);
    }
  }

  async function handleDeleteTerm(item: LookupTerm) {
    if (!window.confirm(`هل تريد حذف "${item.label}" من القائمة؟`)) {
      return;
    }
    setTermMessage(null);
    setTermError(null);
    setTermSaving(true);
    try {
      await api.maintenance.deleteTerm(item.id);
      await refreshTerms();
      setTermMessage(`تم حذف "${item.label}" من القائمة.`);
    } catch (err) {
      setTermError(err instanceof ApiError ? err.message : 'تعذر حذف المصطلح');
    } finally {
      setTermSaving(false);
    }
  }

  async function handleResetTerms() {
    if (!window.confirm('هل تريد استعادة جميع القوائم والمصطلحات الافتراضية؟ سيتم حذف أي إضافات مخصصة.')) {
      return;
    }
    setTermMessage(null);
    setTermError(null);
    setTermSaving(true);
    try {
      const next = await api.maintenance.resetTerms();
      setTermsDirect(next);
      setEditingTermId(null);
      setTermMessage('تمت استعادة القوائم والمصطلحات الافتراضية بنجاح.');
    } catch (err) {
      setTermError(err instanceof ApiError ? err.message : 'تعذر استعادة القوائم الافتراضية');
    } finally {
      setTermSaving(false);
    }
  }

  async function handleClearBusinessDataOnly() {
    setClearingBusinessData(true);
    setResetMessage(null);
    setResetError(null);
    try {
      const res = await api.clearDemoData();
      setClearDataConfirmOpen(false);
      setResetMessage(res.message);
      await loadHealth();
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'تعذر تفريغ بيانات الأعمال');
      setClearDataConfirmOpen(false);
    } finally {
      setClearingBusinessData(false);
    }
  }

  async function handleFactoryReset() {
    if (
      !window.confirm(
        'تحذير نهائي: سيتم حذف جميع العملاء والقضايا والجلسات والمستندات والحسابات والمستخدمين وتصفير العداد وسحب الترخيص لإعداد نسخة جديدة بصفر بيانات للعميل التالي. هل أنت متأكد؟'
      )
    ) {
      return;
    }
    setFactoryResetting(true);
    setResetMessage(null);
    setResetError(null);
    try {
      const res = await api.maintenance.factoryReset(!keepTermsOnReset);
      onBrandingUpdated(res.branding);
      onLicenseUpdated(res.license);
      setHealth(res.health);
      await Promise.all([refreshTerms(), loadUsers()]);
      setResetMessage(res.message);
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'تعذر تنفيذ التصفير الشامل');
    } finally {
      setFactoryResetting(false);
    }
  }

  const activeCategoryItems = terms.items.filter((item) => item.category === termCategory);
  const activeUsersCount = users.filter((u) => u.isActive).length;
  const suspendedUsersCount = users.length - activeUsersCount;

  const showUsers = activeSection === 'all' || activeSection === 'users';
  const showLicense = activeSection === 'all' || activeSection === 'license';
  const showDatabase = activeSection === 'all' || activeSection === 'database';
  const showTerms = activeSection === 'all' || activeSection === 'terms';
  const showReset = activeSection === 'all' || activeSection === 'reset';

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h2>لوحة مهندس الصيانة والدعم الفني (حساب مخفي)</h2>
          <p className="muted-caption">
            تحكم مركزي كامل في حسابات المستخدمين (تفعيل / إيقاف / حذف / كلمات مرور)، التراخيص، المصطلحات، النسخ الاحتياطي، وتفريغ أو تصفير البيانات الحصري.
          </p>
        </div>
        <span className="badge badge-open">
          <ShieldAlert size={14} /> حساب الصيانة المخفي: {currentUser.username}
        </span>
      </div>

      {/* Top Executive Summary Strip */}
      <div className="stats-grid-compact">
        <div className="stat-card-compact">
          <span className="stat-label">كود الجهاز (Machine ID)</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong dir="ltr" style={{ fontSize: '0.98rem', fontFamily: 'monospace' }}>
              {licenseStatus?.machineId ?? '—'}
            </strong>
            {licenseStatus?.machineId && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyMachineId}
                title="نسخ كود الجهاز"
              >
                <Copy size={13} /> {copiedMachineId ? 'تم النسخ' : 'نسخ'}
              </button>
            )}
          </div>
        </div>
        <div className="stat-card-compact">
          <span className="stat-label">حالة الترخيص والباقة</span>
          <strong>
            {licenseStatus?.valid
              ? `${(licenseStatus.plan || 'PRO').toUpperCase()} — مفعل`
              : 'غير مفعل / معلّق'}
          </strong>
        </div>
        <div className="stat-card-compact">
          <span className="stat-label">حسابات المكتب المسجلة</span>
          <strong>
            {users.length} مستخدم ({activeUsersCount} نشط • {suspendedUsersCount} موقوف)
          </strong>
        </div>
        <div className="stat-card-compact">
          <span className="stat-label">سلامة قاعدة البيانات</span>
          <strong>{health ? (health.integrityOk ? 'سليمة 100% (SQLite OK)' : 'تحتاج مراجعة') : 'جارٍ الفحص...'}</strong>
        </div>
      </div>

      {/* Section Filter Tabs */}
      <div className="tabs-bar" role="tablist" aria-label="أقسام لوحة مهندس الصيانة">
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'all'}
          className={`tab-btn ${activeSection === 'all' ? 'active' : ''}`}
          onClick={() => setActiveSection('all')}
        >
          عرض كل الأدوات
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'users'}
          className={`tab-btn ${activeSection === 'users' ? 'active' : ''}`}
          onClick={() => setActiveSection('users')}
        >
          <Users size={15} /> إدارة وتفعيل وحذف المستخدمين ({users.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'license'}
          className={`tab-btn ${activeSection === 'license' ? 'active' : ''}`}
          onClick={() => setActiveSection('license')}
        >
          <KeyRound size={15} /> الترخيص وهوية المكتب
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'terms'}
          className={`tab-btn ${activeSection === 'terms' ? 'active' : ''}`}
          onClick={() => setActiveSection('terms')}
        >
          المصطلحات والقوائم المخصصة
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'database'}
          className={`tab-btn ${activeSection === 'database' ? 'active' : ''}`}
          onClick={() => setActiveSection('database')}
        >
          <Database size={15} /> فحص القاعدة والنسخ الاحتياطي
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'reset'}
          className={`tab-btn ${activeSection === 'reset' ? 'active' : ''}`}
          onClick={() => setActiveSection('reset')}
        >
          <Trash2 size={15} /> تفريغ وتصفير البيانات (حصري)
        </button>
      </div>

      {/* 1. SUPER-ADMIN USERS MANAGEMENT (Activate / Suspend / Edit / Reset Password / Delete) */}
      {showUsers && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Users size={18} /> إدارة حسابات المستخدمين ومديري المكتب (تفعيل / إيقاف / تعديل / حذف)
              </h3>
              <p className="muted-caption">
                بصفتك مهندس الصيانة، يمكنك تفعيل أو إيقاف أي مستخدم بضغطة واحدة (بما في ذلك مدير المكتب)، أو إعادة تعيين كلمة المرور، أو حذف الحساب نهائياً.
              </p>
            </div>
            <button type="button" className="btn btn-primary" onClick={openCreateUserModal}>
              <Plus size={16} /> إضافة مستخدم / مدير مكتب
            </button>
          </div>
          <div className="card-body">
            {userMessage && (
              <div className="alert alert-success" style={{ marginBottom: 12 }}>
                <span>{userMessage}</span>
              </div>
            )}
            {userError && (
              <div className="alert alert-danger" style={{ marginBottom: 12 }}>
                <span>{userError}</span>
              </div>
            )}

            {usersLoading ? (
              <div>جارٍ تحميل حسابات المستخدمين...</div>
            ) : users.length === 0 ? (
              <EmptyState
                icon={<Users size={24} />}
                title="لا توجد حسابات مستخدمين مسجلة حالياً"
                description="النظام في وضع التوزيع النظيف (صفر مستخدمين) أو لم يكمل العميل إعداد المكتب بعد. يمكنك إنشاء حساب مدير مكتب يدوياً من هنا."
                action={
                  <button type="button" className="btn btn-primary" onClick={openCreateUserModal}>
                    <Plus size={16} /> إنشاء حساب مدير مكتب الآن
                  </button>
                }
              />
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>اسم الدخول</th>
                      <th>الاسم الكامل</th>
                      <th>الدور</th>
                      <th>الصلاحيات</th>
                      <th>الحالة</th>
                      <th>إجراءات مهندس الصيانة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const perms = resolveUserPermissions(u.role, u.permissions);
                      const activePermKeys = USER_PERMISSION_KEYS.filter((k) => perms[k]);
                      const isToggling = togglingUserId === u.id;
                      return (
                        <tr key={u.id}>
                          <td>
                            <span className="badge badge-navy" dir="ltr">
                              {u.username}
                            </span>
                          </td>
                          <td>
                            <strong>{u.fullName}</strong>
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)' }}>
                              {u.email}
                              {u.phone ? ` • ${u.phone}` : ''}
                            </div>
                          </td>
                          <td>
                            <RoleBadge role={u.role} />
                          </td>
                          <td>
                            {u.role === 'admin' ? (
                              <span className="badge badge-gold">مدير مكتب (كامل الصلاحيات ما عدا تفريغ البيانات)</span>
                            ) : activePermKeys.length === 0 ? (
                              <span className="badge badge-neutral">عرض فقط</span>
                            ) : (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {activePermKeys.map((key) => (
                                  <span key={key} className="badge badge-navy" style={{ fontSize: '0.72rem' }}>
                                    {USER_PERMISSION_LABELS[key]}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>
                              {u.isActive ? 'نشط ومفعل' : 'موقوف'}
                            </span>
                          </td>
                          <td>
                            <div className="row-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                              <button
                                type="button"
                                className={`btn btn-sm ${u.isActive ? 'btn-secondary' : 'btn-primary'}`}
                                disabled={isToggling}
                                aria-label={`${u.isActive ? 'إيقاف' : 'تفعيل'} حساب ${u.fullName}`}
                                onClick={() => void handleToggleUserActive(u)}
                              >
                                {u.isActive ? (
                                  <>
                                    <UserX size={14} /> {isToggling ? 'جارٍ الإيقاف...' : 'إيقاف الحساب'}
                                  </>
                                ) : (
                                  <>
                                    <UserCheck size={14} /> {isToggling ? 'جارٍ التفعيل...' : 'تفعيل الحساب'}
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-label={`تعديل حساب ${u.fullName}`}
                                onClick={() => openEditUserModal(u)}
                              >
                                <Pencil size={14} /> تعديل / كلمة مرور
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                aria-label={`حذف حساب ${u.fullName}`}
                                onClick={() => setDeletingUser(u)}
                              >
                                <Trash2 size={14} /> حذف
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 2. License Management & White-Label Branding */}
      {showLicense && (
        <>
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">إدارة الترخيص والتجديد (Hardware ID &amp; Serial Key)</h3>
              <span className={`badge ${licenseStatus?.valid ? 'badge-open' : 'badge-closed'}`}>
                {licenseStatus?.valid ? 'الترخيص ساري ومفعل' : 'غير مفعل / منتهي'}
              </span>
            </div>
            <div className="card-body">
              <div className="stats-grid-compact" style={{ marginBottom: 16 }}>
                <div className="stat-card-compact">
                  <span className="stat-label">كود الجهاز الفريد (Machine ID)</span>
                  <strong dir="ltr" style={{ fontSize: '1.05rem', fontFamily: 'monospace' }}>
                    {licenseStatus?.machineId ?? '—'}
                  </strong>
                </div>
                <div className="stat-card-compact">
                  <span className="stat-label">الباقة / الحالة</span>
                  <strong>
                    {(licenseStatus?.plan || (licenseStatus?.valid ? 'PRO' : licenseStatus?.reason ?? 'unlicensed')).toUpperCase()}
                  </strong>
                </div>
                <div className="stat-card-compact">
                  <span className="stat-label">تاريخ الانتهاء</span>
                  <strong dir="ltr">
                    {licenseStatus?.expiresAt === '9999-12-31'
                      ? 'مدى الحياة (Lifetime)'
                      : (licenseStatus?.expiresAt ?? '—')}
                  </strong>
                </div>
                <div className="stat-card-compact">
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
                    <CheckCircle2 size={15} /> {licLoading ? 'جاري التفعيل...' : 'تطبيق مفتاح الترخيص'}
                  </button>
                  {licenseStatus?.valid && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={handleRevoke}
                      disabled={licLoading}
                    >
                      <Power size={15} /> إلغاء / تعليق الترخيص مؤقتاً
                    </button>
                  )}
                </div>
              </form>

              <div className="muted-box" style={{ marginTop: 14 }}>
                <small>
                  لتوليد سيريال جديد لهذا الجهاز من جهاز المطور:
                  <code dir="ltr" style={{ display: 'block', marginTop: 6 }}>
                    node scripts/keygen.ts --machine {licenseStatus?.machineId ?? 'XXXX-XXXX-XXXX-XXXX'} --days 365
                  </code>
                </small>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h3 className="card-title">هوية المكتب التجارية (White-Label Branding)</h3>
            </div>
            <div className="card-body">
              <BrandingEditorSection
                branding={branding}
                onBrandingUpdated={onBrandingUpdated}
                onPreviewTheme={onPreviewTheme}
              />
            </div>
          </section>
        </>
      )}

      {/* 3. Developer Custom Terms & Dictionaries Manager */}
      {showTerms && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">إدارة المصطلحات والقوائم المخصصة (مهندس البرمجة)</h3>
              <p className="muted-caption">
                أضف أو عدّل أنواع القضايا ودرجات التقاضي ومواعيد الطعن والتوكيلات والأعمال الإدارية وتصنيفات المستندات دون تعديل الكود.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleResetTerms}
              disabled={termSaving}
            >
              استعادة القوائم الافتراضية
            </button>
          </div>
          <div className="card-body">
            <div className="tabs-bar" role="tablist" aria-label="تصنيفات المصطلحات" style={{ marginBottom: 14 }}>
              {LOOKUP_TERM_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={termCategory === cat}
                  className={`tab-btn ${termCategory === cat ? 'active' : ''}`}
                  onClick={() => {
                    setTermCategory(cat);
                    setEditingTermId(null);
                    setTermMessage(null);
                    setTermError(null);
                  }}
                >
                  {LOOKUP_TERM_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {termMessage && (
              <div className="alert alert-success" style={{ marginBottom: 12 }}>
                <span>{termMessage}</span>
              </div>
            )}
            {termError && (
              <div className="alert alert-danger" style={{ marginBottom: 12 }}>
                <span>{termError}</span>
              </div>
            )}

            <form onSubmit={handleAddTerm} className="form-grid" style={{ marginBottom: 16 }}>
              <div className="form-group">
                <label htmlFor="maint-term-label">
                  إضافة عنصر جديد إلى ({LOOKUP_TERM_CATEGORY_LABELS[termCategory]})
                </label>
                <input
                  id="maint-term-label"
                  type="text"
                  className="input"
                  value={newTermLabel}
                  onChange={(e) => setNewTermLabel(e.target.value)}
                  placeholder={
                    termCategory === 'case_types'
                      ? 'مثال: تحكيم دولي أو أحوال شخصية - مواريث'
                      : termCategory === 'litigation_degrees'
                        ? 'مثال: مستعجل أو تنفيذ'
                        : 'اكتب المصطلح الجديد...'
                  }
                />
              </div>

              {termCategory === 'litigation_degrees' && (
                <div className="form-group" style={{ maxWidth: 220 }}>
                  <label htmlFor="maint-term-days">ميعاد الطعن الافتراضي (بالأيام)</label>
                  <input
                    id="maint-term-days"
                    type="number"
                    min={0}
                    max={3650}
                    className="input"
                    value={newTermAppealDays}
                    onChange={(e) => setNewTermAppealDays(e.target.value)}
                  />
                </div>
              )}

              <div className="form-group" style={{ alignSelf: 'end' }}>
                <button type="submit" className="btn btn-primary" disabled={termSaving}>
                  {termSaving ? 'جارٍ الحفظ...' : 'إضافة للقائمة'}
                </button>
              </div>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>المصطلح</th>
                    {termCategory === 'litigation_degrees' && <th>أيام الطعن الافتراضية</th>}
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCategoryItems.map((item, idx) => (
                    <tr key={item.id}>
                      <td>{idx + 1}</td>
                      <td>
                        {editingTermId === item.id ? (
                          <input
                            type="text"
                            className="input"
                            value={editTermLabel}
                            onChange={(e) => setEditTermLabel(e.target.value)}
                          />
                        ) : (
                          <strong>{item.label}</strong>
                        )}
                      </td>
                      {termCategory === 'litigation_degrees' && (
                        <td>
                          {editingTermId === item.id ? (
                            <input
                              type="number"
                              min={0}
                              max={3650}
                              className="input"
                              style={{ maxWidth: 120 }}
                              value={editTermAppealDays}
                              onChange={(e) => setEditTermAppealDays(e.target.value)}
                            />
                          ) : (
                            <span className="badge badge-navy">
                              {item.appealDays === 0 ? 'نهائي (0 يوم)' : `${item.appealDays ?? 40} يوم`}
                            </span>
                          )}
                        </td>
                      )}
                      <td>
                        <div className="row-actions">
                          {editingTermId === item.id ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => void handleSaveTerm(item)}
                                disabled={termSaving}
                              >
                                حفظ
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setEditingTermId(null)}
                              >
                                إلغاء
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => startEditTerm(item)}
                                disabled={termSaving}
                              >
                                تعديل
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => void handleDeleteTerm(item)}
                                disabled={termSaving || activeCategoryItems.length <= 1}
                              >
                                حذف
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* 4. SQLite Integrity & Backup / Restore */}
      {showDatabase && (
        <>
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
                  <p className="muted-caption">
                    يتم فحص سلامة الملف تلقائياً قبل استبدال الجداول، مع الحفاظ على جلسة الصيانة وتفعيل الجهاز الحالي.
                  </p>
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

              <BackupListSection
                allowRestore
                onRestored={async (nextHealth, msg) => {
                  setHealth(nextHealth);
                  setBackupMessage(msg);
                  const [freshBrand, freshLic] = await Promise.all([api.branding.get(), api.license.status()]);
                  onBrandingUpdated(freshBrand);
                  onLicenseUpdated(freshLic);
                  await Promise.all([refreshTerms(), loadUsers()]);
                }}
              />
            </div>
          </section>
        </>
      )}

      {/* 5. EXCLUSIVE DATA CLEARING & FACTORY RESET (Maintenance Engineer Only) */}
      {showReset && (
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">مركز تفريغ البيانات وتصفير النظام (حصري لمهندس الصيانة فقط)</h3>
            <span className="badge badge-closed">صلاحية مهندس الصيانة فقط</span>
          </div>
          <div className="card-body">
            {resetMessage && (
              <div className="alert alert-success" style={{ marginBottom: 12 }}>
                <span>{resetMessage}</span>
              </div>
            )}
            {resetError && (
              <div className="alert alert-danger" style={{ marginBottom: 12 }}>
                <span>{resetError}</span>
              </div>
            )}

            <div className="form-grid-2">
              {/* Option A: Clear Office Business Data Only (Keep Users, Branding, License) */}
              <div className="muted-box stack-sm">
                <strong>1. تفريغ بيانات الأعمال وتصفير عداد الفايلات (مع بقاء المستخدمين)</strong>
                <p className="muted-caption">
                  يحذف العملاء والقضايا والجلسات والتوكيلات والأعمال الإدارية والحسابات والمهام والأرشيف ويُعيد عداد رقم الفايل إلى (1)، مع <strong>الإبقاء على حسابات المستخدمين وهوية المكتب والترخيص الحالي</strong>. (تم سحب هذه الصلاحية من جميع المستخدمين ومدير المكتب لحماية البيانات).
                </p>
                <div>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setClearDataConfirmOpen(true)}
                    disabled={clearingBusinessData || factoryResetting}
                  >
                    <Trash2 size={15} />{' '}
                    {clearingBusinessData ? 'جارٍ تفريغ البيانات...' : 'تفريغ بيانات الأعمال وتصفير العداد'}
                  </button>
                </div>
              </div>

              {/* Option B: Full Zero-Data Factory Reset for Client Distribution */}
              <div className="muted-box stack-sm">
                <strong>تصفير النظام للتسليم لعميل جديد (صفر بيانات)</strong>
                <p className="muted-caption">
                  استخدم هذا الإجراء لتجهيز نسخة نظيفة تمامًا (0 عملاء، 0 قضايا، 0 مستندات، 0 مستخدمين عاديين، وتصفير العداد وسحب مفتاح الترخيص) بحيث يبدأ العميل الجديد مباشرة من شاشة التفعيل ومعالج إعداد المكتب.
                </p>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={keepTermsOnReset}
                    onChange={(e) => setKeepTermsOnReset(e.target.checked)}
                  />
                  <span>الاحتفاظ بالمصطلحات والقوائم المخصصة التي أضفتها للمكتب</span>
                </label>
                <div>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={handleFactoryReset}
                    disabled={factoryResetting || clearingBusinessData}
                  >
                    {factoryResetting
                      ? 'جارٍ تصفير قاعدة البيانات...'
                      : 'تصفير شامل وتجهيز نسخة صفرية للتوزيع'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Modal: Create / Edit Office User from Maintenance Console */}
      <Modal
        open={userModalOpen}
        title={editingUser ? `تعديل حساب المستخدم: ${editingUser.fullName}` : 'إضافة مستخدم أو مدير مكتب جديد'}
        onClose={() => setUserModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setUserModalOpen(false)}>
              إلغاء
            </button>
            <button type="submit" form="maint-user-form" className="btn btn-primary" disabled={userSaving}>
              {userSaving ? 'جارٍ الحفظ...' : editingUser ? 'حفظ التعديلات' : 'إنشاء الحساب'}
            </button>
          </>
        }
      >
        <form id="maint-user-form" onSubmit={handleSaveUser} className="form-grid" noValidate>
          <FormField label="اسم المستخدم (للدخول)" required error={userFieldErrors.username}>
            <input
              type="text"
              dir="ltr"
              className={`input ${userFieldErrors.username ? 'has-error' : ''}`}
              value={userForm.username ?? ''}
              onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
              placeholder="office_admin"
            />
          </FormField>

          <FormField
            label={editingUser ? 'تعيين كلمة مرور جديدة (اتركه فارغاً للإبقاء على الحالية)' : 'كلمة المرور'}
            required={!editingUser}
            error={userFieldErrors.password}
          >
            <input
              type="password"
              dir="ltr"
              className={`input ${userFieldErrors.password ? 'has-error' : ''}`}
              value={userForm.password ?? ''}
              onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
              placeholder={editingUser ? '••••••••' : '6 أحرف على الأقل'}
            />
          </FormField>

          <FormField label="الاسم الكامل" required error={userFieldErrors.fullName}>
            <input
              type="text"
              className={`input ${userFieldErrors.fullName ? 'has-error' : ''}`}
              value={userForm.fullName}
              onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
              placeholder="المستشار / اسم الموظف"
            />
          </FormField>

          <FormField label="البريد الإلكتروني" required error={userFieldErrors.email}>
            <input
              type="email"
              dir="ltr"
              className={`input ${userFieldErrors.email ? 'has-error' : ''}`}
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              placeholder="user@office.local"
            />
          </FormField>

          <FormField label="الهاتف">
            <input
              type="text"
              dir="ltr"
              className="input"
              value={userForm.phone ?? ''}
              onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
              placeholder="01000000000"
            />
          </FormField>

          <FormField label="الدور الوظيفي" required error={userFieldErrors.role}>
            <select
              className="select"
              value={userForm.role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                setUserForm({
                  ...userForm,
                  role: nextRole,
                  permissions:
                    nextRole === 'admin'
                      ? { ...FULL_USER_PERMISSIONS }
                      : userForm.role === 'admin'
                        ? { ...EMPTY_USER_PERMISSIONS }
                        : userForm.permissions
                });
              }}
            >
              <option value="admin">{USER_ROLE_LABELS.admin}</option>
              <option value="lawyer">{USER_ROLE_LABELS.lawyer}</option>
              <option value="archivist">{USER_ROLE_LABELS.archivist}</option>
            </select>
          </FormField>

          <FormField label="التخصص أو المسمى">
            <input
              type="text"
              className="input"
              value={userForm.specialty ?? ''}
              onChange={(e) => setUserForm({ ...userForm, specialty: e.target.value })}
              placeholder="المدير العام / محامي استئناف"
            />
          </FormField>

          <FormField label="حالة الحساب">
            <select
              className="select"
              value={userForm.isActive ? '1' : '0'}
              onChange={(e) => setUserForm({ ...userForm, isActive: e.target.value === '1' })}
            >
              <option value="1">نشط ومفعل</option>
              <option value="0">موقوف</option>
            </select>
          </FormField>

          {userForm.role !== 'admin' && (
            <div className="form-field full-span">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  صلاحيات الموظف
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setUserForm({ ...userForm, permissions: { ...FULL_USER_PERMISSIONS } })}
                  >
                    منح الكل
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setUserForm({ ...userForm, permissions: { ...EMPTY_USER_PERMISSIONS } })}
                  >
                    سحب الكل
                  </button>
                </div>
              </div>
              <div
                className="muted-box"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: 10
                }}
              >
                {USER_PERMISSION_KEYS.map((key) => (
                  <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(userForm.permissions[key])}
                      onChange={() => toggleUserPermission(key)}
                    />
                    <span>{USER_PERMISSION_LABELS[key]}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingUser)}
        title="تأكيد حذف حساب المستخدم نهائياً"
        message={
          deletingUser
            ? `هل أنت متأكد من حذف حساب "${deletingUser.fullName}" (${deletingUser.username}) نهائياً؟ سيتم إنهاء جلساته وحذف الحساب فوراً.`
            : ''
        }
        loading={deletingUserBusy}
        onConfirm={handleConfirmDeleteUser}
        onCancel={() => setDeletingUser(null)}
      />

      <ConfirmDialog
        open={clearDataConfirmOpen}
        title="تأكيد تفريغ بيانات الأعمال وتصفير العداد (حصري لمهندس الصيانة)"
        message="سيتم حذف جميع العملاء والقضايا والتوكيلات والأعمال الإدارية والحسابات والجلسات والمهام والأرشيف وتصفير عداد رقم الفايل ليبدأ من (1)، مع الإبقاء على حسابات المستخدمين والترخيص الحالي. هل تريد المتابعة؟"
        confirmLabel="نعم، تفريغ البيانات وتصفير العداد"
        loading={clearingBusinessData}
        onConfirm={handleClearBusinessDataOnly}
        onCancel={() => setClearDataConfirmOpen(false)}
      />
    </div>
  );
}
