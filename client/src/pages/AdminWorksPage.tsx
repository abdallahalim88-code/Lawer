import React, { useCallback, useEffect, useState } from 'react';
import { Archive, CheckCircle2, ClipboardList, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  ADMIN_WORK_STATUS_LABELS,
  ADMIN_WORK_TYPES,
  type AdminWork,
  type AdminWorkStatus,
  type Client,
  type DemoUser,
  type LegalCase
} from '@shared/types';
import { validateAdminWorkInput, type AdminWorkInput } from '@shared/validation';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { api, ApiError } from '../services/api';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import { formatDateAr, todayInputDate } from '../utils/format';

function emptyWorkForm(defaultAssignee = '', defaultWorkType = ADMIN_WORK_TYPES[0]): AdminWorkInput {
  return {
    paperFileNumber: '',
    workNumber: '',
    title: '',
    workType: defaultWorkType,
    authority: '',
    assignedTo: defaultAssignee,
    clientId: '',
    caseId: '',
    workDate: todayInputDate(),
    dueDate: '',
    status: 'pending',
    physicalArchiveLocation: '',
    electronicDocRef: '',
    notes: ''
  };
}

export function AdminWorksPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [works, setWorks] = useState<AdminWork[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [archiveFilter, setArchiveFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingWork, setEditingWork] = useState<AdminWork | null>(null);
  const [form, setForm] = useState<AdminWorkInput>(emptyWorkForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deletingWork, setDeletingWork] = useState<AdminWork | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { showToast } = useToast();
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');
  const canSearch = can('canSearch');
  const { terms } = useLookupTerms();

  const loadRefs = useCallback(async () => {
    try {
      const [clientsData, casesData, usersData] = await Promise.all([
        api.clients.list(),
        api.cases.list(),
        api.users.list()
      ]);
      setClients(clientsData);
      setCases(casesData);
      setUsers(usersData);
    } catch {
      // ignore
    }
  }, []);

  const loadWorks = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.adminWorks.list({
        search,
        workType: typeFilter,
        status: statusFilter,
        archiveLocation: archiveFilter
      });
      setWorks(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل الأعمال الإدارية', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, statusFilter, archiveFilter, showToast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadWorks();
  }, [loadWorks]);

  const openCreateModal = async () => {
    setEditingWork(null);
    let suggestedPaperNumber = String(works.length + 1);
    try {
      const next = await api.adminWorks.nextPaperNumber();
      if (next?.nextNumber) suggestedPaperNumber = next.nextNumber;
    } catch {
      // fallback
    }
    setForm({
      ...emptyWorkForm(users[0]?.fullName ?? '', terms.adminWorkTypes[0] ?? ADMIN_WORK_TYPES[0]),
      paperFileNumber: suggestedPaperNumber,
      workNumber: `ADM-2026-${String(works.length + 1).padStart(3, '0')}`
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (item: AdminWork) => {
    setEditingWork(item);
    setForm({
      paperFileNumber: item.paperFileNumber ?? '',
      workNumber: item.workNumber,
      title: item.title,
      workType: item.workType,
      authority: item.authority,
      assignedTo: item.assignedTo,
      clientId: item.clientId ?? '',
      caseId: item.caseId ?? '',
      workDate: item.workDate,
      dueDate: item.dueDate,
      status: item.status,
      physicalArchiveLocation: item.physicalArchiveLocation,
      electronicDocRef: item.electronicDocRef,
      notes: item.notes
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateAdminWorkInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى التحقق من الحقول المطلوبة للعمل الإداري', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingWork) {
        await api.adminWorks.update(editingWork.id, form);
        showToast('تم تحديث العمل الإداري بنجاح');
      } else {
        await api.adminWorks.create(form);
        showToast('تم تسجيل العمل الإداري بنجاح');
      }
      setFormOpen(false);
      loadWorks();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ العمل الإداري', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCompleted = async (w: AdminWork) => {
    const nextStatus: AdminWorkStatus = w.status === 'completed' ? 'in_progress' : 'completed';
    try {
      await api.adminWorks.update(w.id, {
        workNumber: w.workNumber,
        title: w.title,
        workType: w.workType,
        authority: w.authority,
        assignedTo: w.assignedTo,
        clientId: w.clientId,
        caseId: w.caseId,
        workDate: w.workDate,
        dueDate: w.dueDate,
        status: nextStatus,
        physicalArchiveLocation: w.physicalArchiveLocation,
        electronicDocRef: w.electronicDocRef,
        notes: w.notes
      });
      showToast(nextStatus === 'completed' ? 'تم إنجاز العمل الإداري' : 'تمت إعادة العمل لقيد التنفيذ');
      loadWorks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث الحالة', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deletingWork) return;
    setDeleting(true);
    try {
      await api.adminWorks.delete(deletingWork.id);
      showToast('تم حذف العمل الإداري');
      setDeletingWork(null);
      loadWorks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف العمل الإداري', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="الأعمال الإدارية والمأموريات"
        subtitle="متابعة الإعلانات، مأموريات المحاكم، الشهر العقاري، السجل التجاري، وأماكن حفظ ملفاتها."
        actions={
          <>
            {canSearch && (
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/search?tab=admin-works')}>
                <Search size={16} /> بحث أعمال إدارية
              </button>
            )}
            {canAdd && (
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <Plus size={16} /> عمل إداري جديد
              </button>
            )}
          </>
        }
      />

      {canSearch && (
        <div className="filters-bar">
        <div className="filter-control" style={{ minWidth: 210 }}>
          <label htmlFor="works-search">بحث في الأعمال الإدارية</label>
          <input
            id="works-search"
            type="search"
            className="input"
            placeholder="الرقم، الموضوع، الجهة، المكلف..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="works-type">النوع</label>
          <select id="works-type" className="select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">كل الأنواع</option>
            {terms.adminWorkTypes.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="works-status">الحالة</label>
          <select id="works-status" className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">كل الحالات</option>
            <option value="pending">{ADMIN_WORK_STATUS_LABELS.pending}</option>
            <option value="in_progress">{ADMIN_WORK_STATUS_LABELS.in_progress}</option>
            <option value="completed">{ADMIN_WORK_STATUS_LABELS.completed}</option>
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="works-archive">مكان الحفظ بالأرشيف الفعلي</label>
          <input
            id="works-archive"
            type="search"
            className="input"
            placeholder="رف / درج / صندوق..."
            value={archiveFilter}
            onChange={(e) => setArchiveFilter(e.target.value)}
          />
        </div>
      </div>
      )}

      <div className="card">
        {loading ? (
          <div className="card-body">جارٍ تحميل الأعمال الإدارية...</div>
        ) : works.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={24} />}
            title="لا توجد أعمال إدارية مطابقة"
            description="أضف عملاً إداريًا جديدًا أو بدّل معايير التصفية."
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة عمل إداري
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>رقم الفايل ومكان الحفظ</th>
                  <th>رقم العمل</th>
                  <th>الموضوع</th>
                  <th>النوع</th>
                  <th>الجهة المختصة</th>
                  <th>المكلف بالتنفيذ</th>
                  <th>التاريخ</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {works.map((w) => (
                  <tr key={w.id}>
                    <td>
                      <div className="paper-file-cell">
                        <span className="paper-file-number-badge">
                          فايل {w.paperFileNumber || '—'}
                        </span>
                        <div className="paper-file-location-bold">
                          <Archive size={13} />
                          <span>{w.physicalArchiveLocation || 'غير محدد'}</span>
                        </div>
                      </div>
                    </td>
                    <td><span className="badge badge-navy">{w.workNumber}</span></td>
                    <td>
                      <strong>{w.title}</strong>
                      {(w.clientName || w.caseNumber) && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)' }}>
                          {w.clientName}
                          {w.caseNumber ? ` • ${w.caseNumber}` : ''}
                        </div>
                      )}
                    </td>
                    <td>{w.workType}</td>
                    <td>{w.authority}</td>
                    <td>{w.assignedTo}</td>
                    <td>{formatDateAr(w.workDate)}</td>
                    <td>
                      <span className={`badge badge-${w.status === 'completed' ? 'success' : w.status === 'in_progress' ? 'navy' : 'warning'}`}>
                        {ADMIN_WORK_STATUS_LABELS[w.status]}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            title={w.status === 'completed' ? 'إعادة الفتح' : 'تعليم كمنجز'}
                            aria-label={`إنجاز ${w.workNumber}`}
                            onClick={() => handleToggleCompleted(w)}
                          >
                            <CheckCircle2 size={15} />
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            aria-label={`تعديل ${w.workNumber}`}
                            onClick={() => openEditModal(w)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`حذف ${w.workNumber}`}
                            onClick={() => setDeletingWork(w)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={formOpen}
        title={editingWork ? 'تعديل العمل الإداري' : 'إضافة عمل إداري جديد'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>إلغاء</button>
            <button type="submit" form="admin-work-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingWork ? 'حفظ التعديلات' : 'حفظ العمل الإداري'}
            </button>
          </>
        }
      >
        <form id="admin-work-form" onSubmit={handleSubmit} className="form-grid" noValidate>
          <FormField label="رقم الفايل الورقي / التسلسل (يتولد تلقائياً ويمكن تعديله)" error={errors.paperFileNumber}>
            <input
              type="text"
              className={`input ${errors.paperFileNumber ? 'has-error' : ''}`}
              style={{ fontWeight: 700 }}
              value={form.paperFileNumber ?? ''}
              onChange={(e) => setForm({ ...form, paperFileNumber: e.target.value })}
              placeholder="1"
            />
          </FormField>

          <FormField label="رقم العمل الإداري" required error={errors.workNumber}>
            <input
              type="text"
              className={`input ${errors.workNumber ? 'has-error' : ''}`}
              value={form.workNumber}
              onChange={(e) => setForm({ ...form, workNumber: e.target.value })}
              placeholder="ADM-2026-005"
            />
          </FormField>

          <FormField label="نوع العمل الإداري" required error={errors.workType}>
            <select
              className="select"
              value={form.workType}
              onChange={(e) => setForm({ ...form, workType: e.target.value })}
            >
              {form.workType && !terms.adminWorkTypes.includes(form.workType) && (
                <option value={form.workType}>{form.workType}</option>
              )}
              {terms.adminWorkTypes.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </FormField>

          <FormField label="موضوع العمل الإداري" required fullSpan error={errors.title}>
            <input
              type="text"
              className={`input ${errors.title ? 'has-error' : ''}`}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="مثال: استخراج شهادة تصرفات عقارية أو إعلان محضرين"
            />
          </FormField>

          <FormField label="الجهة المختصة" required error={errors.authority}>
            <input
              type="text"
              className={`input ${errors.authority ? 'has-error' : ''}`}
              value={form.authority}
              onChange={(e) => setForm({ ...form, authority: e.target.value })}
              placeholder="مثال: قلم المحضرين / الشهر العقاري"
            />
          </FormField>

          <FormField label="المكلف بالتنفيذ" required error={errors.assignedTo}>
            <input
              type="text"
              className={`input ${errors.assignedTo ? 'has-error' : ''}`}
              value={form.assignedTo}
              onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
              placeholder="اسم المحامي أو المندوب"
            />
          </FormField>

          <FormField label="العميل المرتبط">
            <select
              className="select"
              value={form.clientId ?? ''}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
            >
              <option value="">بدون ربط بعميل</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </FormField>

          <FormField label="القضية المرتبطة">
            <select
              className="select"
              value={form.caseId ?? ''}
              onChange={(e) => {
                const cs = cases.find((item) => item.id === e.target.value);
                setForm({
                  ...form,
                  caseId: e.target.value,
                  clientId: cs ? cs.clientId : form.clientId
                });
              }}
            >
              <option value="">بدون ربط بقضية</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
              ))}
            </select>
          </FormField>

          <FormField label="تاريخ العمل" required error={errors.workDate}>
            <input
              type="date"
              className={`input ${errors.workDate ? 'has-error' : ''}`}
              value={form.workDate}
              onChange={(e) => setForm({ ...form, workDate: e.target.value })}
            />
          </FormField>

          <FormField label="موعد الإنجاز المستهدف" error={errors.dueDate}>
            <input
              type="date"
              className="input"
              value={form.dueDate ?? ''}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
          </FormField>

          <FormField label="الحالة" required>
            <select
              className="select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as AdminWorkStatus })}
            >
              <option value="pending">{ADMIN_WORK_STATUS_LABELS.pending}</option>
              <option value="in_progress">{ADMIN_WORK_STATUS_LABELS.in_progress}</option>
              <option value="completed">{ADMIN_WORK_STATUS_LABELS.completed}</option>
            </select>
          </FormField>

          <div className="archive-split-box">
            <FormField label="مكان الحفظ بالأرشيف الفعلي (رف / درج / صندوق)">
              <input
                type="text"
                className="input"
                value={form.physicalArchiveLocation ?? ''}
                onChange={(e) => setForm({ ...form, physicalArchiveLocation: e.target.value })}
                placeholder="مثال: رف د-1 / درج 2 / صندوق 07"
              />
            </FormField>
            <FormField label="مرجع الأرشفة الإلكترونية">
              <input
                type="text"
                className="input"
                value={form.electronicDocRef ?? ''}
                onChange={(e) => setForm({ ...form, electronicDocRef: e.target.value })}
                placeholder="مثال: إيصال_إعلان_001.pdf"
              />
            </FormField>
          </div>

          <FormField label="ملاحظات" fullSpan>
            <textarea
              rows={2}
              className="textarea"
              value={form.notes ?? ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingWork)}
        title="تأكيد حذف العمل الإداري"
        message={deletingWork ? `هل أنت متأكد من حذف "${deletingWork.title}"؟` : ''}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingWork(null)}
      />
    </div>
  );
}

