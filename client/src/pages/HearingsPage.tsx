import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Hearing, LegalCase } from '@shared/types';
import { validateHearingInput, type HearingInput } from '@shared/validation';
import { api, ApiError } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import { formatDateAr, formatDateTimeAr, todayInputDate } from '../utils/format';

function emptyHearingForm(defaultCaseId = '', defaultCourt = ''): HearingInput {
  return {
    caseId: defaultCaseId,
    court: defaultCourt,
    sessionDateTime: `${todayInputDate()}T09:30`,
    outcome: '',
    nextSessionDate: '',
    notes: ''
  };
}

export function HearingsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');
  const canSearch = can('canSearch');

  const [hearings, setHearings] = useState<Hearing[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [loading, setLoading] = useState(true);

  const [timeFilter, setTimeFilter] = useState<'all' | 'upcoming' | 'past'>('all');
  const [caseFilter, setCaseFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingHearing, setEditingHearing] = useState<Hearing | null>(null);
  const [form, setForm] = useState<HearingInput>(emptyHearingForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deletingHearing, setDeletingHearing] = useState<Hearing | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { showToast } = useToast();

  const loadCases = useCallback(async () => {
    try {
      const list = await api.cases.list();
      setCases(list);
    } catch {
      // ignore
    }
  }, []);

  const loadHearings = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.hearings.list({
        timeFilter,
        caseId: caseFilter,
        search
      });
      setHearings(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل سجل الجلسات', 'error');
    } finally {
      setLoading(false);
    }
  }, [timeFilter, caseFilter, search, showToast]);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  useEffect(() => {
    loadHearings();
  }, [loadHearings]);

  const openCreateModal = () => {
    const firstCase = cases[0];
    setEditingHearing(null);
    setForm(emptyHearingForm(firstCase?.id ?? '', firstCase?.court ?? ''));
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (h: Hearing) => {
    setEditingHearing(h);
    setForm({
      caseId: h.caseId,
      court: h.court,
      sessionDateTime: h.sessionDateTime.slice(0, 16),
      outcome: h.outcome,
      nextSessionDate: h.nextSessionDate,
      notes: h.notes
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateHearingInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى استكمال الحقول المطلوبة للجلسة', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingHearing) {
        await api.hearings.update(editingHearing.id, form);
        showToast('تم تحديث بيانات الجلسة');
      } else {
        await api.hearings.create(form);
        showToast('تمت إضافة الجلسة بنجاح');
      }
      setFormOpen(false);
      loadHearings();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الجلسة', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingHearing) return;
    setDeleting(true);
    try {
      await api.hearings.delete(deletingHearing.id);
      showToast('تم حذف الجلسة');
      setDeletingHearing(null);
      loadHearings();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الجلسة', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="سجل الجلسات والمواعيد"
        subtitle="متابعة الجلسات القضائية ونتائجها وتواريخ الجلسات القادمة."
        actions={
          canAdd ? (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={16} /> تسجيل جلسة
            </button>
          ) : null
        }
      />

      {canSearch && (
        <div className="filters-bar">
          <div className="filter-control" style={{ minWidth: 210 }}>
            <label htmlFor="hearings-search">بحث في الجلسات</label>
            <input
              id="hearings-search"
              type="search"
              className="input"
              placeholder="القضية، المحكمة، النتيجة..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="filter-control">
            <label htmlFor="hearings-time">الفترة</label>
            <select
              id="hearings-time"
              className="select"
              value={timeFilter}
              onChange={(e) => setTimeFilter(e.target.value as 'all' | 'upcoming' | 'past')}
            >
              <option value="all">كل الجلسات</option>
              <option value="upcoming">الجلسات القادمة</option>
              <option value="past">الجلسات السابقة</option>
            </select>
          </div>

          <div className="filter-control">
            <label htmlFor="hearings-case">القضية</label>
            <select id="hearings-case" className="select" value={caseFilter} onChange={(e) => setCaseFilter(e.target.value)}>
              <option value="all">جميع القضايا</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="card">
        {loading ? (
          <div className="card-body">جارٍ تحميل الجلسات...</div>
        ) : hearings.length === 0 ? (
          <EmptyState
            icon={<CalendarClock size={24} />}
            title="لا توجد جلسات مسجلة"
            description="أضف جلسة جديدة أو غيّر مرشحات البحث."
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة جلسة
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>القضية</th>
                  <th>المحكمة</th>
                  <th>تاريخ ووقت الجلسة</th>
                  <th>النتيجة</th>
                  <th>الجلسة القادمة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {hearings.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <button type="button" className="link-btn" onClick={() => onNavigate(`/cases/${h.caseId}`)}>
                        {h.caseNumber} — {h.caseTitle}
                      </button>
                    </td>
                    <td>{h.court}</td>
                    <td>
                      <span className="badge badge-navy">{formatDateTimeAr(h.sessionDateTime)}</span>
                    </td>
                    <td>{h.outcome || '—'}</td>
                    <td>{h.nextSessionDate ? formatDateAr(h.nextSessionDate) : '—'}</td>
                    <td>
                      <div className="table-actions">
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            aria-label={`تعديل جلسة ${h.caseNumber}`}
                            onClick={() => openEditModal(h)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`حذف جلسة ${h.caseNumber}`}
                            onClick={() => setDeletingHearing(h)}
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
        title={editingHearing ? 'تعديل بيانات الجلسة' : 'تسجيل جلسة جديدة'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>إلغاء</button>
            <button type="submit" form="hearing-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingHearing ? 'حفظ التعديلات' : 'حفظ الجلسة'}
            </button>
          </>
        }
      >
        <form id="hearing-form" onSubmit={handleSubmit} className="form-grid" noValidate>
          <FormField label="القضية" required error={errors.caseId}>
            <select
              className={`select ${errors.caseId ? 'has-error' : ''}`}
              value={form.caseId}
              onChange={(e) => {
                const selectedCase = cases.find((c) => c.id === e.target.value);
                setForm({
                  ...form,
                  caseId: e.target.value,
                  court: selectedCase ? selectedCase.court : form.court
                });
              }}
            >
              <option value="">اختر القضية...</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
              ))}
            </select>
          </FormField>

          <FormField label="المحكمة" required error={errors.court}>
            <input
              type="text"
              className={`input ${errors.court ? 'has-error' : ''}`}
              value={form.court}
              onChange={(e) => setForm({ ...form, court: e.target.value })}
            />
          </FormField>

          <FormField label="تاريخ ووقت الجلسة" required error={errors.sessionDateTime}>
            <input
              type="datetime-local"
              className={`input ${errors.sessionDateTime ? 'has-error' : ''}`}
              value={form.sessionDateTime}
              onChange={(e) => setForm({ ...form, sessionDateTime: e.target.value })}
            />
          </FormField>

          <FormField label="تاريخ الجلسة القادمة" error={errors.nextSessionDate}>
            <input
              type="date"
              className="input"
              value={form.nextSessionDate ?? ''}
              onChange={(e) => setForm({ ...form, nextSessionDate: e.target.value })}
            />
          </FormField>

          <FormField label="نتيجة الجلسة" fullSpan>
            <input
              type="text"
              className="input"
              value={form.outcome ?? ''}
              onChange={(e) => setForm({ ...form, outcome: e.target.value })}
              placeholder="مثال: تأجيل لتقديم مذكرة الرد أو حكم ابتدائي..."
            />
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
        open={Boolean(deletingHearing)}
        title="تأكيد حذف الجلسة"
        message={
          deletingHearing
            ? `هل أنت متأكد من حذف جلسة القضية ${deletingHearing.caseNumber} في ${deletingHearing.court}؟`
            : ''
        }
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingHearing(null)}
      />
    </div>
  );
}
