import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Download,
  Globe,
  KeyRound,
  Laptop,
  LogOut,
  Pencil,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users
} from 'lucide-react';
import {
  EMPTY_USER_PERMISSIONS,
  FULL_USER_PERMISSIONS,
  resolveUserPermissions,
  USER_PERMISSION_KEYS,
  USER_PERMISSION_LABELS,
  USER_ROLE_LABELS,
  type ActiveSessionInfo,
  type AdminMobileAccessStatus,
  type AppThemeId,
  type DemoUser,
  type LicenseLimits,
  type OfficeBranding,
  type UserPermissionKey,
  type UserPermissions,
  type UserRole
} from '@shared/types';
import { validateDemoUserInput, type DemoUserInput } from '@shared/validation';
import { api, ApiError } from '../services/api';
import { copyTextToClipboard } from '../utils/clipboard';
import BrandingEditorSection from '../components/BrandingEditorSection';
import { BackupListSection } from '../components/BackupListSection';
import { MobileQrModal } from '../components/MobileQrModal';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader, RoleBadge } from '../components/UiPrimitives';

interface UserFormState extends DemoUserInput {
  isActive: boolean;
  permissions: UserPermissions;
}

function emptyUserForm(): UserFormState {
  return {
    username: '',
    password: '',
    fullName: '',
    email: '',
    phone: '',
    role: 'lawyer',
    specialty: '',
    isActive: true,
    permissions: { ...EMPTY_USER_PERMISSIONS }
  };
}

export function SettingsUsersPage({
  currentUser,
  branding,
  onBrandingUpdated,
  onPreviewTheme,
  onUserUpdated,
  onNavigate: _onNavigate
}: {
  currentUser: DemoUser;
  branding: OfficeBranding;
  onBrandingUpdated: (next: OfficeBranding) => void;
  onPreviewTheme?: (themeId: AppThemeId) => void;
  onUserUpdated: (user: DemoUser) => void;
  onNavigate: (path: string) => void;
}) {
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [sessionLimits, setSessionLimits] = useState<LicenseLimits | null>(null);
  const [sessionUsage, setSessionUsage] = useState<{
    activeUsers: number;
    activeDesktopSessions: number;
    activeMobileSessions: number;
  } | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [mobileStatus, setMobileStatus] = useState<AdminMobileAccessStatus | null>(null);
  const [loadingMobileStatus, setLoadingMobileStatus] = useState(false);
  const [mobileActionBusy, setMobileActionBusy] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<DemoUser | null>(null);
  const [form, setForm] = useState<UserFormState>(emptyUserForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deletingUser, setDeletingUser] = useState<DemoUser | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  // Change own password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const { showToast } = useToast();
  const isAdmin = currentUser.role === 'admin' || currentUser.role === 'maintenance';
  const isClientAdmin = currentUser.role === 'admin';

  const loadUsers = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await api.users.list();
      setUsers(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل المستخدمين', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  const loadSessions = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingSessions(true);
    try {
      const res = await api.sessions.list();
      setSessions(Array.isArray(res?.items) ? res.items : []);
      setSessionLimits(res?.limits ?? null);
      setSessionUsage(res?.usage ?? null);
    } catch {
      // keep UI clean if mocked endpoint absent in older tests
    } finally {
      setLoadingSessions(false);
    }
  }, [isAdmin]);

  const loadMobileStatus = useCallback(async () => {
    if (!isClientAdmin) return;
    setLoadingMobileStatus(true);
    try {
      const res = await api.mobileAccess.status();
      setMobileStatus(res);
    } catch {
      // keep UI clean if mocked endpoint absent in tests
    } finally {
      setLoadingMobileStatus(false);
    }
  }, [isClientAdmin]);

  useEffect(() => {
    loadUsers();
    loadSessions();
    loadMobileStatus();
  }, [loadUsers, loadSessions, loadMobileStatus]);

  useEffect(() => {
    if (!isClientAdmin || mobileStatus?.status !== 'starting') return;
    const timer = window.setInterval(() => {
      void loadMobileStatus();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isClientAdmin, mobileStatus?.status, loadMobileStatus]);

  const handleStartTunnel = async () => {
    setMobileActionBusy(true);
    try {
      const res = await api.mobileAccess.startTunnel();
      setMobileStatus(res);
      if (res.status === 'error' && res.error) {
        showToast(res.error, 'error');
      } else {
        showToast('جارٍ تجهيز الرابط الأونلاين للموبايل... سيظهر تلقائياً خلال ثوانٍ');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تشغيل الرابط الأونلاين', 'error');
    } finally {
      setMobileActionBusy(false);
    }
  };

  const handleStopTunnel = async () => {
    setMobileActionBusy(true);
    try {
      const res = await api.mobileAccess.stopTunnel();
      setMobileStatus(res);
      showToast('تم إيقاف الرابط الأونلاين للموبايل');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إيقاف الرابط الأونلاين', 'error');
    } finally {
      setMobileActionBusy(false);
    }
  };

  const handleToggleMobilePolicy = async (nextEnabled: boolean) => {
    if (!nextEnabled) {
      const ok = window.confirm('سيؤدي إيقاف التشغيل على الموبايل إلى فصل جميع الهواتف المتصلة حالياً ومنع أي دخول جديد من الموبايل. هل تريد المتابعة؟');
      if (!ok) return;
    }
    setMobileActionBusy(true);
    try {
      await api.mobileAccess.setPolicy(nextEnabled);
      setMobileStatus((prev) => (prev ? { ...prev, mobileAccessEnabled: nextEnabled } : prev));
      showToast(nextEnabled ? 'تم تفعيل التشغيل على الموبايل للمكتب' : 'تم إيقاف التشغيل على الموبايل وفصل الهواتف المتصلة');
      loadSessions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث إعداد الموبايل', 'error');
    } finally {
      setMobileActionBusy(false);
    }
  };

  const handleToggleUserMobileAccess = async (user: DemoUser, nextAllowed: boolean) => {
    try {
      const updated = await api.mobileAccess.setUserAllowed(user.id, nextAllowed);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(
        nextAllowed
          ? `تم السماح للمستخدم «${user.fullName}» بالدخول من الموبايل`
          : `تم إيقاف دخول «${user.fullName}» من الموبايل وفصل أجهزته`
      );
      loadSessions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث صلاحية الموبايل للمستخدم', 'error');
    }
  };

  const handleRevokeSession = async (session: ActiveSessionInfo) => {
    if (session.isCurrent) {
      const ok = window.confirm('أنت على وشك إنهاء جلسة هذا الجهاز الحالي وسيتم تسجيل خروجك فوراً. هل تريد المتابعة؟');
      if (!ok) return;
    }
    try {
      await api.sessions.revoke(session.id);
      showToast('تم إنهاء جلسة الجهاز بنجاح');
      loadSessions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنهاء الجلسة', 'error');
    }
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setForm(emptyUserForm());
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (u: DemoUser) => {
    setEditingUser(u);
    setForm({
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
    setErrors({});
    setFormOpen(true);
  };

  const togglePermission = (key: UserPermissionKey) => {
    setForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions[key]
      }
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateDemoUserInput(form, {
      requireCredentials: true,
      requirePassword: !editingUser
    });
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى التحقق من بيانات المستخدم المدخلة', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        const updated = await api.users.update(editingUser.id, form);
        if (updated.id === currentUser.id) {
          onUserUpdated(updated);
        }
        showToast('تم تحديث بيانات المستخدم بنجاح');
      } else {
        await api.users.create(form);
        showToast('تمت إضافة المستخدم بنجاح');
      }
      setFormOpen(false);
      loadUsers();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ المستخدم', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingUser) return;
    try {
      await api.users.delete(deletingUser.id);
      showToast('تم حذف المستخدم');
      setDeletingUser(null);
      loadUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف المستخدم', 'error');
    }
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      const filename = await api.downloadBackup();
      showToast(`تم تحميل النسخة الاحتياطية (${filename}) بنجاح`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل النسخة الاحتياطية', 'error');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      showToast('يرجى إدخال كلمة المرور الحالية والجديدة', 'error');
      return;
    }
    if (newPassword.length < 6) {
      showToast('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل', 'error');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast('تأكيد كلمة المرور الجديدة غير متطابق', 'error');
      return;
    }

    setChangingPassword(true);
    try {
      const res = await api.auth.changePassword(currentPassword, newPassword);
      showToast(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور', 'error');
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="إعدادات المكتب والمستخدمين"
        subtitle="إدارة حسابات الدخول والصلاحيات، تغيير كلمة المرور، وتهيئة النظام للتسليم الفعلي."
        actions={
          isAdmin && (
            <>
              <button
                type="button"
                className="btn btn-accent"
                disabled={downloadingBackup}
                onClick={handleDownloadBackup}
              >
                <Download size={16} />
                {downloadingBackup ? 'جارٍ تحضير النسخة...' : 'تحميل نسخة احتياطية (Backup)'}
              </button>
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <Plus size={16} /> إضافة مستخدم جديد
              </button>
            </>
          )
        }
      />

      <div className="dashboard-grid" style={{ marginBottom: 20 }}>
        {/* White-Label Office Branding Settings (Admin / Maintenance) */}
        {isAdmin && (
          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <div className="card-header">
              <h3 className="card-title">
                <ShieldCheck size={18} color="var(--color-navy-700)" />
                هوية المكتب والتقارير المطبوعة (White-Label)
              </h3>
              <span className="muted-caption">تنعكس التعديلات فوراً في الواجهة الرئيسية والتقارير المطبوعة</span>
            </div>
            <div className="card-body">
              <BrandingEditorSection
                branding={branding}
                onBrandingUpdated={onBrandingUpdated}
                onPreviewTheme={onPreviewTheme}
              />
            </div>
          </section>
        )}

        {isClientAdmin && (
          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <div className="card-header">
              <h3 className="card-title">
                <Smartphone size={18} color="var(--color-navy-700)" />
                التحكم في التشغيل على الموبايل والربط عن بُعد (إدارة المكتب)
              </h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setQrModalOpen(true)}
                  disabled={mobileStatus?.licenseMobileLimit === 0}
                >
                  <QrCode size={14} /> ربط موبايل جديد (QR)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    loadMobileStatus();
                    loadSessions();
                    loadUsers();
                  }}
                  disabled={loadingMobileStatus || loadingSessions}
                >
                  <RefreshCw size={14} /> تحديث
                </button>
              </div>
            </div>
            <div className="card-body stack-md">
              {mobileStatus?.licenseMobileLimit === 0 ? (
                <div className="alert-banner alert-warning" style={{ margin: 0 }}>
                  الدخول من الموبايل غير مفعّل ضمن باقة اشتراك هذا المكتب الحالية. تواصل مع المطور لتفعيل أجهزة الموبايل.
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                      gap: 12
                    }}
                  >
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-surface-muted)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong>حالة السماح بالموبايل للمكتب</strong>
                        <span className={`badge ${mobileStatus?.mobileAccessEnabled !== false ? 'badge-success' : 'badge-danger'}`}>
                          {mobileStatus?.mobileAccessEnabled !== false ? 'مسموح' : 'موقوف'}
                        </span>
                      </div>
                      <p className="muted-caption" style={{ margin: '8px 0 12px' }}>
                        تحكم كامل من داخل التطبيق لمدير المكتب في إيقاف أو تشغيل دخول الموبايلات فورًا دون الحاجة لأي قائمة خارجية.
                      </p>
                      <button
                        type="button"
                        className={`btn btn-sm ${mobileStatus?.mobileAccessEnabled !== false ? 'btn-danger' : 'btn-primary'}`}
                        disabled={mobileActionBusy}
                        onClick={() => handleToggleMobilePolicy(mobileStatus?.mobileAccessEnabled === false)}
                      >
                        <Power size={14} />
                        {mobileStatus?.mobileAccessEnabled !== false ? 'إيقاف جميع الموبايلات الآن' : 'تفعيل الدخول من الموبايل'}
                      </button>
                    </div>

                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-surface-muted)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong>
                          <Globe size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
                          الرابط الأونلاين (خارج المكتب)
                        </strong>
                        <span
                          className={`badge ${
                            mobileStatus?.status === 'running'
                              ? 'badge-success'
                              : mobileStatus?.status === 'starting'
                                ? 'badge-gold'
                                : mobileStatus?.status === 'error'
                                  ? 'badge-danger'
                                  : 'badge-navy'
                          }`}
                        >
                          {mobileStatus?.status === 'running'
                            ? 'يعمل أونلاين'
                            : mobileStatus?.status === 'starting'
                              ? 'جارٍ التفعيل...'
                              : mobileStatus?.status === 'error'
                                ? 'تعذر التشغيل'
                                : 'متوقف'}
                        </span>
                      </div>
                      {mobileStatus?.tunnelUrl ? (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
                          <code
                            dir="ltr"
                            style={{
                              flex: 1,
                              padding: '6px 8px',
                              borderRadius: 8,
                              background: 'var(--color-surface)',
                              border: '1px solid var(--color-border)',
                              fontSize: '0.78rem',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {mobileStatus.tunnelUrl}
                          </code>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={async () => {
                              const ok = await copyTextToClipboard(mobileStatus.tunnelUrl);
                              showToast(ok ? 'تم نسخ الرابط الأونلاين' : 'تعذر نسخ الرابط', ok ? 'success' : 'error');
                            }}
                          >
                            <Copy size={13} /> نسخ
                          </button>
                        </div>
                      ) : (
                        <p className="muted-caption" style={{ margin: '8px 0 12px' }}>
                          {mobileStatus?.error
                            ? mobileStatus.error
                            : 'شغّل الرابط الأونلاين من هنا لمتابعة القضايا من الموبايل خارج المكتب (بدلاً من أيقونة السهم بجانب الساعة).'}
                        </p>
                      )}
                      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                        {mobileStatus?.status === 'running' || mobileStatus?.status === 'starting' ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={mobileActionBusy}
                            onClick={handleStopTunnel}
                          >
                            <Power size={14} /> إيقاف الرابط الأونلاين
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={mobileActionBusy || !mobileStatus?.cloudflaredAvailable}
                            onClick={handleStartTunnel}
                          >
                            <Globe size={14} /> تشغيل الرابط الأونلاين
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {users.length > 0 && (
                    <div>
                      <h4 style={{ margin: '8px 0 10px', fontSize: '0.95rem' }}>
                        تحديد المستخدمين المسموح لهم بالاتصال من الموبايل
                      </h4>
                      <div className="table-responsive">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>المستخدم</th>
                              <th>الدور</th>
                              <th>حالة الحساب</th>
                              <th>الدخول من الموبايل</th>
                              <th>تحكم</th>
                            </tr>
                          </thead>
                          <tbody>
                            {users.map((u) => {
                              const allowed = u.allowMobileAccess !== false;
                              return (
                                <tr key={u.id}>
                                  <td>
                                    <strong>{u.fullName}</strong>{' '}
                                    <span className="muted-caption" dir="ltr">({u.username})</span>
                                  </td>
                                  <td><RoleBadge role={u.role} /></td>
                                  <td>
                                    <span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>
                                      {u.isActive ? 'نشط' : 'موقوف'}
                                    </span>
                                  </td>
                                  <td>
                                    <span className={`badge ${allowed ? 'badge-success' : 'badge-danger'}`}>
                                      {allowed ? 'مسموح بالموبايل' : 'موقوف عن الموبايل'}
                                    </span>
                                  </td>
                                  <td>
                                    <button
                                      type="button"
                                      className={`btn btn-sm ${allowed ? 'btn-danger' : 'btn-primary'}`}
                                      onClick={() => handleToggleUserMobileAccess(u, !allowed)}
                                    >
                                      {allowed ? 'إيقاف / فصل الموبايل' : 'سماح بالموبايل'}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        )}

        {isAdmin && (
          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <div className="card-header">
              <h3 className="card-title">
                <Laptop size={18} color="var(--color-navy-700)" />
                الأجهزة المتصلة وحصص الاشتراك (الكمبيوتر والموبايل)
              </h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={loadSessions} disabled={loadingSessions}>
                <RefreshCw size={14} /> تحديث
              </button>
            </div>
            <div className="card-body stack-md">
              {sessionUsage && sessionLimits && (
                <div className="stats-grid-compact">
                  <div className="stat-card-compact">
                    <span className="stat-label">المستخدمون النشطون</span>
                    <strong style={{ fontSize: '1.15rem' }}>
                      {sessionUsage.activeUsers} / {sessionLimits.maxUsers ?? '∞'}
                    </strong>
                  </div>
                  <div className="stat-card-compact">
                    <span className="stat-label">أجهزة الكمبيوتر المتصلة</span>
                    <strong style={{ fontSize: '1.15rem' }}>
                      {sessionUsage.activeDesktopSessions} / {sessionLimits.maxDesktopDevices ?? '∞'}
                    </strong>
                  </div>
                  <div className="stat-card-compact">
                    <span className="stat-label">أجهزة الموبايل المتصلة</span>
                    <strong style={{ fontSize: '1.15rem' }}>
                      {sessionUsage.activeMobileSessions} /{' '}
                      {sessionLimits.maxMobileDevices === 0 ? 'غير مفعّل' : (sessionLimits.maxMobileDevices ?? '∞')}
                    </strong>
                  </div>
                </div>
              )}
              {sessions.length === 0 ? (
                <p className="muted-caption">لا توجد جلسات أخرى مسجلة حالياً.</p>
              ) : (
                <div className="table-responsive">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>المستخدم</th>
                        <th>نوع الجهاز</th>
                        <th>الجهاز / المتصفح</th>
                        <th>آخر نشاط</th>
                        <th>إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <strong>{s.fullName}</strong>{' '}
                            {s.isCurrent && <span className="badge badge-gold">هذا الجهاز</span>}
                          </td>
                          <td>
                            <span className={`badge ${s.deviceType === 'mobile' ? 'badge-gold' : 'badge-navy'}`}>
                              {s.deviceType === 'mobile' ? (
                                <><Smartphone size={12} /> موبايل</>
                              ) : (
                                <><Laptop size={12} /> كمبيوتر</>
                              )}
                            </span>
                          </td>
                          <td dir="ltr" style={{ textAlign: 'end' }}>{s.deviceLabel}</td>
                          <td dir="ltr" style={{ textAlign: 'end', fontSize: '0.8rem' }}>
                            {s.lastSeenAt ? s.lastSeenAt.slice(0, 16).replace('T', ' ') : '—'}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleRevokeSession(s)}
                            >
                              <LogOut size={13} /> إنهاء الجلسة
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {isAdmin && (
          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <div className="card-header">
              <h3 className="card-title">
                <Download size={18} color="var(--color-navy-700)" />
                مركز النسخ الاحتياطي التلقائي وحماية البيانات
              </h3>
              <span className="muted-caption">يتم حفظ نسخة تلقائية يومياً لحماية ملفات المكتب</span>
            </div>
            <div className="card-body">
              <BackupListSection />
            </div>
          </section>
        )}

        {/* Account & Password Card */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <KeyRound size={18} color="var(--color-navy-700)" />
              بيانات حسابي وتغيير كلمة المرور
            </h3>
            <RoleBadge role={currentUser.role} />
          </div>
          <div className="card-body">
            <div style={{ marginBottom: 14, fontSize: '0.9rem', color: 'var(--color-ink-secondary)' }}>
              المستخدم الحالي: <strong>{currentUser.fullName}</strong> — اسم الدخول:{' '}
              <span className="badge badge-navy" dir="ltr">{currentUser.username}</span>
            </div>
            <form onSubmit={handleChangePassword} className="form-grid">
              <FormField label="كلمة المرور الحالية" required fullSpan>
                <input
                  type="password"
                  className="input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور الحالية"
                />
              </FormField>
              <FormField label="كلمة المرور الجديدة" required>
                <input
                  type="password"
                  className="input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="6 أحرف على الأقل"
                />
              </FormField>
              <FormField label="تأكيد كلمة المرور" required>
                <input
                  type="password"
                  className="input"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="أعد إدخال كلمة المرور الجديدة"
                />
              </FormField>
              <div style={{ gridColumn: '1 / -1' }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={changingPassword}>
                  <ShieldCheck size={15} /> {changingPassword ? 'جارٍ التحديث...' : 'تحديث كلمة المرور'}
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Office Data Protection Notice Card */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ShieldCheck size={18} color="var(--color-navy-700)" />
              حماية بيانات المكتب والنسخ الاحتياطي
            </h3>
          </div>
          <div className="card-body">
            <p style={{ marginTop: 0, fontSize: '0.9rem', color: 'var(--color-ink-secondary)', lineHeight: 1.7 }}>
              تُحفظ بيانات المكتب محلياً في قاعدة بيانات مؤمّنة مع نسخ احتياطي تلقائي يومي. لحماية ملفات وقضايا المكتب من الحذف الخاطئ، تم قصر عمليات تفريغ البيانات الشامل وإعادة التهيئة على <strong>مهندس الصيانة والدعم الفني</strong> فقط.
            </p>
            {isAdmin ? (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-accent"
                  disabled={downloadingBackup}
                  onClick={handleDownloadBackup}
                >
                  <Download size={16} />
                  {downloadingBackup ? 'جارٍ تحضير النسخة...' : 'تحميل نسخة احتياطية (Backup)'}
                </button>
              </div>
            ) : (
              <div className="badge badge-neutral">النسخ الاحتياطي متاح لإدارة المكتب فقط</div>
            )}
          </div>
        </section>
      </div>

      {/* Users Table */}
      {isAdmin && (
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Users size={18} /> حسابات المستخدمين ({users.length})
          </h3>
        </div>
        {loading ? (
          <div className="card-body">جارٍ تحميل المستخدمين...</div>
        ) : users.length === 0 ? (
          <EmptyState
            icon={<Users size={22} />}
            title="لا يوجد مستخدمون"
            description="أضف أول مستخدم للنظام."
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>اسم الدخول</th>
                  <th>الاسم الكامل</th>
                  <th>البريد الإلكتروني</th>
                  <th>الهاتف</th>
                  <th>الدور</th>
                  <th>التخصص / المسمى</th>
                  <th>الصلاحيات الممنوحة</th>
                  <th>الحالة</th>
                  {isAdmin && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const perms = resolveUserPermissions(u.role, u.permissions);
                  const activeKeys = USER_PERMISSION_KEYS.filter((k) => perms[k]);
                  return (
                  <tr key={u.id}>
                    <td><span className="badge badge-navy" dir="ltr">{u.username}</span></td>
                    <td><strong>{u.fullName}</strong></td>
                    <td>{u.email}</td>
                    <td dir="ltr" style={{ textAlign: 'end' }}>{u.phone || '—'}</td>
                    <td><RoleBadge role={u.role} /></td>
                    <td>{u.specialty || '—'}</td>
                    <td>
                      {u.role === 'admin' || u.role === 'maintenance' ? (
                        <span className="badge badge-gold">صلاحيات كاملة</span>
                      ) : activeKeys.length === 0 ? (
                        <span className="badge badge-neutral">عرض فقط (بدون صلاحيات)</span>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {activeKeys.map((key) => (
                            <span key={key} className="badge badge-navy" style={{ fontSize: '0.72rem' }}>
                              {USER_PERMISSION_LABELS[key]}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${u.isActive ? 'badge-success' : 'badge-neutral'}`}>
                        {u.isActive ? 'نشط' : 'موقوف'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            aria-label={`تعديل ${u.fullName}`}
                            onClick={() => openEditModal(u)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`حذف ${u.fullName}`}
                            onClick={() => setDeletingUser(u)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      <Modal
        open={formOpen}
        title={editingUser ? 'تعديل بيانات المستخدم' : 'إضافة مستخدم جديد'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>إلغاء</button>
            <button type="submit" form="user-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingUser ? 'حفظ التعديلات' : 'إضافة المستخدم'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSubmit} className="form-grid" noValidate>
          <FormField label="اسم المستخدم (للدخول)" required error={errors.username}>
            <input
              type="text"
              className={`input ${errors.username ? 'has-error' : ''}`}
              value={form.username ?? ''}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              placeholder="مثال: mahmoud"
            />
          </FormField>

          <FormField
            label={editingUser ? 'كلمة مرور جديدة (اتركها فارغة للإبقاء)' : 'كلمة المرور'}
            required={!editingUser}
            error={errors.password}
          >
            <input
              type="password"
              className={`input ${errors.password ? 'has-error' : ''}`}
              value={form.password ?? ''}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="6 أحرف على الأقل"
            />
          </FormField>

          <FormField label="الاسم الكامل" required error={errors.fullName}>
            <input
              type="text"
              className={`input ${errors.fullName ? 'has-error' : ''}`}
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="مثال: أ. خالد بن عمر"
            />
          </FormField>

          <FormField label="البريد الإلكتروني" required error={errors.email}>
            <input
              type="email"
              className={`input ${errors.email ? 'has-error' : ''}`}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="user@office-law.local"
            />
          </FormField>

          <FormField label="رقم الهاتف" error={errors.phone}>
            <input
              type="tel"
              className={`input ${errors.phone ? 'has-error' : ''}`}
              value={form.phone ?? ''}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="01000000000"
            />
          </FormField>

          <FormField label="الدور الوظيفي" required error={errors.role}>
            <select
              className="select"
              value={form.role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                setForm({
                  ...form,
                  role: nextRole,
                  permissions:
                    nextRole === 'admin'
                      ? { ...FULL_USER_PERMISSIONS }
                      : form.permissions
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
              value={form.specialty ?? ''}
              onChange={(e) => setForm({ ...form, specialty: e.target.value })}
              placeholder="مثال: القضايا التجارية والتحكيم"
            />
          </FormField>

          <FormField label="حالة الحساب">
            <select
              className="select"
              value={form.isActive ? '1' : '0'}
              onChange={(e) => setForm({ ...form, isActive: e.target.value === '1' })}
            >
              <option value="1">نشط</option>
              <option value="0">موقوف</option>
            </select>
          </FormField>

          <div className="form-field full-span">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
              <label className="form-label" style={{ margin: 0 }}>
                صلاحيات الموظف (على الكمبيوتر والموبايل)
              </label>
              {form.role !== 'admin' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setForm({ ...form, permissions: { ...FULL_USER_PERMISSIONS } })}
                  >
                    منح الكل
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setForm({ ...form, permissions: { ...EMPTY_USER_PERMISSIONS } })}
                  >
                    سحب الكل (عرض فقط)
                  </button>
                </div>
              )}
            </div>

            {form.role === 'admin' ? (
              <div className="muted-box" style={{ fontSize: '0.86rem' }}>
                يمتلك مدير المكتب جميع الصلاحيات تلقائياً (الإضافة، التحرير، الحذف، البحث، الطباعة، والتحميل).
              </div>
            ) : (
              <div
                className="muted-box"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                  gap: 10
                }}
              >
                {USER_PERMISSION_KEYS.map((key) => (
                  <label
                    key={key}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.88rem' }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(form.permissions[key])}
                      onChange={() => togglePermission(key)}
                    />
                    <span>{USER_PERMISSION_LABELS[key]}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingUser)}
        title="تأكيد حذف المستخدم"
        message={deletingUser ? `هل أنت متأكد من حذف المستخدم "${deletingUser.fullName}"؟` : ''}
        onConfirm={handleDelete}
        onCancel={() => setDeletingUser(null)}
      />

      <MobileQrModal open={qrModalOpen} onClose={() => setQrModalOpen(false)} />
    </div>
  );
}
