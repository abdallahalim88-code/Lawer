import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Briefcase,
  Eye,
  FolderArchive,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2
} from 'lucide-react';
import {
  CASE_STATUS_LABELS,
  type CaseDetailData,
  type CaseStatus,
  type Client,
  type DemoUser,
  type Hearing,
  type LegalCase,
  type LitigationDegree,
  type OfficeBranding
} from '@shared/types';
import {
  computeDefaultAppealDeadline,
  evaluateAppealDeadline,
  validateCaseInput,
  type CaseInput
} from '@shared/validation';
import { api, ApiError } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { PrintCaseReportModal } from '../components/PrintCaseReportModal';
import { PrintHearingRollModal } from '../components/PrintHearingRollModal';
import { CaseStatusBadge, EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import { formatDateAr, todayInputDate } from '../utils/format';

function renderCaseTypeOptions(
  caseTypes: string[],
  options?: {
    includePersonalStatusAll?: boolean;
    currentValue?: string;
  }
) {
  const currentValue = options?.currentValue?.trim();
  const hasLegacyOrCustomValue = Boolean(currentValue) && !caseTypes.includes(currentValue!);
  const generalTypes = caseTypes.filter((t) => !t.startsWith('أحوال شخصية'));
  const personalStatusTypes = caseTypes.filter((t) => t.startsWith('أحوال شخصية'));

  return (
    <>
      {hasLegacyOrCustomValue && (
        <option value={currentValue}>
          {currentValue === 'أحوال شخصية' ? 'أحوال شخصية (عام)' : currentValue}
        </option>
      )}
      <optgroup label="أنواع القضايا">
        {generalTypes.map((type) => (
          <option key={type} value={type}>{type}</option>
        ))}
      </optgroup>
      {(personalStatusTypes.length > 0 || options?.includePersonalStatusAll) && (
        <optgroup label="قضايا الأحوال الشخصية">
          {options?.includePersonalStatusAll && (
            <option value="أحوال شخصية">أحوال شخصية (الكل)</option>
          )}
          {personalStatusTypes.map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
        </optgroup>
      )}
    </>
  );
}

function emptyCaseForm(
  defaultClientId = '',
  defaultLawyer = '',
  defaultCaseType = 'تجاري',
  defaultDegree = 'ابتدائي'
): CaseInput {
  return {
    paperFileNumber: '',
    caseNumber: '',
    title: '',
    clientId: defaultClientId,
    caseType: defaultCaseType,
    litigationDegree: defaultDegree,
    court: '',
    circuit: '',
    opponent: '',
    assignedLawyerName: defaultLawyer,
    status: 'open',
    openedAt: todayInputDate(),
    nextHearingDate: '',
    judgmentDate: '',
    appealDeadline: '',
    physicalArchiveLocation: '',
    notes: ''
  };
}

export function CasesPage({
  branding,
  initialClientId = 'all',
  onNavigate
}: {
  branding: OfficeBranding;
  initialClientId?: string;
  onNavigate: (path: string) => void;
}) {
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [courtFilter, setCourtFilter] = useState('');
  const [circuitFilter, setCircuitFilter] = useState('');
  const [archiveLocationFilter, setArchiveLocationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [degreeFilter, setDegreeFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState(initialClientId);
  const [lawyerFilter, setLawyerFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<LegalCase | null>(null);
  const [form, setForm] = useState<CaseInput>(emptyCaseForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [rollOpen, setRollOpen] = useState(false);
  const [rollHearings, setRollHearings] = useState<Hearing[]>([]);
  const [rollCases, setRollCases] = useState<LegalCase[]>([]);
  const [loadingRoll, setLoadingRoll] = useState(false);

  const [printCaseOpen, setPrintCaseOpen] = useState(false);
  const [printCaseLoading, setPrintCaseLoading] = useState(false);
  const [printCaseDetail, setPrintCaseDetail] = useState<CaseDetailData | null>(null);

  const [deletingCase, setDeletingCase] = useState<LegalCase | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { showToast } = useToast();
  const { terms } = useLookupTerms();
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');
  const canSearch = can('canSearch');
  const canPrint = can('canPrint');
  const canDownload = can('canDownload');

  useEffect(() => {
    setClientFilter(initialClientId);
  }, [initialClientId]);

  const loadReferenceData = useCallback(async () => {
    try {
      const [clientsData, usersData] = await Promise.all([api.clients.list(), api.users.list()]);
      setClients(clientsData);
      setUsers(usersData.filter((u) => u.role === 'lawyer' || u.role === 'admin'));
    } catch {
      // Handled by main fetch toast
    }
  }, []);

  const loadCases = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.cases.list({
        search,
        court: courtFilter,
        circuit: circuitFilter,
        archiveLocation: archiveLocationFilter,
        status: statusFilter,
        caseType: typeFilter,
        litigationDegree: degreeFilter,
        clientId: clientFilter,
        lawyer: lawyerFilter
      });
      setCases(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل القضايا', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, courtFilter, circuitFilter, archiveLocationFilter, statusFilter, typeFilter, degreeFilter, clientFilter, lawyerFilter, showToast]);

  const openPrintRollModal = async () => {
    setRollOpen(true);
    setLoadingRoll(true);
    try {
      const [list, allCases] = await Promise.all([api.hearings.list(), api.cases.list()]);
      setRollHearings(list);
      setRollCases(allCases);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل الجلسات لطباعة الرول', 'error');
    } finally {
      setLoadingRoll(false);
    }
  };

  const openPrintCaseModal = async (caseId: string) => {
    setPrintCaseOpen(true);
    setPrintCaseLoading(true);
    setPrintCaseDetail(null);
    try {
      const detail = await api.cases.getDetail(caseId);
      setPrintCaseDetail(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل القضية للطباعة', 'error');
      setPrintCaseOpen(false);
    } finally {
      setPrintCaseLoading(false);
    }
  };

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  const openCreateModal = async () => {
    setEditingCase(null);
    let suggestedPaperNumber = String(cases.length + 1);
    try {
      const next = await api.cases.nextPaperNumber();
      if (next?.nextNumber) suggestedPaperNumber = next.nextNumber;
    } catch {
      // fallback to local count + 1
    }
    setForm({
      ...emptyCaseForm(
        clients[0]?.id ?? '',
        users[0]?.fullName ?? '',
        terms.caseTypes[0] ?? 'تجاري',
        terms.litigationDegrees.includes('ابتدائي') ? 'ابتدائي' : (terms.litigationDegrees[0] ?? 'ابتدائي')
      ),
      paperFileNumber: suggestedPaperNumber,
      caseNumber: `CASE-2026-${100 + cases.length + 1}`
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (cs: LegalCase) => {
    setEditingCase(cs);
    setForm({
      paperFileNumber: cs.paperFileNumber ?? '',
      caseNumber: cs.caseNumber,
      title: cs.title,
      clientId: cs.clientId,
      caseType: cs.caseType,
      litigationDegree: cs.litigationDegree ?? 'ابتدائي',
      court: cs.court,
      circuit: cs.circuit ?? '',
      opponent: cs.opponent,
      assignedLawyerName: cs.assignedLawyerName,
      status: cs.status,
      openedAt: cs.openedAt,
      nextHearingDate: cs.nextHearingDate,
      judgmentDate: cs.judgmentDate ?? '',
      appealDeadline: cs.appealDeadline ?? '',
      physicalArchiveLocation: cs.physicalArchiveLocation ?? '',
      notes: cs.notes
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCaseInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى التحقق من الحقول المطلوبة للقضية', 'error');
      return;
    }

    const matchedLawyer = users.find((u) => u.fullName === form.assignedLawyerName);
    setSaving(true);
    try {
      if (editingCase) {
        await api.cases.update(editingCase.id, {
          ...form,
          assignedLawyerId: matchedLawyer?.id ?? null
        });
        showToast('تم تحديث بيانات القضية بنجاح');
      } else {
        await api.cases.create({
          ...form,
          assignedLawyerId: matchedLawyer?.id ?? null
        });
        showToast('تم فتح ملف القضية بنجاح');
      }
      setFormOpen(false);
      loadCases();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      showToast(err instanceof Error ? err.message : 'تعذر حفظ القضية', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingCase) return;
    setDeleting(true);
    try {
      await api.cases.delete(deletingCase.id);
      showToast('تم حذف القضية');
      setDeletingCase(null);
      loadCases();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف القضية', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const urgentAppeals = cases
    .filter((cs) => cs.status !== 'closed')
    .map((cs) => ({
      legalCase: cs,
      alert: evaluateAppealDeadline(cs.appealDeadline)
    }))
    .filter(
      (entry): entry is { legalCase: LegalCase; alert: NonNullable<ReturnType<typeof evaluateAppealDeadline>> } =>
        Boolean(
          entry.alert &&
            (entry.alert.urgency === 'expired' ||
              entry.alert.urgency === 'critical' ||
              entry.alert.urgency === 'warning')
        )
    );

  return (
    <div>
      <PageHeader
        title="بيان وإدارة القضايا"
        subtitle="متابعة القضايا المفتوحة والمعلقة والمغلقة مع درجة التقاضي وتنبيهات الطعن وطباعة رول الجلسات."
        actions={
          <>
            {canPrint && (
              <>
                <button type="button" className="btn btn-accent" onClick={openPrintRollModal}>
                  <Printer size={16} /> طباعة رول الجلسات
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onNavigate('/reports?mode=all-cases')}
                >
                  <Printer size={16} /> تقرير كل القضايا
                </button>
              </>
            )}
            {canSearch && (
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/search?tab=cases')}>
                <Search size={16} /> شاشة البحث السريع
              </button>
            )}
            {canAdd && (
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <Plus size={16} /> قضية جديدة
              </button>
            )}
          </>
        }
      />

      {urgentAppeals.length > 0 && (
        <div className="appeal-alerts-banner" role="region" aria-label="تنبيهات مواعيد الطعن القانونية">
          <div className="appeal-alerts-title">
            <AlertTriangle size={18} />
            <strong>تنبيهات مواعيد الطعن القانونية ({urgentAppeals.length})</strong>
          </div>
          <div className="appeal-alerts-list">
            {urgentAppeals.map(({ legalCase, alert }) => (
              <div key={legalCase.id} className={`appeal-alert-item severity-${alert.urgency}`}>
                <div>
                  <strong>{legalCase.caseNumber}</strong> ({legalCase.litigationDegree}) —{' '}
                  <span>{legalCase.title}</span>
                </div>
                <div className="row-actions">
                  <span className={`badge ${alert.urgency === 'warning' ? 'badge-warning' : 'badge-danger'}`}>
                    آخر موعد: {formatDateAr(legalCase.appealDeadline)} • {alert.label}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate(`/cases/${legalCase.id}`)}
                  >
                    فتح الملف
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {canSearch && (
        <div className="filters-bar">
        <div className="filter-control" style={{ minWidth: 190 }}>
          <label htmlFor="cases-search">بحث بالرقم / العنوان / الخصم</label>
          <input
            id="cases-search"
            type="search"
            className="input"
            placeholder="رقم القضية، العنوان، الخصم..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="cases-court">المحكمة</label>
          <input
            id="cases-court"
            type="search"
            className="input"
            placeholder="اسم المحكمة..."
            value={courtFilter}
            onChange={(e) => setCourtFilter(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="cases-circuit">الدائرة</label>
          <input
            id="cases-circuit"
            type="search"
            className="input"
            placeholder="اسم أو رقم الدائرة..."
            value={circuitFilter}
            onChange={(e) => setCircuitFilter(e.target.value)}
          />
        </div>

        <div className="filter-control" style={{ minWidth: 210 }}>
          <label htmlFor="cases-archive-location">مكان الحفظ بالأرشيف الفعلي</label>
          <input
            id="cases-archive-location"
            type="search"
            className="input"
            placeholder="رقم الرف / الدرج / الصندوق..."
            value={archiveLocationFilter}
            onChange={(e) => setArchiveLocationFilter(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="cases-status">الحالة</label>
          <select
            id="cases-status"
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">كل الحالات</option>
            <option value="open">{CASE_STATUS_LABELS.open}</option>
            <option value="pending">{CASE_STATUS_LABELS.pending}</option>
            <option value="closed">{CASE_STATUS_LABELS.closed}</option>
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="cases-type">نوع القضية</label>
          <select
            id="cases-type"
            className="select"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">كل الأنواع</option>
            {renderCaseTypeOptions(terms.caseTypes, { includePersonalStatusAll: true })}
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="cases-degree">درجة التقاضي</label>
          <select
            id="cases-degree"
            className="select"
            value={degreeFilter}
            onChange={(e) => setDegreeFilter(e.target.value)}
          >
            <option value="all">كل الدرجات</option>
            {terms.litigationDegrees.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="cases-client">العميل</label>
          <select
            id="cases-client"
            className="select"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
          >
            <option value="all">جميع العملاء</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="cases-lawyer">المحامي المسؤول</label>
          <select
            id="cases-lawyer"
            className="select"
            value={lawyerFilter}
            onChange={(e) => setLawyerFilter(e.target.value)}
          >
            <option value="all">كل المحامين</option>
            {users.map((u) => (
              <option key={u.id} value={u.fullName}>{u.fullName}</option>
            ))}
          </select>
        </div>
      </div>
      )}

      <div className="card">
        {loading ? (
          <div className="card-body">جارٍ تحميل القضايا...</div>
        ) : cases.length === 0 ? (
          <EmptyState
            icon={<Briefcase size={24} />}
            title="لا توجد قضايا مطابقة"
            description="جرّب تغيير معايير التصفية أو أضف قضية جديدة."
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة قضية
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
                  <th>رقم القضية</th>
                  <th>عنوان القضية</th>
                  <th>العميل</th>
                  <th>النوع والدرجة</th>
                  <th>المحكمة والدائرة</th>
                  <th>الأرشفة الإلكترونية</th>
                  <th>الخصم</th>
                  <th>المحامي المسؤول</th>
                  <th>الحالة</th>
                  <th>الجلسة وميعاد الطعن</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((cs) => (
                  <tr key={cs.id}>
                    <td>
                      <div className="paper-file-cell">
                        <span className="paper-file-number-badge">
                          فايل {cs.paperFileNumber || '—'}
                        </span>
                        <div className="paper-file-location-bold">
                          <Archive size={13} />
                          <span>{cs.physicalArchiveLocation || 'غير محدد'}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-navy">{cs.caseNumber}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onNavigate(`/cases/${cs.id}`)}
                      >
                        {cs.title}
                      </button>
                    </td>
                    <td>{cs.clientName || '—'}</td>
                    <td>
                      <div>{cs.caseType}</div>
                      <span className="badge badge-navy" style={{ marginTop: 4 }}>
                        {cs.litigationDegree || 'ابتدائي'}
                      </span>
                    </td>
                    <td>
                      <div>{cs.court}</div>
                      {cs.circuit && (
                        <div style={{ fontSize: '0.77rem', color: 'var(--color-ink-secondary)' }}>
                          {cs.circuit}
                        </div>
                      )}
                    </td>
                    <td>
                      {canDownload ? (
                        <button
                          type="button"
                          className="badge badge-gold"
                          style={{ cursor: 'pointer' }}
                          onClick={() => onNavigate(`/archive?caseId=${cs.id}`)}
                          title="عرض المستندات المؤرشفة إلكترونيًا لهذه القضية"
                        >
                          <FolderArchive size={13} />
                          {cs.documentsCount ?? 0} مستند
                          {cs.electronicFolderCodes ? ` • ${cs.electronicFolderCodes}` : ''}
                        </button>
                      ) : (
                        <span className="badge badge-gold">
                          <FolderArchive size={13} />
                          {cs.documentsCount ?? 0} مستند
                          {cs.electronicFolderCodes ? ` • ${cs.electronicFolderCodes}` : ''}
                        </span>
                      )}
                    </td>
                    <td>{cs.opponent}</td>
                    <td>{cs.assignedLawyerName}</td>
                    <td>
                      <CaseStatusBadge status={cs.status} />
                    </td>
                    <td>
                      <div>{cs.nextHearingDate ? formatDateAr(cs.nextHearingDate) : '—'}</div>
                      {cs.appealDeadline && (() => {
                        if (cs.status === 'closed') {
                          return (
                            <div style={{ marginTop: 4 }}>
                              <span className="badge badge-neutral">
                                طعن: {formatDateAr(cs.appealDeadline)}
                              </span>
                            </div>
                          );
                        }
                        const appeal = evaluateAppealDeadline(cs.appealDeadline);
                        if (!appeal) return null;
                        const cls =
                          appeal.urgency === 'expired' || appeal.urgency === 'critical'
                            ? 'badge-danger'
                            : appeal.urgency === 'warning'
                              ? 'badge-warning'
                              : 'badge-success';
                        return (
                          <div style={{ marginTop: 4 }}>
                            <span className={`badge ${cls}`} title={appeal.label}>
                              طعن: {formatDateAr(cs.appealDeadline)} ({appeal.label})
                            </span>
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm btn-icon"
                          title="تفاصيل القضية"
                          aria-label={`تفاصيل ${cs.caseNumber}`}
                          onClick={() => onNavigate(`/cases/${cs.id}`)}
                        >
                          <Eye size={15} />
                        </button>
                        {canPrint && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            title="طباعة القضية / ملخص القضية"
                            aria-label={`طباعة ${cs.caseNumber}`}
                            onClick={() => void openPrintCaseModal(cs.id)}
                          >
                            <Printer size={15} />
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            title="تعديل"
                            aria-label={`تعديل ${cs.caseNumber}`}
                            onClick={() => openEditModal(cs)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            title="حذف"
                            aria-label={`حذف ${cs.caseNumber}`}
                            onClick={() => setDeletingCase(cs)}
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
        title={editingCase ? 'تعديل بيانات القضية' : 'فتح ملف قضية جديد'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>
              إلغاء
            </button>
            <button type="submit" form="case-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingCase ? 'حفظ التعديلات' : 'إنشاء القضية'}
            </button>
          </>
        }
      >
        <form id="case-form" onSubmit={handleSubmit} className="form-grid" noValidate>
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

          <FormField label="رقم القضية" required error={errors.caseNumber}>
            <input
              type="text"
              className={`input ${errors.caseNumber ? 'has-error' : ''}`}
              value={form.caseNumber}
              onChange={(e) => setForm({ ...form, caseNumber: e.target.value })}
              placeholder="CASE-2026-105"
            />
          </FormField>

          <FormField label="العميل" required error={errors.clientId}>
            <select
              className={`select ${errors.clientId ? 'has-error' : ''}`}
              value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
            >
              <option value="">اختر العميل...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.fileNumber})
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="عنوان القضية" required fullSpan error={errors.title}>
            <input
              type="text"
              className={`input ${errors.title ? 'has-error' : ''}`}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="مثال: دعوى مطالبة بمستحقات عقد مقاولة"
            />
          </FormField>

          <FormField label="نوع القضية" required error={errors.caseType}>
            <select
              className={`select ${errors.caseType ? 'has-error' : ''}`}
              value={form.caseType}
              onChange={(e) => setForm({ ...form, caseType: e.target.value })}
            >
              {renderCaseTypeOptions(terms.caseTypes, { currentValue: form.caseType })}
            </select>
          </FormField>

          <FormField label="درجة التقاضي" required error={errors.litigationDegree}>
            <select
              className={`select ${errors.litigationDegree ? 'has-error' : ''}`}
              value={form.litigationDegree ?? 'ابتدائي'}
              onChange={(e) => {
                const nextDegree = e.target.value as LitigationDegree;
                const autoDeadline = form.judgmentDate
                  ? computeDefaultAppealDeadline(nextDegree, form.judgmentDate, terms.appealDaysByDegree)
                  : form.appealDeadline ?? '';
                setForm({ ...form, litigationDegree: nextDegree, appealDeadline: autoDeadline });
              }}
            >
              {form.litigationDegree && !terms.litigationDegrees.includes(form.litigationDegree) && (
                <option value={form.litigationDegree}>{form.litigationDegree}</option>
              )}
              {terms.litigationDegrees.map((degree) => (
                <option key={degree} value={degree}>{degree}</option>
              ))}
            </select>
          </FormField>

          <FormField label="المحكمة" required error={errors.court}>
            <input
              type="text"
              className={`input ${errors.court ? 'has-error' : ''}`}
              value={form.court}
              onChange={(e) => setForm({ ...form, court: e.target.value })}
              placeholder="مثال: المحكمة التجارية"
            />
          </FormField>

          <FormField label="الدائرة" error={errors.circuit}>
            <input
              type="text"
              className="input"
              value={form.circuit ?? ''}
              onChange={(e) => setForm({ ...form, circuit: e.target.value })}
              placeholder="مثال: الدائرة التجارية الثالثة"
            />
          </FormField>

          <FormField label="الخصم" required error={errors.opponent}>
            <input
              type="text"
              className={`input ${errors.opponent ? 'has-error' : ''}`}
              value={form.opponent}
              onChange={(e) => setForm({ ...form, opponent: e.target.value })}
              placeholder="اسم الخصم التجريبي"
            />
          </FormField>

          <FormField label="المحامي المسؤول" required error={errors.assignedLawyerName}>
            <select
              className={`select ${errors.assignedLawyerName ? 'has-error' : ''}`}
              value={form.assignedLawyerName}
              onChange={(e) => setForm({ ...form, assignedLawyerName: e.target.value })}
            >
              <option value="">اختر المحامي...</option>
              {users.map((u) => (
                <option key={u.id} value={u.fullName}>{u.fullName}</option>
              ))}
            </select>
          </FormField>

          <FormField label="حالة القضية" required error={errors.status}>
            <select
              className="select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as CaseStatus })}
            >
              <option value="open">{CASE_STATUS_LABELS.open}</option>
              <option value="pending">{CASE_STATUS_LABELS.pending}</option>
              <option value="closed">{CASE_STATUS_LABELS.closed}</option>
            </select>
          </FormField>

          <FormField label="تاريخ الفتح" required error={errors.openedAt}>
            <input
              type="date"
              className={`input ${errors.openedAt ? 'has-error' : ''}`}
              value={form.openedAt}
              onChange={(e) => setForm({ ...form, openedAt: e.target.value })}
            />
          </FormField>

          <FormField label="الموعد القادم" error={errors.nextHearingDate}>
            <input
              type="date"
              className={`input ${errors.nextHearingDate ? 'has-error' : ''}`}
              value={form.nextHearingDate ?? ''}
              onChange={(e) => setForm({ ...form, nextHearingDate: e.target.value })}
            />
          </FormField>

          <FormField label="تاريخ صدور الحكم (إن وُجد)" error={errors.judgmentDate}>
            <input
              type="date"
              className={`input ${errors.judgmentDate ? 'has-error' : ''}`}
              value={form.judgmentDate ?? ''}
              onChange={(e) => {
                const nextJudgment = e.target.value;
                const degree = (form.litigationDegree ?? 'ابتدائي') as LitigationDegree;
                const computed = nextJudgment
                  ? computeDefaultAppealDeadline(degree, nextJudgment, terms.appealDaysByDegree)
                  : '';
                setForm({
                  ...form,
                  judgmentDate: nextJudgment,
                  appealDeadline: computed || form.appealDeadline || ''
                });
              }}
            />
          </FormField>

          <FormField
            label="آخر موعد للطعن (يُحسب تلقائياً ويمكن تعديله)"
            error={errors.appealDeadline}
          >
            <input
              type="date"
              className={`input ${errors.appealDeadline ? 'has-error' : ''}`}
              value={form.appealDeadline ?? ''}
              onChange={(e) => setForm({ ...form, appealDeadline: e.target.value })}
            />
            {form.appealDeadline && (() => {
              const info = evaluateAppealDeadline(form.appealDeadline);
              if (!info) return null;
              return (
                <small style={{ display: 'block', marginTop: 4, color: 'var(--color-ink-secondary)' }}>
                  {info.label}
                </small>
              );
            })()}
          </FormField>

          <div className="archive-split-box">
            <FormField
              label="مكان حفظ الملف في الأرشيف الفعلي (رقم الرف / الدرج / الصندوق)"
              error={errors.physicalArchiveLocation}
            >
              <input
                type="text"
                className="input"
                value={form.physicalArchiveLocation ?? ''}
                onChange={(e) => setForm({ ...form, physicalArchiveLocation: e.target.value })}
                placeholder="مثال: رف أ-1 / درج 2 / صندوق 105"
              />
            </FormField>

            <div className="form-field">
              <label className="form-label">الأرشفة الإلكترونية المرتبطة</label>
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  minHeight: 39
                }}
              >
                <span style={{ fontSize: '0.84rem', color: 'var(--color-ink-secondary)' }}>
                  {editingCase
                    ? `${editingCase.documentsCount ?? 0} مستند إلكتروني${editingCase.electronicFolderCodes ? ` • مجلد ${editingCase.electronicFolderCodes}` : ''}`
                    : 'تُربط المستندات الإلكترونية بعد حفظ ملف القضية'}
                </span>
                {editingCase && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setFormOpen(false);
                      onNavigate(`/archive?caseId=${editingCase.id}`);
                    }}
                  >
                    <FolderArchive size={14} /> فتح الأرشيف
                  </button>
                )}
              </div>
            </div>
          </div>

          <FormField label="ملاحظات" fullSpan>
            <textarea
              rows={3}
              className="textarea"
              value={form.notes ?? ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="ملخص ووقائع تجريبية عن القضية..."
            />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingCase)}
        title="تأكيد حذف القضية"
        message={
          deletingCase
            ? `هل أنت متأكد من حذف القضية "${deletingCase.title}" (${deletingCase.caseNumber})؟ سيتم أيضًا حذف سجلها الزمني وجلساتها.`
            : ''
        }
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingCase(null)}
      />

      <PrintHearingRollModal
        open={rollOpen}
        onClose={() => setRollOpen(false)}
        branding={branding}
        cases={rollCases.length > 0 ? rollCases : cases}
        hearings={rollHearings}
        loading={loadingRoll}
      />

      <PrintCaseReportModal
        open={printCaseOpen}
        onClose={() => setPrintCaseOpen(false)}
        branding={branding}
        detail={printCaseDetail}
        loading={printCaseLoading}
        initialMode="summary"
      />
    </div>
  );
}
