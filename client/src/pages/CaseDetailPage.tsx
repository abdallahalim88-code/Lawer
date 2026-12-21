import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  FolderArchive,
  Pencil,
  Plus,
  Printer,
  Save
} from 'lucide-react';
import {
  CASE_STATUS_LABELS,
  DEFAULT_OFFICE_BRANDING,
  DOC_CATEGORIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type ArchiveHierarchy,
  type CaseDetailData,
  type CaseStatus,
  type OfficeBranding,
  type TaskItem,
  type TaskPriority,
  type TaskStatus
} from '@shared/types';
import { evaluateAppealDeadline } from '@shared/validation';
import { api } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useToast } from '../components/ToastProvider';
import { Modal } from '../components/Modal';
import { PrintCaseReportModal, type CasePrintMode } from '../components/PrintCaseReportModal';
import {
  CaseStatusBadge,
  EmptyState,
  FormField,
  PageHeader,
  TaskPriorityBadge,
  TaskStatusBadge
} from '../components/UiPrimitives';
import { formatDateAr, formatDateTimeAr, formatFileSize, todayInputDate } from '../utils/format';

type DetailTab = 'timeline' | 'hearings' | 'tasks' | 'documents';

export function CaseDetailPage({
  caseId,
  branding = DEFAULT_OFFICE_BRANDING,
  onNavigate
}: {
  caseId: string;
  branding?: OfficeBranding;
  onNavigate: (path: string) => void;
}) {
  const [detail, setDetail] = useState<CaseDetailData | null>(null);
  const [hierarchy, setHierarchy] = useState<ArchiveHierarchy | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DetailTab>('timeline');
  const [printOpen, setPrintOpen] = useState(false);
  const [printMode, setPrintMode] = useState<CasePrintMode>('summary');

  // Timeline form
  const [tlTitle, setTlTitle] = useState('');
  const [tlDesc, setTlDesc] = useState('');
  const [tlSaving, setTlSaving] = useState(false);

  // Quick modals
  const [hearingOpen, setHearingOpen] = useState(false);
  const [hearingDateTime, setHearingDateTime] = useState(`${todayInputDate()}T10:00`);
  const [hearingCourt, setHearingCourt] = useState('');
  const [hearingOutcome, setHearingOutcome] = useState('');
  const [hearingNextDate, setHearingNextDate] = useState('');

  const [taskOpen, setTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskDue, setTaskDue] = useState(todayInputDate());
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');

  const [docOpen, setDocOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docFileName, setDocFileName] = useState('');
  const [docFileType, setDocFileType] = useState('PDF');
  const [docCategory, setDocCategory] = useState<string>(DOC_CATEGORIES[0]);
  const [docFolderId, setDocFolderId] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);
  const [paperFileInput, setPaperFileInput] = useState('');
  const [physicalArchiveInput, setPhysicalArchiveInput] = useState('');
  const [savingArchiveLoc, setSavingArchiveLoc] = useState(false);

  const { showToast } = useToast();
  const { user, can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canPrint = can('canPrint');
  const canDownload = can('canDownload');
  const { terms } = useLookupTerms();

  useEffect(() => {
    if (!docOpen && terms.docCategories[0]) {
      setDocCategory((prev) => (terms.docCategories.includes(prev) ? prev : terms.docCategories[0]));
    }
  }, [docOpen, terms.docCategories]);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const [caseData, archData] = await Promise.all([
        api.cases.getDetail(caseId),
        api.archive.getHierarchy()
      ]);
      setDetail(caseData);
      setHierarchy(archData);
      setHearingCourt(caseData.legalCase.court);
      setTaskAssignee(caseData.legalCase.assignedLawyerName);
      setDocFolderId(caseData.folders[0]?.id ?? archData.folders[0]?.id ?? '');
      setPaperFileInput(caseData.legalCase.paperFileNumber ?? '');
      setPhysicalArchiveInput(caseData.legalCase.physicalArchiveLocation ?? '');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل القضية', 'error');
    } finally {
      setLoading(false);
    }
  }, [caseId, showToast]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleStatusChange = async (newStatus: CaseStatus) => {
    if (!detail) return;
    const cs = detail.legalCase;
    try {
      await api.cases.update(cs.id, {
        paperFileNumber: cs.paperFileNumber,
        caseNumber: cs.caseNumber,
        title: cs.title,
        clientId: cs.clientId,
        caseType: cs.caseType,
        litigationDegree: cs.litigationDegree,
        court: cs.court,
        circuit: cs.circuit,
        opponent: cs.opponent,
        assignedLawyerName: cs.assignedLawyerName,
        assignedLawyerId: cs.assignedLawyerId,
        status: newStatus,
        openedAt: cs.openedAt,
        nextHearingDate: cs.nextHearingDate,
        judgmentDate: cs.judgmentDate,
        appealDeadline: cs.appealDeadline,
        physicalArchiveLocation: cs.physicalArchiveLocation,
        notes: cs.notes
      });
      showToast(`تم تغيير حالة القضية إلى "${CASE_STATUS_LABELS[newStatus]}"`);
      loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث الحالة', 'error');
    }
  };

  const handleSavePhysicalArchive = async () => {
    if (!detail) return;
    const cs = detail.legalCase;
    setSavingArchiveLoc(true);
    try {
      await api.cases.update(cs.id, {
        paperFileNumber: paperFileInput,
        caseNumber: cs.caseNumber,
        title: cs.title,
        clientId: cs.clientId,
        caseType: cs.caseType,
        litigationDegree: cs.litigationDegree,
        court: cs.court,
        circuit: cs.circuit,
        opponent: cs.opponent,
        assignedLawyerName: cs.assignedLawyerName,
        assignedLawyerId: cs.assignedLawyerId,
        status: cs.status,
        openedAt: cs.openedAt,
        nextHearingDate: cs.nextHearingDate,
        judgmentDate: cs.judgmentDate,
        appealDeadline: cs.appealDeadline,
        physicalArchiveLocation: physicalArchiveInput,
        notes: cs.notes
      });
      showToast('تم حفظ مكان حفظ الملف في الأرشيف الفعلي');
      loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث مكان الحفظ', 'error');
    } finally {
      setSavingArchiveLoc(false);
    }
  };

  const handleAddTimeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tlTitle.trim() || !detail) {
      showToast('عنوان التحديث مطلوب', 'error');
      return;
    }
    setTlSaving(true);
    try {
      await api.cases.addTimeline(detail.legalCase.id, {
        title: tlTitle,
        description: tlDesc,
        authorName: user?.fullName || detail.legalCase.assignedLawyerName,
        eventType: 'note'
      });
      setTlTitle('');
      setTlDesc('');
      showToast('تمت إضافة التحديث إلى السجل الزمني');
      loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة التحديث', 'error');
    } finally {
      setTlSaving(false);
    }
  };

  const handleCreateHearing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || quickSaving) return;
    if (!hearingCourt.trim() || !hearingDateTime.trim()) {
      showToast('المحكمة وتاريخ الجلسة مطلوبان', 'error');
      return;
    }
    setQuickSaving(true);
    try {
      await api.hearings.create({
        caseId: detail.legalCase.id,
        court: hearingCourt,
        sessionDateTime: hearingDateTime,
        outcome: hearingOutcome,
        nextSessionDate: hearingNextDate
      });
      setHearingOpen(false);
      setHearingOutcome('');
      setHearingNextDate('');
      showToast('تمت إضافة الجلسة للقضية');
      loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'يرجى استكمال بيانات الجلسة', 'error');
    } finally {
      setQuickSaving(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || quickSaving) return;
    if (!taskTitle.trim() || !taskAssignee.trim() || !taskDue.trim()) {
      showToast('عنوان المهمة والمسؤول وتاريخ الاستحقاق مطلوبة', 'error');
      return;
    }
    setQuickSaving(true);
    try {
      await api.tasks.create({
        title: taskTitle,
        assigneeName: taskAssignee,
        dueDate: taskDue,
        priority: taskPriority,
        status: 'todo',
        caseId: detail.legalCase.id
      });
      setTaskOpen(false);
      setTaskTitle('');
      showToast('تمت إضافة المهمة للقضية');
      loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'يرجى استكمال بيانات المهمة', 'error');
    } finally {
      setQuickSaving(false);
    }
  };

  const toggleTaskDone = async (task: TaskItem) => {
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done';
    try {
      await api.tasks.update(task.id, {
        title: task.title,
        assigneeName: task.assigneeName,
        assigneeId: task.assigneeId,
        dueDate: task.dueDate,
        priority: task.priority,
        status: nextStatus,
        caseId: task.caseId,
        notes: task.notes
      });
      showToast(nextStatus === 'done' ? 'تم إنجاز المهمة' : 'تمت إعادة فتح المهمة');
      loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث المهمة', 'error');
    }
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || quickSaving) return;
    if (!docTitle.trim()) {
      showToast('عنوان المستند مطلوب', 'error');
      return;
    }
    setQuickSaving(true);
    try {
      await api.documents.create({
        title: docTitle,
        fileName: docFileName || `${docTitle.trim().replace(/\s+/g, '_')}.pdf`,
        fileType: docFileType,
        docCategory: docCategory || terms.docCategories[0] || DOC_CATEGORIES[0],
        caseId: detail.legalCase.id,
        clientId: detail.legalCase.clientId,
        folderId: docFolderId || null,
        addedAt: todayInputDate(),
        uploadedBy: user?.fullName || detail.legalCase.assignedLawyerName,
        demoSummary: docSummary
      });
      setDocOpen(false);
      setDocTitle('');
      setDocFileName('');
      setDocSummary('');
      showToast('تمت أرشفة المستند التجريبي وربطه بالقضية');
      loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'يرجى استكمال بيانات المستند', 'error');
    } finally {
      setQuickSaving(false);
    }
  };

  if (loading) {
    return <div className="card card-body">جارٍ تحميل تفاصيل القضية...</div>;
  }

  if (!detail) {
    return (
      <EmptyState
        icon={<Clock size={24} />}
        title="القضية غير موجودة"
        description="قد يكون تم حذف هذا الملف التجريبي أو أن الرابط غير صحيح."
        action={
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('/cases')}>
            العودة إلى القضايا
          </button>
        }
      />
    );
  }

  const { legalCase, client, timeline, hearings, tasks, documents } = detail;

  return (
    <div>
      <PageHeader
        title={`${legalCase.caseNumber} — ${legalCase.title}`}
        subtitle={`العميل: ${client?.name ?? legalCase.clientName} • المحكمة: ${legalCase.court}`}
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/cases')}>
              <ArrowRight size={16} /> كل القضايا
            </button>
            {canPrint && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setPrintMode('summary');
                    setPrintOpen(true);
                  }}
                >
                  <FileText size={16} /> طباعة ملخص القضية
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setPrintMode('full');
                    setPrintOpen(true);
                  }}
                >
                  <Printer size={16} /> طباعة القضية
                </button>
              </>
            )}
            <select
              aria-label="تغيير حالة القضية"
              className="select"
              style={{ width: 'auto' }}
              value={legalCase.status}
              disabled={!canEdit}
              onChange={(e) => handleStatusChange(e.target.value as CaseStatus)}
            >
              <option value="open">{CASE_STATUS_LABELS.open}</option>
              <option value="pending">{CASE_STATUS_LABELS.pending}</option>
              <option value="closed">{CASE_STATUS_LABELS.closed}</option>
            </select>
          </>
        }
      />

      {/* Metadata Card */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <h3 className="card-title">
            <span>بيانات القضية الأساسية</span>
            {legalCase.paperFileNumber && (
              <span className="paper-file-number-badge">فايل {legalCase.paperFileNumber}</span>
            )}
          </h3>
          <CaseStatusBadge status={legalCase.status} />
        </div>
        <div className="card-body">
          <div className="form-grid">
            <div><strong>رقم الفايل الورقي:</strong> <strong style={{ fontSize: '1.05rem', color: 'var(--color-ink-primary)' }}>{legalCase.paperFileNumber || '—'}</strong></div>
            <div><strong>نوع القضية:</strong> {legalCase.caseType}</div>
            <div><strong>درجة التقاضي:</strong> <span className="badge badge-navy">{legalCase.litigationDegree}</span></div>
            <div><strong>المحامي المسؤول:</strong> {legalCase.assignedLawyerName}</div>
            <div><strong>الخصم:</strong> {legalCase.opponent}</div>
            <div><strong>المحكمة:</strong> {legalCase.court}</div>
            <div><strong>الدائرة:</strong> {legalCase.circuit || 'غير محددة'}</div>
            <div><strong>تاريخ الفتح:</strong> {formatDateAr(legalCase.openedAt)}</div>
            <div><strong>الموعد القادم:</strong> {legalCase.nextHearingDate ? formatDateAr(legalCase.nextHearingDate) : 'غير محدد'}</div>
            <div><strong>تاريخ صدور الحكم:</strong> {legalCase.judgmentDate ? formatDateAr(legalCase.judgmentDate) : 'لم يصدر بعد'}</div>
            <div>
              <strong>آخر موعد للطعن:</strong>{' '}
              {legalCase.appealDeadline ? (
                <>
                  {formatDateAr(legalCase.appealDeadline)}{' '}
                  {(() => {
                    if (legalCase.status === 'closed') return null;
                    const appeal = evaluateAppealDeadline(legalCase.appealDeadline);
                    if (!appeal) return null;
                    const cls =
                      appeal.urgency === 'expired' || appeal.urgency === 'critical'
                        ? 'badge-danger'
                        : appeal.urgency === 'warning'
                          ? 'badge-warning'
                          : 'badge-success';
                    return <span className={`badge ${cls}`}>{appeal.label}</span>;
                  })()}
                </>
              ) : (
                'غير محدد'
              )}
            </div>

            <div className="archive-split-box">
              <div>
                <label
                  htmlFor="case-detail-physical-archive"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.86rem', marginBottom: 6 }}
                >
                  <Archive size={15} color="var(--color-gold-600)" />
                  رقم الفايل ومكان الحفظ بالأرشيف الفعلي (الخزينة / الرف)
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    aria-label="رقم الفايل الورقي"
                    type="text"
                    className="input"
                    style={{ width: 95, fontWeight: 800 }}
                    value={paperFileInput}
                    readOnly={!canEdit}
                    onChange={(e) => setPaperFileInput(e.target.value)}
                    placeholder="فايل #"
                  />
                  <input
                    id="case-detail-physical-archive"
                    type="text"
                    className="input"
                    style={{ flex: 1, minWidth: 160 }}
                    value={physicalArchiveInput}
                    readOnly={!canEdit}
                    onChange={(e) => setPhysicalArchiveInput(e.target.value)}
                    placeholder="مثال: خزانة أ / رف 1 / درج 2"
                  />
                  {canEdit && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={savingArchiveLoc}
                      onClick={handleSavePhysicalArchive}
                    >
                      <Save size={14} /> {savingArchiveLoc ? 'حفظ...' : 'حفظ'}
                    </button>
                  )}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.86rem', marginBottom: 6 }}>
                  <FolderArchive size={15} color="var(--color-navy-700)" />
                  الأرشفة الإلكترونية المرتبطة
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--color-ink-secondary)' }}>
                    {documents.length} مستند إلكتروني
                    {detail.folders.length > 0
                      ? ` • مجلدات: ${detail.folders.map((f) => f.folderCode).join('، ')}`
                      : ''}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {canDownload && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onNavigate(`/archive?caseId=${legalCase.id}`)}
                      >
                        فتح الأرشيف الإلكتروني
                      </button>
                    )}
                    {canAdd && (
                      <button
                        type="button"
                        className="btn btn-accent btn-sm"
                        onClick={() => {
                          setActiveTab('documents');
                          setDocOpen(true);
                        }}
                      >
                        <Plus size={14} /> مستند
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <strong>ملاحظات القضية:</strong>{' '}
              <span style={{ color: 'var(--color-ink-secondary)' }}>
                {legalCase.notes || 'لا توجد ملاحظات.'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'timeline'}
          className={`tab-btn ${activeTab === 'timeline' ? 'active' : ''}`}
          onClick={() => setActiveTab('timeline')}
        >
          <Clock size={16} /> السجل الزمني ({timeline.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'hearings'}
          className={`tab-btn ${activeTab === 'hearings' ? 'active' : ''}`}
          onClick={() => setActiveTab('hearings')}
        >
          <CalendarClock size={16} /> الجلسات ({hearings.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tasks'}
          className={`tab-btn ${activeTab === 'tasks' ? 'active' : ''}`}
          onClick={() => setActiveTab('tasks')}
        >
          <CheckSquare size={16} /> المهام ({tasks.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'documents'}
          className={`tab-btn ${activeTab === 'documents' ? 'active' : ''}`}
          onClick={() => setActiveTab('documents')}
        >
          <FileText size={16} /> المستندات المرتبطة ({documents.length})
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'timeline' && (
        <div className="card card-body">
          {canAdd && (
            <form onSubmit={handleAddTimeline} style={{ marginBottom: 20, paddingBottom: 18, borderBottom: '1px solid var(--color-border)' }}>
              <h4 style={{ margin: '0 0 10px' }}>إضافة تحديث للسجل الزمني</h4>
              <div className="form-grid">
                <FormField label="عنوان التحديث" required>
                  <input
                    type="text"
                    className="input"
                    value={tlTitle}
                    onChange={(e) => setTlTitle(e.target.value)}
                    placeholder="مثال: إيداع مذكرة رد أو تواصل مع العميل"
                  />
                </FormField>
                <FormField label="تفاصيل إضافية">
                  <input
                    type="text"
                    className="input"
                    value={tlDesc}
                    onChange={(e) => setTlDesc(e.target.value)}
                    placeholder="وصف موجز للتحديث..."
                  />
                </FormField>
              </div>
              <div style={{ marginTop: 12 }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={tlSaving}>
                  <Plus size={15} /> {tlSaving ? 'جارٍ الإضافة...' : 'إضافة تحديث'}
                </button>
              </div>
            </form>
          )}

          {timeline.length === 0 ? (
            <EmptyState
              icon={<Clock size={22} />}
              title="السجل الزمني فارغ"
              description="أضف أول تحديث لتوثيق مجريات القضية."
            />
          ) : (
            <div className="timeline-list">
              {timeline.map((item) => (
                <div key={item.id} className="timeline-item">
                  <span className="timeline-dot" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <strong>{item.title}</strong>
                    <span className="badge badge-neutral">{formatDateTimeAr(item.eventDate)}</span>
                  </div>
                  {item.description && (
                    <p style={{ margin: '6px 0 4px', fontSize: '0.88rem', color: 'var(--color-ink-secondary)' }}>
                      {item.description}
                    </p>
                  )}
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-muted)' }}>
                    بواسطة: {item.authorName}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'hearings' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">جلسات القضية</h3>
            {canAdd && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setHearingOpen(true)}>
                <Plus size={15} /> إضافة جلسة
              </button>
            )}
          </div>
          <div className="card-body">
            {hearings.length === 0 ? (
              <EmptyState
                icon={<CalendarClock size={22} />}
                title="لا توجد جلسات مسجلة لهذه القضية"
                description="أضف جلسة جديدة لمتابعة المواعيد والنتائج."
              />
            ) : (
              <div className="list-stack">
                {hearings.map((h) => (
                  <div key={h.id} className="list-row">
                    <div>
                      <div style={{ fontWeight: 700 }}>{h.court}</div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--color-ink-secondary)', marginTop: 3 }}>
                        النتيجة: {h.outcome || 'بانتظار الانعقاد'}
                      </div>
                      {h.nextSessionDate && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--color-navy-700)', marginTop: 2 }}>
                          الجلسة القادمة: {formatDateAr(h.nextSessionDate)}
                        </div>
                      )}
                    </div>
                    <span className="badge badge-navy">{formatDateTimeAr(h.sessionDateTime)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'tasks' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">المهام والتذكيرات المرتبطة</h3>
            {canAdd && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setTaskOpen(true)}>
                <Plus size={15} /> إضافة مهمة
              </button>
            )}
          </div>
          <div className="card-body">
            {tasks.length === 0 ? (
              <EmptyState
                icon={<CheckSquare size={22} />}
                title="لا توجد مهام مرتبطة بهذه القضية"
                description="أضف مهمة لمتابعة المذكرات أو الإجراءات المطلوبة."
              />
            ) : (
              <div className="list-stack">
                {tasks.map((t) => (
                  <div key={t.id} className="list-row">
                    <div>
                      <div style={{ fontWeight: 700, textDecoration: t.status === 'done' ? 'line-through' : 'none' }}>
                        {t.title}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--color-ink-secondary)', marginTop: 3 }}>
                        المسؤول: {t.assigneeName} • الاستحقاق: {formatDateAr(t.dueDate)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <TaskPriorityBadge priority={t.priority} />
                      <TaskStatusBadge status={t.status} isOverdue={t.isOverdue} />
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => toggleTaskDone(t)}
                        >
                          <CheckCircle2 size={14} /> {t.status === 'done' ? 'إعادة فتح' : 'إنجاز'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'documents' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">المستندات المؤرشفة للقضية</h3>
            {canAdd && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setDocOpen(true)}>
                <Plus size={15} /> إضافة مستند تجريبي
              </button>
            )}
          </div>
          <div className="card-body">
            {documents.length === 0 ? (
              <EmptyState
                icon={<FolderArchive size={22} />}
                title="لا توجد مستندات مرتبطة بهذه القضية"
                description="أضف مستندًا تجريبيًا وربطه بخزانة ودرج الأرشيف."
              />
            ) : (
              <div className="list-stack">
                {documents.map((doc) => (
                  <div key={doc.id} className="list-row">
                    <div>
                      <div style={{ fontWeight: 700 }}>{doc.title}</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--color-ink-secondary)', marginTop: 3 }}>
                        الملف: {doc.fileName} ({formatFileSize(doc.fileSizeBytes)}) • التصنيف: {doc.docCategory}
                        {doc.drawerName ? ` • الموقع: ${doc.cabinetName} / ${doc.drawerName}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span className="badge badge-gold">{doc.fileType}</span>
                      <span className="badge badge-neutral">{formatDateAr(doc.addedAt)}</span>
                      {canDownload && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onNavigate(`/archive?caseId=${legalCase.id}`)}
                        >
                          <Pencil size={13} /> عرض في الأرشيف
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Hearing Modal */}
      <Modal
        open={hearingOpen}
        title="إضافة جلسة للقضية"
        onClose={() => setHearingOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setHearingOpen(false)}>إلغاء</button>
            <button type="submit" form="detail-hearing-form" className="btn btn-primary" disabled={quickSaving}>
              {quickSaving ? 'جارٍ الحفظ...' : 'حفظ الجلسة'}
            </button>
          </>
        }
      >
        <form id="detail-hearing-form" onSubmit={handleCreateHearing} className="form-grid">
          <FormField label="المحكمة" required>
            <input type="text" className="input" value={hearingCourt} onChange={(e) => setHearingCourt(e.target.value)} />
          </FormField>
          <FormField label="تاريخ ووقت الجلسة" required>
            <input type="datetime-local" className="input" value={hearingDateTime} onChange={(e) => setHearingDateTime(e.target.value)} />
          </FormField>
          <FormField label="نتيجة الجلسة" fullSpan>
            <input type="text" className="input" value={hearingOutcome} onChange={(e) => setHearingOutcome(e.target.value)} placeholder="أو الحالة المبدئية للجلسة" />
          </FormField>
          <FormField label="موعد الجلسة القادمة">
            <input type="date" className="input" value={hearingNextDate} onChange={(e) => setHearingNextDate(e.target.value)} />
          </FormField>
        </form>
      </Modal>

      {/* Quick Task Modal */}
      <Modal
        open={taskOpen}
        title="إضافة مهمة للقضية"
        onClose={() => setTaskOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setTaskOpen(false)}>إلغاء</button>
            <button type="submit" form="detail-task-form" className="btn btn-primary" disabled={quickSaving}>
              {quickSaving ? 'جارٍ الحفظ...' : 'حفظ المهمة'}
            </button>
          </>
        }
      >
        <form id="detail-task-form" onSubmit={handleCreateTask} className="form-grid">
          <FormField label="عنوان المهمة" required fullSpan>
            <input type="text" className="input" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="مثال: تجهيز حافظة المستندات" />
          </FormField>
          <FormField label="المسؤول" required>
            <input type="text" className="input" value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} />
          </FormField>
          <FormField label="تاريخ الاستحقاق" required>
            <input type="date" className="input" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
          </FormField>
          <FormField label="الأولوية" required>
            <select className="select" value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}>
              <option value="high">{TASK_PRIORITY_LABELS.high}</option>
              <option value="medium">{TASK_PRIORITY_LABELS.medium}</option>
              <option value="low">{TASK_PRIORITY_LABELS.low}</option>
            </select>
          </FormField>
          <FormField label="الحالة">
            <input type="text" className="input" disabled value={TASK_STATUS_LABELS.todo} />
          </FormField>
        </form>
      </Modal>

      {/* Quick Document Modal */}
      <Modal
        open={docOpen}
        title="إضافة مستند تجريبي للقضية"
        onClose={() => setDocOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDocOpen(false)}>إلغاء</button>
            <button type="submit" form="detail-doc-form" className="btn btn-primary" disabled={quickSaving}>
              {quickSaving ? 'جارٍ الحفظ...' : 'أرشفة المستند'}
            </button>
          </>
        }
      >
        <form id="detail-doc-form" onSubmit={handleCreateDoc} className="form-grid">
          <FormField label="عنوان المستند" required>
            <input type="text" className="input" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="مثال: مذكرة رد تجريبية" />
          </FormField>
          <FormField label="اسم الملف التجريبي" required>
            <input type="text" className="input" value={docFileName} onChange={(e) => setDocFileName(e.target.value)} placeholder="مذكرة_تجريبية.pdf" />
          </FormField>
          <FormField label="نوع الملف" required>
            <select className="select" value={docFileType} onChange={(e) => setDocFileType(e.target.value)}>
              <option value="PDF">PDF</option>
              <option value="DOCX">DOCX</option>
              <option value="PNG">PNG</option>
              <option value="TXT">TXT</option>
            </select>
          </FormField>
          <FormField label="تصنيف المستند" required>
            <select className="select" value={docCategory} onChange={(e) => setDocCategory(e.target.value)}>
              {docCategory && !terms.docCategories.includes(docCategory) && (
                <option value={docCategory}>{docCategory}</option>
              )}
              {terms.docCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </FormField>
          <FormField label="ملف الأرشيف (خزانة / درج)" fullSpan>
            <select className="select" value={docFolderId} onChange={(e) => setDocFolderId(e.target.value)}>
              <option value="">بدون تحديد مجلد أرشيف</option>
              {hierarchy?.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.folderCode} — {f.title} ({f.cabinetName} / {f.drawerName})
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="ملخص تجريبي" fullSpan>
            <textarea rows={2} className="textarea" value={docSummary} onChange={(e) => setDocSummary(e.target.value)} />
          </FormField>
        </form>
      </Modal>

      <PrintCaseReportModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        branding={branding}
        detail={detail}
        initialMode={printMode}
      />
    </div>
  );
}
