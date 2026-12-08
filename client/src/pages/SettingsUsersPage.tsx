import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Users
} from 'lucide-react';
import { USER_ROLE_LABELS, type DemoUser, type OfficeBranding, type UserRole } from '@shared/types';
import { validateDemoUserInput, type DemoUserInput } from '@shared/validation';
import { api, ApiError } from '../services/api';
import BrandingEditorSection from '../components/BrandingEditorSection';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader, RoleBadge } from '../components/UiPrimitives';

interface UserFormState extends DemoUserInput {
  isActive: boolean;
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
    isActive: true
  };
}

export function SettingsUsersPage({
  currentUser,
  branding,
  onBrandingUpdated,
  onUserUpdated,
  onNavigate
}: {
  currentUser: DemoUser;
  branding: OfficeBranding;
  onBrandingUpdated: (next: OfficeBranding) => void;
  onUserUpdated: (user: DemoUser) => void;
  onNavigate: (path: string) => void;
}) {
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<DemoUser | null>(null);
  const [form, setForm] = useState<UserFormState>(emptyUserForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deletingUser, setDeletingUser] = useState<DemoUser | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  // Change own password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const { showToast } = useToast();
  const isAdmin = currentUser.role === 'admin' || currentUser.role === 'maintenance';

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.users.list();
      setUsers(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل المستخدمين', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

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
      isActive: u.isActive
    });
    setErrors({});
    setFormOpen(true);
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

  const handleClearDemoData = async () => {
    setClearing(true);
    try {
      const res = await api.clearDemoData();
      showToast(res.message);
      setClearConfirmOpen(false);
      onNavigate('/');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تفريغ البيانات', 'error');
    } finally {
      setClearing(false);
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
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setClearConfirmOpen(true)}
              >
                <Trash2 size={16} /> تفريغ البيانات التجريبية وتصفير العداد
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
              <BrandingEditorSection branding={branding} onBrandingUpdated={onBrandingUpdated} />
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

        {/* System Handover & Reset Card */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <AlertTriangle size={18} color="var(--color-warning-fg)" />
              تهيئة النظام قبل التسليم للمكتب
            </h3>
          </div>
          <div className="card-body">
            <p style={{ marginTop: 0, fontSize: '0.9rem', color: 'var(--color-ink-secondary)', lineHeight: 1.7 }}>
              عند تسليم النظام للعمل الفعلي في المكتب، يمكنك تفريغ جميع البيانات التجريبية (العملاء، القضايا، التوكيلات، الأعمال الإدارية، الحسابات، الجلسات، والمهام والأرشيف) مع <strong>تصفير عداد رقم الفايل الورقي</strong> ليبدأ التسلسل التلقائي من الرقم <strong>(1)</strong> مع الإبقاء على حسابات المستخدمين وكلمات المرور.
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
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setClearConfirmOpen(true)}
                >
                  <Trash2 size={16} /> تفريغ البيانات التجريبية وتصفير العداد
                </button>
              </div>
            ) : (
              <div className="badge badge-warning">هذه العملية متاحة لمدير المكتب فقط</div>
            )}
          </div>
        </section>
      </div>

      {/* Users Table */}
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
                  <th>الحالة</th>
                  {isAdmin && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><span className="badge badge-navy" dir="ltr">{u.username}</span></td>
                    <td><strong>{u.fullName}</strong></td>
                    <td>{u.email}</td>
                    <td dir="ltr" style={{ textAlign: 'end' }}>{u.phone || '—'}</td>
                    <td><RoleBadge role={u.role} /></td>
                    <td>{u.specialty || '—'}</td>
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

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
              onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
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
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingUser)}
        title="تأكيد حذف المستخدم"
        message={deletingUser ? `هل أنت متأكد من حذف المستخدم "${deletingUser.fullName}"؟` : ''}
        onConfirm={handleDelete}
        onCancel={() => setDeletingUser(null)}
      />

      <ConfirmDialog
        open={clearConfirmOpen}
        title="تأكيد تفريغ البيانات التجريبية وتصفير العداد"
        message="سيتم حذف جميع العملاء والقضايا والتوكيلات والأعمال الإدارية والحسابات والجلسات والمهام والأرشيف وتصفير عداد رقم الفايل ليبدأ التسلسل التلقائي من (1). لن يتم حذف حسابات المستخدمين. هل تريد المتابعة؟"
        confirmLabel="نعم، تفريغ وتصفير العداد"
        loading={clearing}
        onConfirm={handleClearDemoData}
        onCancel={() => setClearConfirmOpen(false)}
      />
    </div>
  );
}
