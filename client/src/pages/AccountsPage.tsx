import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  Pencil,
  Plus,
  Trash2,
  Wallet
} from 'lucide-react';
import {
  ACCOUNT_ENTRY_TYPE_LABELS,
  PAYMENT_METHODS,
  type AccountEntry,
  type AccountEntryType,
  type AccountsSummary,
  type Client,
  type LegalCase
} from '@shared/types';
import { validateAccountEntryInput, type AccountEntryInput } from '@shared/validation';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { api, ApiError } from '../services/api';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import { formatDateAr, todayInputDate } from '../utils/format';

function formatCurrency(amount: number): string {
  return `${new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(amount)} ج.م`;
}

function emptyAccountForm(defaultPaymentMethod = PAYMENT_METHODS[0]): AccountEntryInput {
  return {
    entryNumber: '',
    entryType: 'payment_received',
    title: '',
    amount: 0,
    entryDate: todayInputDate(),
    paymentMethod: defaultPaymentMethod,
    clientId: '',
    caseId: '',
    notes: ''
  };
}

const EMPTY_SUMMARY: AccountsSummary = {
  totalFeesAgreed: 0,
  totalCollected: 0,
  remainingFees: 0,
  totalCaseExpenses: 0,
  totalOfficeExpenses: 0,
  totalExpenses: 0,
  netBalance: 0
};

export function AccountsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [entries, setEntries] = useState<AccountEntry[]>([]);
  const [summary, setSummary] = useState<AccountsSummary>(EMPTY_SUMMARY);
  const [clients, setClients] = useState<Client[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AccountEntry | null>(null);
  const [form, setForm] = useState<AccountEntryInput>(emptyAccountForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deletingEntry, setDeletingEntry] = useState<AccountEntry | null>(null);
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
      const [clientsData, casesData] = await Promise.all([api.clients.list(), api.cases.list()]);
      setClients(clientsData);
      setCases(casesData);
    } catch {
      // ignore
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.accounts.list({
        search,
        entryType: typeFilter,
        clientId: clientFilter
      });
      setEntries(res.entries);
      setSummary(res.summary);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل الحسابات', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, clientFilter, showToast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const openCreateModal = () => {
    setEditingEntry(null);
    setForm({
      ...emptyAccountForm(terms.paymentMethods[0] ?? PAYMENT_METHODS[0]),
      entryNumber: `ACC-2026-${String(entries.length + 1).padStart(3, '0')}`
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (item: AccountEntry) => {
    setEditingEntry(item);
    setForm({
      entryNumber: item.entryNumber,
      entryType: item.entryType,
      title: item.title,
      amount: item.amount,
      entryDate: item.entryDate,
      paymentMethod: item.paymentMethod,
      clientId: item.clientId ?? '',
      caseId: item.caseId ?? '',
      notes: item.notes
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateAccountEntryInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى التحقق من بيانات القيد المالي', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingEntry) {
        await api.accounts.update(editingEntry.id, form);
        showToast('تم تحديث القيد المالي بنجاح');
      } else {
        await api.accounts.create(form);
        showToast('تم تسجيل القيد المالي بنجاح');
      }
      setFormOpen(false);
      loadAccounts();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ القيد المالي', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingEntry) return;
    setDeleting(true);
    try {
      await api.accounts.delete(deletingEntry.id);
      showToast('تم حذف القيد المالي');
      setDeletingEntry(null);
      loadAccounts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف القيد', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const badgeClassForType = (type: AccountEntryType) => {
    if (type === 'payment_received') return 'badge-success';
    if (type === 'fee_agreement') return 'badge-navy';
    if (type === 'case_expense') return 'badge-warning';
    return 'badge-danger';
  };

  return (
    <div>
      <PageHeader
        title="الحسابات والأتعاب والمصروفات"
        subtitle="إدارة اتفاقيات الأتعاب، الدفعات المحصلة، المصروفات القضائية، والمصروفات الإدارية للمكتب."
        actions={
          canAdd ? (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={16} /> قيد مالي جديد
            </button>
          ) : null
        }
      />

      <section className="stats-grid" aria-label="ملخص الحسابات">
        <div className="stat-card">
          <div>
            <div className="stat-value" style={{ fontSize: '1.45rem' }}>{formatCurrency(summary.totalFeesAgreed)}</div>
            <div className="stat-label">إجمالي الأتعاب المتفق عليها</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-navy-50)', color: 'var(--color-navy-700)' }}>
            <Calculator size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value" style={{ fontSize: '1.45rem', color: 'var(--color-success-fg)' }}>
              {formatCurrency(summary.totalCollected)}
            </div>
            <div className="stat-label">إجمالي المحصل</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-success-bg)', color: 'var(--color-success-fg)' }}>
            <ArrowDownLeft size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value" style={{ fontSize: '1.45rem', color: 'var(--color-warning-fg)' }}>
              {formatCurrency(summary.remainingFees)}
            </div>
            <div className="stat-label">المتبقي من الأتعاب</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning-fg)' }}>
            <Wallet size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value" style={{ fontSize: '1.45rem', color: 'var(--color-danger-fg)' }}>
              {formatCurrency(summary.totalExpenses)}
            </div>
            <div className="stat-label">إجمالي المصروفات</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger-fg)' }}>
            <ArrowUpRight size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value" style={{ fontSize: '1.45rem' }}>{formatCurrency(summary.netBalance)}</div>
            <div className="stat-label">صافي الرصيد الفعلي</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-gold-100)', color: 'var(--color-gold-600)' }}>
            <Wallet size={22} />
          </div>
        </div>
      </section>

      {canSearch && (
        <div className="filters-bar">
        <div className="filter-control" style={{ minWidth: 220 }}>
          <label htmlFor="accounts-search">بحث في الحسابات</label>
          <input
            id="accounts-search"
            type="search"
            className="input"
            placeholder="رقم السند، البيان، العميل، القضية..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="accounts-type">نوع القيد</label>
          <select id="accounts-type" className="select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">كل القيود</option>
            <option value="fee_agreement">{ACCOUNT_ENTRY_TYPE_LABELS.fee_agreement}</option>
            <option value="payment_received">{ACCOUNT_ENTRY_TYPE_LABELS.payment_received}</option>
            <option value="case_expense">{ACCOUNT_ENTRY_TYPE_LABELS.case_expense}</option>
            <option value="office_expense">{ACCOUNT_ENTRY_TYPE_LABELS.office_expense}</option>
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="accounts-client">العميل</label>
          <select id="accounts-client" className="select" value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
            <option value="all">جميع العملاء</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
      )}

      <div className="card">
        {loading ? (
          <div className="card-body">جارٍ تحميل القيود المالية...</div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={<Calculator size={24} />}
            title="لا توجد قيود مالية مطابقة"
            description="أضف قيدًا ماليًا جديدًا أو بدّل معايير التصفية."
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة قيد مالي
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>رقم السند</th>
                  <th>النوع</th>
                  <th>البيان</th>
                  <th>المبلغ</th>
                  <th>العميل / القضية</th>
                  <th>طريقة الدفع</th>
                  <th>التاريخ</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((item) => (
                  <tr key={item.id}>
                    <td><span className="badge badge-navy">{item.entryNumber}</span></td>
                    <td>
                      <span className={`badge ${badgeClassForType(item.entryType)}`}>
                        {ACCOUNT_ENTRY_TYPE_LABELS[item.entryType]}
                      </span>
                    </td>
                    <td>
                      <strong>{item.title}</strong>
                      {item.notes && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)' }}>{item.notes}</div>
                      )}
                    </td>
                    <td><strong>{formatCurrency(item.amount)}</strong></td>
                    <td>
                      {item.clientName || 'عام بالمكتب'}
                      {item.caseNumber && (
                        <div>
                          <button
                            type="button"
                            className="link-btn"
                            style={{ fontSize: '0.78rem' }}
                            onClick={() => onNavigate(`/cases/${item.caseId}`)}
                          >
                            {item.caseNumber}
                          </button>
                        </div>
                      )}
                    </td>
                    <td>{item.paymentMethod}</td>
                    <td>{formatDateAr(item.entryDate)}</td>
                    <td>
                      <div className="table-actions">
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            aria-label={`تعديل ${item.entryNumber}`}
                            onClick={() => openEditModal(item)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`حذف ${item.entryNumber}`}
                            onClick={() => setDeletingEntry(item)}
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
        title={editingEntry ? 'تعديل القيد المالي' : 'إضافة قيد مالي جديد'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>إلغاء</button>
            <button type="submit" form="account-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingEntry ? 'حفظ التعديلات' : 'حفظ القيد'}
            </button>
          </>
        }
      >
        <form id="account-form" onSubmit={handleSubmit} className="form-grid" noValidate>
          <FormField label="رقم السند / القيد" required error={errors.entryNumber}>
            <input
              type="text"
              className={`input ${errors.entryNumber ? 'has-error' : ''}`}
              value={form.entryNumber}
              onChange={(e) => setForm({ ...form, entryNumber: e.target.value })}
              placeholder="ACC-2026-007"
            />
          </FormField>

          <FormField label="نوع القيد المالي" required error={errors.entryType}>
            <select
              className="select"
              value={form.entryType}
              onChange={(e) => setForm({ ...form, entryType: e.target.value as AccountEntryType })}
            >
              <option value="fee_agreement">{ACCOUNT_ENTRY_TYPE_LABELS.fee_agreement}</option>
              <option value="payment_received">{ACCOUNT_ENTRY_TYPE_LABELS.payment_received}</option>
              <option value="case_expense">{ACCOUNT_ENTRY_TYPE_LABELS.case_expense}</option>
              <option value="office_expense">{ACCOUNT_ENTRY_TYPE_LABELS.office_expense}</option>
            </select>
          </FormField>

          <FormField label="البيان / الوصف" required fullSpan error={errors.title}>
            <input
              type="text"
              className={`input ${errors.title ? 'has-error' : ''}`}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="مثال: تحصيل الدفعة الثانية من أتعاب القضية"
            />
          </FormField>

          <FormField label="المبلغ (ج.م)" required error={errors.amount}>
            <input
              type="number"
              min={1}
              step="0.01"
              className={`input ${errors.amount ? 'has-error' : ''}`}
              value={form.amount || ''}
              onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
            />
          </FormField>

          <FormField label="تاريخ القيد" required error={errors.entryDate}>
            <input
              type="date"
              className={`input ${errors.entryDate ? 'has-error' : ''}`}
              value={form.entryDate}
              onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
            />
          </FormField>

          <FormField label="طريقة الدفع">
            <select
              className="select"
              value={form.paymentMethod ?? terms.paymentMethods[0] ?? PAYMENT_METHODS[0]}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
            >
              {form.paymentMethod && !terms.paymentMethods.includes(form.paymentMethod) && (
                <option value={form.paymentMethod}>{form.paymentMethod}</option>
              )}
              {terms.paymentMethods.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </FormField>

          <FormField label="العميل المرتبط">
            <select
              className="select"
              value={form.clientId ?? ''}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
            >
              <option value="">مصروف / قيد عام بالمكتب</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </FormField>

          <FormField label="القضية المرتبطة" fullSpan>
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
              <option value="">بدون ربط بقضية محددة</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
              ))}
            </select>
          </FormField>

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
        open={Boolean(deletingEntry)}
        title="تأكيد حذف القيد المالي"
        message={deletingEntry ? `هل أنت متأكد من حذف السند "${deletingEntry.entryNumber}"؟` : ''}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingEntry(null)}
      />
    </div>
  );
}

