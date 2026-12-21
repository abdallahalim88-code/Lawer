import React, { useCallback, useEffect, useState } from 'react';
import { Eye, FileText, Pencil, Plus, Printer, Search, Trash2, Users } from 'lucide-react';
import type { Client, ClientFullReportData, OfficeBranding } from '@shared/types';
import { validateClientInput, type ClientInput } from '@shared/validation';
import { api, ApiError } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { PrintClientReportModal } from '../components/PrintClientReportModal';
import { EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import { formatDateAr, todayInputDate } from '../utils/format';

function emptyClientForm(): ClientInput {
  return {
    name: '',
    fileNumber: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    createdAt: todayInputDate()
  };
}

export function ClientsPage({
  branding,
  initialSearch = '',
  onNavigate
}: {
  branding: OfficeBranding;
  initialSearch?: string;
  onNavigate: (path: string) => void;
}) {
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');
  const canSearch = can('canSearch');
  const canPrint = can('canPrint');

  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState(canSearch ? initialSearch : '');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [form, setForm] = useState<ClientInput>(emptyClientForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [viewingClient, setViewingClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [clientReportData, setClientReportData] = useState<ClientFullReportData | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const { showToast } = useToast();

  const openClientReport = async (client: Client) => {
    setReportModalOpen(true);
    setClientReportData(null);
    setLoadingReport(true);
    try {
      const data = await api.reports.clientReport(client.id);
      setClientReportData(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل تقرير العميل', 'error');
      setReportModalOpen(false);
    } finally {
      setLoadingReport(false);
    }
  };

  useEffect(() => {
    setSearch(canSearch ? initialSearch : '');
  }, [initialSearch, canSearch]);

  const loadClients = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.clients.list(search);
      setClients(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل قائمة العملاء', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, showToast]);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  const openCreateModal = () => {
    setEditingClient(null);
    setForm({
      ...emptyClientForm(),
      fileNumber: `CL-2026-${String(clients.length + 1).padStart(3, '0')}`
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (client: Client) => {
    setEditingClient(client);
    setForm({
      name: client.name,
      fileNumber: client.fileNumber,
      phone: client.phone,
      email: client.email,
      address: client.address,
      notes: client.notes,
      createdAt: client.createdAt
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateClientInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى استكمال الحقول المطلوبة بشكل صحيح', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingClient) {
        await api.clients.update(editingClient.id, form);
        showToast('تم تحديث بيانات العميل بنجاح');
      } else {
        await api.clients.create(form);
        showToast('تمت إضافة العميل بنجاح');
      }
      setFormOpen(false);
      loadClients();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      showToast(err instanceof Error ? err.message : 'تعذر حفظ بيانات العميل', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingClient) return;
    setDeleting(true);
    try {
      await api.clients.delete(deletingClient.id);
      showToast('تم حذف ملف العميل');
      setDeletingClient(null);
      loadClients();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف العميل', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="بيانات العملاء"
        subtitle="سجل العملاء وملفاتهم المرتبطة بالقضايا والتوكيلات والمستندات."
        actions={
          <>
            {canPrint && (
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => onNavigate('/reports?mode=all-clients')}
              >
                <Printer size={16} /> تقرير كل العملاء
              </button>
            )}
            {canAdd && (
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <Plus size={16} /> إضافة عميل جديد
              </button>
            )}
          </>
        }
      />

      {canSearch && (
        <div className="filters-bar">
          <div className="filter-control" style={{ maxWidth: 420 }}>
            <label htmlFor="clients-search">بحث في العملاء</label>
            <div style={{ position: 'relative' }}>
              <input
                id="clients-search"
                type="search"
                className="input"
                placeholder="ابحث بالاسم، رقم الملف، الهاتف، أو البريد..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          {search && (
            <button type="button" className="btn btn-secondary" onClick={() => setSearch('')}>
              مسح البحث
            </button>
          )}
        </div>
      )}

      <div className="card">
        {loading ? (
          <div className="card-body">جارٍ تحميل العملاء...</div>
        ) : clients.length === 0 ? (
          <EmptyState
            icon={<Users size={24} />}
            title={search ? 'لا توجد نتائج مطابقة للبحث' : 'لا يوجد عملاء مسجلون بعد'}
            description={search ? 'جرّب تغيير عبارة البحث أو مسح الفلتر.' : 'أضف أول عميل تجريبي لربطه بالقضايا والأرشيف.'}
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة عميل
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>رقم الملف</th>
                  <th>الاسم</th>
                  <th>الهاتف</th>
                  <th>البريد الإلكتروني</th>
                  <th>العنوان</th>
                  <th>القضايا / المستندات</th>
                  <th>تاريخ الإنشاء</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  <tr key={client.id}>
                    <td>
                      <span className="badge badge-navy">{client.fileNumber}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setViewingClient(client)}
                      >
                        {client.name}
                      </button>
                    </td>
                    <td dir="ltr" style={{ textAlign: 'end' }}>{client.phone}</td>
                    <td>{client.email || '—'}</td>
                    <td>{client.address || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="badge badge-gold"
                          style={{ cursor: 'pointer' }}
                          onClick={() => onNavigate(`/cases?clientId=${client.id}`)}
                        >
                          {client.casesCount ?? 0} قضية
                        </button>
                        <button
                          type="button"
                          className="badge badge-neutral"
                          style={{ cursor: 'pointer' }}
                          onClick={() => onNavigate(`/archive?clientId=${client.id}`)}
                        >
                          {client.documentsCount ?? 0} مستند
                        </button>
                      </div>
                    </td>
                    <td>{formatDateAr(client.createdAt)}</td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm btn-icon"
                          title="عرض التفاصيل"
                          aria-label={`عرض ${client.name}`}
                          onClick={() => setViewingClient(client)}
                        >
                          <Eye size={15} />
                        </button>
                        {canPrint && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            title="تقرير شامل للعميل"
                            aria-label={`تقرير ${client.name}`}
                            onClick={() => void openClientReport(client)}
                          >
                            <FileText size={15} />
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            title="تعديل"
                            aria-label={`تعديل ${client.name}`}
                            onClick={() => openEditModal(client)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            title="حذف"
                            aria-label={`حذف ${client.name}`}
                            onClick={() => setDeletingClient(client)}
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

      {/* Add/Edit Client Modal */}
      <Modal
        open={formOpen}
        title={editingClient ? 'تعديل بيانات العميل' : 'إضافة عميل جديد'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>
              إلغاء
            </button>
            <button type="submit" form="client-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingClient ? 'حفظ التعديلات' : 'إضافة العميل'}
            </button>
          </>
        }
      >
        <form id="client-form" onSubmit={handleSubmit} className="form-grid" noValidate>
          <FormField label="اسم العميل" required error={errors.name}>
            <input
              type="text"
              className={`input ${errors.name ? 'has-error' : ''}`}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="مثال: شركة الأمل للتجارة (تجريبي)"
            />
          </FormField>

          <FormField label="رقم الملف" required error={errors.fileNumber}>
            <input
              type="text"
              className={`input ${errors.fileNumber ? 'has-error' : ''}`}
              value={form.fileNumber}
              onChange={(e) => setForm({ ...form, fileNumber: e.target.value })}
              placeholder="CL-2026-006"
            />
          </FormField>

          <FormField label="رقم الهاتف" required error={errors.phone}>
            <input
              type="tel"
              className={`input ${errors.phone ? 'has-error' : ''}`}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="0550000000"
            />
          </FormField>

          <FormField label="البريد الإلكتروني" error={errors.email}>
            <input
              type="email"
              className={`input ${errors.email ? 'has-error' : ''}`}
              value={form.email ?? ''}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="client@demo.local"
            />
          </FormField>

          <FormField label="العنوان" error={errors.address}>
            <input
              type="text"
              className="input"
              value={form.address ?? ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="المدينة - الحي - الشارع"
            />
          </FormField>

          <FormField label="تاريخ الإنشاء" error={errors.createdAt}>
            <input
              type="date"
              className="input"
              value={form.createdAt ?? ''}
              onChange={(e) => setForm({ ...form, createdAt: e.target.value })}
            />
          </FormField>

          <FormField label="ملاحظات" fullSpan>
            <textarea
              rows={3}
              className="textarea"
              value={form.notes ?? ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="ملاحظات عامة أو تفاصيل تعاقدية تجريبية..."
            />
          </FormField>
        </form>
      </Modal>

      {/* Client Preview Modal */}
      <Modal
        open={Boolean(viewingClient)}
        title="بطاقة العميل"
        onClose={() => setViewingClient(null)}
        footer={
          viewingClient && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const id = viewingClient.id;
                  setViewingClient(null);
                  onNavigate(`/cases?clientId=${id}`);
                }}
              >
                <Search size={15} /> قضايا العميل
              </button>
              {canEdit && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const c = viewingClient;
                    setViewingClient(null);
                    openEditModal(c);
                  }}
                >
                  تعديل البيانات
                </button>
              )}
            </>
          )
        }
      >
        {viewingClient && (
          <div className="list-stack">
            <div className="list-row">
              <strong>الاسم:</strong>
              <span>{viewingClient.name}</span>
            </div>
            <div className="list-row">
              <strong>رقم الملف:</strong>
              <span className="badge badge-navy">{viewingClient.fileNumber}</span>
            </div>
            <div className="list-row">
              <strong>الهاتف:</strong>
              <span dir="ltr">{viewingClient.phone}</span>
            </div>
            <div className="list-row">
              <strong>البريد الإلكتروني:</strong>
              <span>{viewingClient.email || '—'}</span>
            </div>
            <div className="list-row">
              <strong>العنوان:</strong>
              <span>{viewingClient.address || '—'}</span>
            </div>
            <div className="list-row">
              <strong>تاريخ الإنشاء:</strong>
              <span>{formatDateAr(viewingClient.createdAt)}</span>
            </div>
            <div className="list-row" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <strong>ملاحظات:</strong>
              <p style={{ margin: '4px 0 0', color: 'var(--color-ink-secondary)' }}>
                {viewingClient.notes || 'لا توجد ملاحظات مسجلة.'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingClient)}
        title="تأكيد حذف العميل"
        message={
          deletingClient
            ? `هل أنت متأكد من حذف ملف العميل "${deletingClient.name}" (${deletingClient.fileNumber})؟`
            : ''
        }
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingClient(null)}
      />

      <PrintClientReportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        branding={branding}
        report={clientReportData}
        loading={loadingReport}
      />
    </div>
  );
}
