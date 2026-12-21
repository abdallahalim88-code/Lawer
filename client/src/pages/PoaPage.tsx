import React, { useCallback, useEffect, useState } from 'react';
import { Archive, FileSignature, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  POA_STATUS_LABELS,
  POA_TYPES,
  type Client,
  type LegalCase,
  type PoaStatus,
  type PowerOfAttorney
} from '@shared/types';
import { validatePoaInput, type PoaInput } from '@shared/validation';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { api, ApiError } from '../services/api';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import { formatDateAr, todayInputDate } from '../utils/format';

function emptyPoaForm(defaultClientId = '', defaultPoaType = POA_TYPES[0]): PoaInput {
  return {
    paperFileNumber: '',
    poaNumber: '',
    poaType: defaultPoaType,
    clientId: defaultClientId,
    clientName: '',
    attorneyName: 'المستشار القانوني للمكتب',
    notaryOffice: '',
    issueDate: todayInputDate(),
    expiryDate: '',
    status: 'active',
    caseId: '',
    physicalArchiveLocation: '',
    electronicDocRef: '',
    notes: ''
  };
}

export function PoaPage({
  initialSearch = '',
  onNavigate
}: {
  initialSearch?: string;
  onNavigate: (path: string) => void;
}) {
  const [poas, setPoas] = useState<PowerOfAttorney[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(initialSearch);
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [archiveFilter, setArchiveFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingPoa, setEditingPoa] = useState<PowerOfAttorney | null>(null);
  const [form, setForm] = useState<PoaInput>(emptyPoaForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deletingPoa, setDeletingPoa] = useState<PowerOfAttorney | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { showToast } = useToast();
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');
  const canSearch = can('canSearch');
  const { terms } = useLookupTerms();

  useEffect(() => {
    setSearch(canSearch ? initialSearch : '');
  }, [initialSearch, canSearch]);

  const loadRefs = useCallback(async () => {
    try {
      const [clientsData, casesData] = await Promise.all([api.clients.list(), api.cases.list()]);
      setClients(clientsData);
      setCases(casesData);
    } catch {
      // ignore
    }
  }, []);

  const loadPoas = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.poa.list({
        search,
        poaType: typeFilter,
        status: statusFilter,
        archiveLocation: archiveFilter
      });
      setPoas(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل التوكيلات', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, statusFilter, archiveFilter, showToast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadPoas();
  }, [loadPoas]);

  const openCreateModal = async () => {
    setEditingPoa(null);
    const defaultClient = clients[0];
    let suggestedPaperNumber = String(poas.length + 1);
    try {
      const next = await api.poa.nextPaperNumber();
      if (next?.nextNumber) suggestedPaperNumber = next.nextNumber;
    } catch {
      // fallback
    }
    setForm({
      ...emptyPoaForm(defaultClient?.id ?? '', terms.poaTypes[0] ?? POA_TYPES[0]),
      paperFileNumber: suggestedPaperNumber,
      clientName: defaultClient?.name ?? '',
      poaNumber: `${1500 + poas.length + 1}/أ لسنة 2026`
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (item: PowerOfAttorney) => {
    setEditingPoa(item);
    setForm({
      paperFileNumber: item.paperFileNumber ?? '',
      poaNumber: item.poaNumber,
      poaType: item.poaType,
      clientId: item.clientId ?? '',
      clientName: item.clientName,
      attorneyName: item.attorneyName,
      notaryOffice: item.notaryOffice,
      issueDate: item.issueDate,
      expiryDate: item.expiryDate,
      status: item.status,
      caseId: item.caseId ?? '',
      physicalArchiveLocation: item.physicalArchiveLocation,
      electronicDocRef: item.electronicDocRef,
      notes: item.notes
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validatePoaInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى التحقق من الحقول المطلوبة للتوكيل', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingPoa) {
        await api.poa.update(editingPoa.id, form);
        showToast('تم تحديث بيانات التوكيل بنجاح');
      } else {
        await api.poa.create(form);
        showToast('تم تسجيل التوكيل بنجاح');
      }
      setFormOpen(false);
      loadPoas();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ التوكيل', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingPoa) return;
    setDeleting(true);
    try {
      await api.poa.delete(deletingPoa.id);
      showToast('تم حذف التوكيل');
      setDeletingPoa(null);
      loadPoas();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف التوكيل', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="بيانات التوكيلات"
        subtitle="تسجيل ومتابعة التوكيلات الرسمية والخاصة وربطها بالعملاء والقضايا وأماكن حفظها."
        actions={
          <>
            {canSearch && (
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/search?tab=poa')}>
                <Search size={16} /> بحث توكيلات سريع
              </button>
            )}
            {canAdd && (
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <Plus size={16} /> توكيل جديد
              </button>
            )}
          </>
        }
      />

      {canSearch && (
        <div className="filters-bar">
        <div className="filter-control" style={{ minWidth: 210 }}>
          <label htmlFor="poa-search">بحث في التوكيلات</label>
          <input
            id="poa-search"
            type="search"
            className="input"
            placeholder="رقم التوكيل، الموكل، الوكيل، جهة التوثيق..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="poa-type">نوع التوكيل</label>
          <select id="poa-type" className="select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">كل الأنواع</option>
            {terms.poaTypes.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="poa-status">الحالة</label>
          <select id="poa-status" className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">كل الحالات</option>
            <option value="active">{POA_STATUS_LABELS.active}</option>
            <option value="expired">{POA_STATUS_LABELS.expired}</option>
            <option value="revoked">{POA_STATUS_LABELS.revoked}</option>
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="poa-archive">مكان الحفظ بالأرشيف الفعلي</label>
          <input
            id="poa-archive"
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
          <div className="card-body">جارٍ تحميل بيانات التوكيلات...</div>
        ) : poas.length === 0 ? (
          <EmptyState
            icon={<FileSignature size={24} />}
            title="لا توجد توكيلات مسجلة"
            description="أضف توكيلاً جديدًا أو بدّل معايير التصفية."
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة توكيل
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
                  <th>رقم التوكيل</th>
                  <th>نوع التوكيل</th>
                  <th>الموكل (العميل)</th>
                  <th>المحامي الوكيل</th>
                  <th>مكتب التوثيق</th>
                  <th>الأرشفة الإلكترونية</th>
                  <th>تاريخ التحرير</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {poas.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="paper-file-cell">
                        <span className="paper-file-number-badge">
                          فايل {p.paperFileNumber || '—'}
                        </span>
                        <div className="paper-file-location-bold">
                          <Archive size={13} />
                          <span>{p.physicalArchiveLocation || 'غير محدد'}</span>
                        </div>
                      </div>
                    </td>
                    <td><span className="badge badge-navy">{p.poaNumber}</span></td>
                    <td>{p.poaType}</td>
                    <td>
                      <strong>{p.clientName}</strong>
                      {p.caseNumber && (
                        <div>
                          <button
                            type="button"
                            className="link-btn"
                            style={{ fontSize: '0.78rem' }}
                            onClick={() => onNavigate(`/cases/${p.caseId}`)}
                          >
                            {p.caseNumber}
                          </button>
                        </div>
                      )}
                    </td>
                    <td>{p.attorneyName}</td>
                    <td>{p.notaryOffice}</td>
                    <td>
                      {p.electronicDocRef ? (
                        <span className="badge badge-gold">{p.electronicDocRef}</span>
                      ) : '—'}
                    </td>
                    <td>{formatDateAr(p.issueDate)}</td>
                    <td>
                      <span className={`badge badge-${p.status === 'active' ? 'success' : p.status === 'expired' ? 'warning' : 'danger'}`}>
                        {POA_STATUS_LABELS[p.status]}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            aria-label={`تعديل ${p.poaNumber}`}
                            onClick={() => openEditModal(p)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`حذف ${p.poaNumber}`}
                            onClick={() => setDeletingPoa(p)}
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
        title={editingPoa ? 'تعديل بيانات التوكيل' : 'تسجيل توكيل جديد'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>إلغاء</button>
            <button type="submit" form="poa-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingPoa ? 'حفظ التعديلات' : 'حفظ التوكيل'}
            </button>
          </>
        }
      >
        <form id="poa-form" onSubmit={handleSubmit} className="form-grid" noValidate>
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

          <FormField label="رقم التوكيل" required error={errors.poaNumber}>
            <input
              type="text"
              className={`input ${errors.poaNumber ? 'has-error' : ''}`}
              value={form.poaNumber}
              onChange={(e) => setForm({ ...form, poaNumber: e.target.value })}
              placeholder="مثال: 1452/أ لسنة 2026"
            />
          </FormField>

          <FormField label="نوع التوكيل" required error={errors.poaType}>
            <select
              className="select"
              value={form.poaType}
              onChange={(e) => setForm({ ...form, poaType: e.target.value })}
            >
              {form.poaType && !terms.poaTypes.includes(form.poaType) && (
                <option value={form.poaType}>{form.poaType}</option>
              )}
              {terms.poaTypes.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </FormField>

          <FormField label="العميل المسجل (اختياري)">
            <select
              className="select"
              value={form.clientId ?? ''}
              onChange={(e) => {
                const cl = clients.find((c) => c.id === e.target.value);
                setForm({
                  ...form,
                  clientId: e.target.value,
                  clientName: cl ? cl.name : form.clientName
                });
              }}
            >
              <option value="">إدخال اسم موكل يدويًا...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </FormField>

          <FormField label="اسم الموكل" required error={errors.clientName}>
            <input
              type="text"
              className={`input ${errors.clientName ? 'has-error' : ''}`}
              value={form.clientName ?? ''}
              onChange={(e) => setForm({ ...form, clientName: e.target.value })}
              placeholder="اسم الموكل بالكامل"
            />
          </FormField>

          <FormField label="المحامي الوكيل" required error={errors.attorneyName}>
            <input
              type="text"
              className={`input ${errors.attorneyName ? 'has-error' : ''}`}
              value={form.attorneyName}
              onChange={(e) => setForm({ ...form, attorneyName: e.target.value })}
            />
          </FormField>

          <FormField label="مكتب التوثيق / الشهر العقاري" required error={errors.notaryOffice}>
            <input
              type="text"
              className={`input ${errors.notaryOffice ? 'has-error' : ''}`}
              value={form.notaryOffice}
              onChange={(e) => setForm({ ...form, notaryOffice: e.target.value })}
              placeholder="مثال: مكتب توثيق جنوب القاهرة"
            />
          </FormField>

          <FormField label="تاريخ التحرير" required error={errors.issueDate}>
            <input
              type="date"
              className={`input ${errors.issueDate ? 'has-error' : ''}`}
              value={form.issueDate}
              onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
            />
          </FormField>

          <FormField label="تاريخ الانتهاء" error={errors.expiryDate}>
            <input
              type="date"
              className="input"
              value={form.expiryDate ?? ''}
              onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
            />
          </FormField>

          <FormField label="حالة التوكيل" required>
            <select
              className="select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as PoaStatus })}
            >
              <option value="active">{POA_STATUS_LABELS.active}</option>
              <option value="expired">{POA_STATUS_LABELS.expired}</option>
              <option value="revoked">{POA_STATUS_LABELS.revoked}</option>
            </select>
          </FormField>

          <FormField label="القضية المرتبطة">
            <select
              className="select"
              value={form.caseId ?? ''}
              onChange={(e) => setForm({ ...form, caseId: e.target.value })}
            >
              <option value="">بدون ربط بقضية محددة</option>
              {cases.map((cs) => (
                <option key={cs.id} value={cs.id}>{cs.caseNumber} — {cs.title}</option>
              ))}
            </select>
          </FormField>

          <div className="archive-split-box">
            <FormField label="مكان الحفظ بالأرشيف الفعلي (رف / درج / صندوق)">
              <input
                type="text"
                className="input"
                value={form.physicalArchiveLocation ?? ''}
                onChange={(e) => setForm({ ...form, physicalArchiveLocation: e.target.value })}
                placeholder="مثال: رف ج-1 / درج 1 / صندوق 01"
              />
            </FormField>
            <FormField label="مرجع الأرشفة الإلكترونية">
              <input
                type="text"
                className="input"
                value={form.electronicDocRef ?? ''}
                onChange={(e) => setForm({ ...form, electronicDocRef: e.target.value })}
                placeholder="اسم الملف الممسوح ضوئيًا (مثال: poa_1452.pdf)"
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
        open={Boolean(deletingPoa)}
        title="تأكيد حذف التوكيل"
        message={deletingPoa ? `هل أنت متأكد من حذف التوكيل رقم "${deletingPoa.poaNumber}"؟` : ''}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingPoa(null)}
      />
    </div>
  );
}

