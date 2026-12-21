import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  FileBarChart2,
  FileText,
  Layers,
  Printer,
  User,
  Users
} from 'lucide-react';
import {
  ACCOUNT_ENTRY_TYPE_LABELS,
  ADMIN_WORK_STATUS_LABELS,
  CASE_STATUS_LABELS,
  POA_STATUS_LABELS,
  type CaseDetailData,
  type Client,
  type ClientFullReportData,
  type LegalCase,
  type OfficeBranding,
  type OfficeOverviewReportData
} from '@shared/types';
import { api } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useToast } from '../components/ToastProvider';
import { OfficeLogo } from '../components/OfficeLogo';
import { EmptyState, PageHeader } from '../components/UiPrimitives';
import { formatDateAr, formatDateTimeAr, formatFileSize, todayInputDate } from '../utils/format';

export type ReportsMode = 'single-client' | 'single-case' | 'all-clients' | 'all-cases' | 'combined';

interface ReportsPageProps {
  branding: OfficeBranding;
  initialMode?: ReportsMode;
  initialClientId?: string;
  initialCaseId?: string;
  onNavigate?: (path: string) => void;
}

function formatMoney(value: number): string {
  return `${new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(value)} ج.م`;
}

export function ReportsPage({
  branding,
  initialMode = 'combined',
  initialClientId = '',
  initialCaseId = ''
}: ReportsPageProps) {
  const { can } = useCurrentUser();
  const canPrint = can('canPrint');
  const { showToast } = useToast();

  const [mode, setMode] = useState<ReportsMode>(initialMode);
  const [clients, setClients] = useState<Client[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [selectedClientId, setSelectedClientId] = useState(initialClientId);
  const [selectedCaseId, setSelectedCaseId] = useState(initialCaseId);
  const [caseDetailMode, setCaseDetailMode] = useState<'summary' | 'full'>('full');

  const [clientFilterQuery, setClientFilterQuery] = useState('');
  const [caseStatusFilter, setCaseStatusFilter] = useState('all');

  const [clientReport, setClientReport] = useState<ClientFullReportData | null>(null);
  const [caseDetail, setCaseDetail] = useState<CaseDetailData | null>(null);
  const [overview, setOverview] = useState<OfficeOverviewReportData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialClientId) setSelectedClientId(initialClientId);
  }, [initialClientId]);

  useEffect(() => {
    if (initialCaseId) setSelectedCaseId(initialCaseId);
  }, [initialCaseId]);

  const loadDirectory = useCallback(async () => {
    try {
      const [clientsList, casesList] = await Promise.all([api.clients.list(), api.cases.list()]);
      setClients(clientsList);
      setCases(casesList);
      setSelectedClientId((prev) => prev || clientsList[0]?.id || '');
      setSelectedCaseId((prev) => prev || casesList[0]?.id || '');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل قوائم العملاء والقضايا', 'error');
    }
  }, [showToast]);

  const loadOverview = useCallback(async () => {
    if (!canPrint) return;
    setLoading(true);
    try {
      const data = await api.reports.overview();
      setOverview(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل التقرير الشامل', 'error');
    } finally {
      setLoading(false);
    }
  }, [canPrint, showToast]);

  const loadSingleClient = useCallback(async (clientId: string) => {
    if (!canPrint || !clientId) return;
    setLoading(true);
    try {
      const data = await api.reports.clientReport(clientId);
      setClientReport(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل تقرير العميل', 'error');
    } finally {
      setLoading(false);
    }
  }, [canPrint, showToast]);

  const loadSingleCase = useCallback(async (caseId: string) => {
    if (!canPrint || !caseId) return;
    setLoading(true);
    try {
      const data = await api.cases.getDetail(caseId);
      setCaseDetail(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل تقرير القضية', 'error');
    } finally {
      setLoading(false);
    }
  }, [canPrint, showToast]);

  useEffect(() => {
    if (canPrint) {
      void loadDirectory();
    }
  }, [canPrint, loadDirectory]);

  useEffect(() => {
    if (!canPrint) return;
    if (mode === 'all-clients' || mode === 'all-cases' || mode === 'combined') {
      void loadOverview();
    }
  }, [canPrint, mode, loadOverview]);

  useEffect(() => {
    if (!canPrint) return;
    if (mode === 'single-client' && selectedClientId) {
      void loadSingleClient(selectedClientId);
    }
  }, [canPrint, mode, selectedClientId, loadSingleClient]);

  useEffect(() => {
    if (!canPrint) return;
    if (mode === 'single-case' && selectedCaseId) {
      void loadSingleCase(selectedCaseId);
    }
  }, [canPrint, mode, selectedCaseId, loadSingleCase]);

  const filteredClients = useMemo(() => {
    const list = overview?.clients ?? [];
    const q = clientFilterQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.fileNumber.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [overview, clientFilterQuery]);

  const filteredCases = useMemo(() => {
    const list = overview?.cases ?? [];
    if (caseStatusFilter === 'all') return list;
    return list.filter((c) => c.status === caseStatusFilter);
  }, [overview, caseStatusFilter]);

  if (!canPrint) {
    return (
      <div>
        <PageHeader
          title="مركز التقارير والطباعة"
          subtitle="استخراج تقارير العملاء والقضايا والتقرير الشامل للمكتب."
        />
        <EmptyState
          icon={<FileBarChart2 size={26} />}
          title="التقارير والطباعة غير متاحة لهذا الحساب"
          description="ليس لديك صلاحية الطباعة واستخراج التقارير. يرجى مراجعة مدير المكتب لتفعيل صلاحية (طباعة)."
        />
      </div>
    );
  }

  const today = todayInputDate();

  const reportModes: Array<{ id: ReportsMode; title: string; subtitle: string; icon: typeof Users }> = [
    { id: 'single-client', title: 'تقرير عميل منفصل', subtitle: 'كل بيانات العميل وقضاياه وحساباته', icon: User },
    { id: 'single-case', title: 'تقرير قضية منفصل', subtitle: 'ملخص القضية أو ملف القضية بالكامل', icon: FileText },
    { id: 'all-clients', title: 'تقرير كل العملاء', subtitle: 'كشف شامل بجميع العملاء والأتعاب', icon: Users },
    { id: 'all-cases', title: 'تقرير كل القضايا', subtitle: 'كشف شامل بكل القضايا وحالاتها', icon: Briefcase },
    { id: 'combined', title: 'التقرير الشامل للمكتب', subtitle: 'كل العملاء + كل القضايا في تقرير واحد', icon: Layers }
  ];

  const reportHeadingTitle =
    mode === 'single-client'
      ? 'تقرير شامل لبيانات العميل'
      : mode === 'single-case'
        ? caseDetailMode === 'summary'
          ? 'تقرير ملخص القضية'
          : 'تقرير ملف القضية الكامل'
        : mode === 'all-clients'
          ? 'التقرير الكامل لجميع العملاء'
          : mode === 'all-cases'
            ? 'التقرير الكامل لجميع القضايا'
            : 'التقرير الشامل لجميع العملاء والقضايا';

  return (
    <div>
      <PageHeader
        title="مركز التقارير والطباعة"
        subtitle="إصدار وطباعة تقارير منفصلة لكل عميل أو قضية، أو تقارير شاملة لكل العملاء والقضايا بضغطة واحدة."
        actions={
          <button
            type="button"
            className="btn btn-primary no-print"
            onClick={() => window.print()}
            disabled={loading}
          >
            <Printer size={16} /> طباعة التقرير الآن / حفظ PDF
          </button>
        }
      />

      <div className="reports-mode-grid no-print" role="tablist" aria-label="اختر نوع التقرير">
        {reportModes.map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`report-mode-card ${active ? 'active' : ''}`}
              onClick={() => setMode(item.id)}
            >
              <span className="report-mode-icon">
                <Icon size={18} />
              </span>
              <span>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>{item.title}</strong>
                <span style={{ fontSize: '0.74rem', color: 'var(--color-ink-secondary)' }}>{item.subtitle}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Mode-specific Controls */}
      <div className="filters-bar no-print">
        {mode === 'single-client' && (
          <div className="filter-control" style={{ minWidth: 280 }}>
            <label htmlFor="report-client-select">اختر العميل لإصدار تقريره المنفصل</label>
            <select
              id="report-client-select"
              className="select"
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
            >
              {clients.length === 0 && <option value="">لا يوجد عملاء</option>}
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fileNumber} — {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {mode === 'single-case' && (
          <>
            <div className="filter-control" style={{ minWidth: 300 }}>
              <label htmlFor="report-case-select">اختر القضية لإصدار تقريرها المنفصل</label>
              <select
                id="report-case-select"
                className="select"
                value={selectedCaseId}
                onChange={(e) => setSelectedCaseId(e.target.value)}
              >
                {cases.length === 0 && <option value="">لا توجد قضايا</option>}
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.caseNumber} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="filter-control">
              <label htmlFor="report-case-scope">نطاق التقرير</label>
              <select
                id="report-case-scope"
                className="select"
                value={caseDetailMode}
                onChange={(e) => setCaseDetailMode(e.target.value as 'summary' | 'full')}
              >
                <option value="full">تقرير القضية بالكامل</option>
                <option value="summary">ملخص القضية فقط</option>
              </select>
            </div>
          </>
        )}

        {(mode === 'all-clients' || mode === 'combined') && (
          <div className="filter-control" style={{ minWidth: 220 }}>
            <label htmlFor="report-client-filter">تصفية العملاء (اختياري)</label>
            <input
              id="report-client-filter"
              type="search"
              className="input"
              placeholder="الاسم أو رقم الملف أو الهاتف..."
              value={clientFilterQuery}
              onChange={(e) => setClientFilterQuery(e.target.value)}
            />
          </div>
        )}

        {(mode === 'all-cases' || mode === 'combined') && (
          <div className="filter-control">
            <label htmlFor="report-case-status">تصفية حالة القضايا</label>
            <select
              id="report-case-status"
              className="select"
              value={caseStatusFilter}
              onChange={(e) => setCaseStatusFilter(e.target.value)}
            >
              <option value="all">جميع الحالات</option>
              <option value="open">المفتوحة فقط</option>
              <option value="pending">المعلقة فقط</option>
              <option value="closed">المغلقة فقط</option>
            </select>
          </div>
        )}
      </div>

      {/* Printable Report Canvas */}
      <div id="printable-office-report" className="report-sheet-paper">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            borderBottom: '2px solid #0f2942',
            paddingBottom: 12,
            marginBottom: 14
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <OfficeLogo logoDataUrl={branding.logoDataUrl} officeName={branding.officeName} size={56} />
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', color: '#0f2942' }}>{branding.officeName}</h2>
              <div style={{ fontSize: '0.84rem', color: '#334155' }}>{branding.counselorName}</div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                {[branding.address, branding.phone].filter(Boolean).join(' • ')}
              </div>
            </div>
          </div>
          <div style={{ textAlign: 'end' }}>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f2942' }}>{reportHeadingTitle}</div>
            <div style={{ fontSize: '0.8rem', color: '#475569' }}>تاريخ الإصدار: {formatDateAr(today)}</div>
          </div>
        </div>

        {loading && <div style={{ padding: 24, textAlign: 'center' }}>جارٍ إعداد التقرير...</div>}

        {/* Single Client Full Report */}
        {!loading && mode === 'single-client' && clientReport && (
          <>
            <div className="report-info-grid">
              <div><strong>اسم العميل:</strong> {clientReport.client.name}</div>
              <div><strong>رقم الملف:</strong> {clientReport.client.fileNumber}</div>
              <div><strong>الهاتف:</strong> <span dir="ltr">{clientReport.client.phone}</span></div>
              <div><strong>البريد:</strong> {clientReport.client.email || '—'}</div>
              <div><strong>العنوان:</strong> {clientReport.client.address || '—'}</div>
              <div><strong>تاريخ التسجيل:</strong> {formatDateAr(clientReport.client.createdAt)}</div>
              {clientReport.client.notes && (
                <div style={{ gridColumn: '1 / -1' }}><strong>ملاحظات:</strong> {clientReport.client.notes}</div>
              )}
            </div>

            <div className="report-kpi-grid">
              <div className="report-kpi-card"><span>القضايا</span><strong>{clientReport.cases.length}</strong></div>
              <div className="report-kpi-card"><span>التوكيلات</span><strong>{clientReport.poas.length}</strong></div>
              <div className="report-kpi-card"><span>الأعمال الإدارية</span><strong>{clientReport.adminWorks.length}</strong></div>
              <div className="report-kpi-card"><span>الأتعاب المتفق عليها</span><strong>{formatMoney(clientReport.accountsSummary.totalFeesAgreed)}</strong></div>
              <div className="report-kpi-card"><span>المحصّل</span><strong>{formatMoney(clientReport.accountsSummary.totalCollected)}</strong></div>
              <div className="report-kpi-card"><span>المتبقي</span><strong>{formatMoney(clientReport.accountsSummary.remainingFees)}</strong></div>
            </div>

            <div className="report-section-block">
              <h4 className="report-section-heading">قضايا العميل ({clientReport.cases.length})</h4>
              {clientReport.cases.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد قضايا مرتبطة بهذا العميل.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>الفايل</th>
                      <th>رقم القضية</th>
                      <th>العنوان</th>
                      <th>النوع / الدرجة</th>
                      <th>المحكمة والدائرة</th>
                      <th>الخصم</th>
                      <th>الحالة</th>
                      <th>مكان الأرشيف</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientReport.cases.map((cs) => (
                      <tr key={cs.id}>
                        <td>{cs.paperFileNumber || '—'}</td>
                        <td>{cs.caseNumber}</td>
                        <td>{cs.title}</td>
                        <td>{cs.caseType} — {cs.litigationDegree}</td>
                        <td>{cs.court}{cs.circuit ? ` / ${cs.circuit}` : ''}</td>
                        <td>{cs.opponent}</td>
                        <td>{CASE_STATUS_LABELS[cs.status]}</td>
                        <td>{cs.physicalArchiveLocation || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="report-section-block">
              <h4 className="report-section-heading">التوكيلات ({clientReport.poas.length})</h4>
              {clientReport.poas.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد توكيلات مسجلة.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>رقم التوكيل</th><th>النوع</th><th>الوكيل</th><th>مكتب التوثيق</th><th>التاريخ</th><th>الحالة</th></tr>
                  </thead>
                  <tbody>
                    {clientReport.poas.map((p) => (
                      <tr key={p.id}>
                        <td>{p.poaNumber}</td><td>{p.poaType}</td><td>{p.attorneyName}</td>
                        <td>{p.notaryOffice}</td><td>{formatDateAr(p.issueDate)}</td><td>{POA_STATUS_LABELS[p.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="report-section-block">
              <h4 className="report-section-heading">الأعمال الإدارية ({clientReport.adminWorks.length})</h4>
              {clientReport.adminWorks.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد أعمال إدارية مرتبطة.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>رقم العمل</th><th>الموضوع</th><th>الجهة</th><th>المكلف</th><th>التاريخ</th><th>الحالة</th></tr>
                  </thead>
                  <tbody>
                    {clientReport.adminWorks.map((w) => (
                      <tr key={w.id}>
                        <td>{w.workNumber}</td><td>{w.title}</td><td>{w.authority}</td>
                        <td>{w.assignedTo}</td><td>{formatDateAr(w.workDate)}</td><td>{ADMIN_WORK_STATUS_LABELS[w.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="report-section-block">
              <h4 className="report-section-heading">القيود المالية ({clientReport.accountEntries.length})</h4>
              {clientReport.accountEntries.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد قيود مالية مسجلة.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>رقم السند</th><th>النوع</th><th>البيان</th><th>المبلغ</th><th>طريقة الدفع</th><th>التاريخ</th></tr>
                  </thead>
                  <tbody>
                    {clientReport.accountEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.entryNumber}</td><td>{ACCOUNT_ENTRY_TYPE_LABELS[entry.entryType]}</td>
                        <td>{entry.title}</td><td>{formatMoney(entry.amount)}</td>
                        <td>{entry.paymentMethod}</td><td>{formatDateAr(entry.entryDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="report-section-block">
              <h4 className="report-section-heading">المستندات المؤرشفة ({clientReport.documents.length})</h4>
              {clientReport.documents.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد مستندات مؤرشفة.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>العنوان</th><th>اسم الملف</th><th>التصنيف</th><th>الحجم</th><th>الموقع</th></tr>
                  </thead>
                  <tbody>
                    {clientReport.documents.map((doc) => (
                      <tr key={doc.id}>
                        <td>{doc.title}</td><td>{doc.fileName}</td><td>{doc.docCategory}</td>
                        <td>{formatFileSize(doc.fileSizeBytes)}</td>
                        <td>{doc.cabinetName ? `${doc.cabinetName} / ${doc.drawerName ?? ''}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {/* Single Case Report */}
        {!loading && mode === 'single-case' && caseDetail && (
          <>
            <div className="report-info-grid">
              <div><strong>رقم القضية:</strong> {caseDetail.legalCase.caseNumber}</div>
              <div><strong>رقم الفايل الورقي:</strong> {caseDetail.legalCase.paperFileNumber || '—'}</div>
              <div><strong>عنوان القضية:</strong> {caseDetail.legalCase.title}</div>
              <div><strong>العميل:</strong> {caseDetail.client?.name || caseDetail.legalCase.clientName || '—'}</div>
              <div><strong>نوع القضية:</strong> {caseDetail.legalCase.caseType}</div>
              <div><strong>درجة التقاضي:</strong> {caseDetail.legalCase.litigationDegree}</div>
              <div><strong>المحكمة والدائرة:</strong> {caseDetail.legalCase.court}{caseDetail.legalCase.circuit ? ` / ${caseDetail.legalCase.circuit}` : ''}</div>
              <div><strong>الخصم:</strong> {caseDetail.legalCase.opponent}</div>
              <div><strong>المحامي المسؤول:</strong> {caseDetail.legalCase.assignedLawyerName}</div>
              <div><strong>الحالة:</strong> {CASE_STATUS_LABELS[caseDetail.legalCase.status]}</div>
              <div><strong>الجلسة القادمة:</strong> {caseDetail.legalCase.nextHearingDate ? formatDateAr(caseDetail.legalCase.nextHearingDate) : '—'}</div>
              <div><strong>آخر موعد للطعن:</strong> {caseDetail.legalCase.appealDeadline ? formatDateAr(caseDetail.legalCase.appealDeadline) : '—'}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>مكان الحفظ بالأرشيف الفعلي:</strong> {caseDetail.legalCase.physicalArchiveLocation || '—'}</div>
              {caseDetail.legalCase.notes && (
                <div style={{ gridColumn: '1 / -1' }}><strong>ملاحظات:</strong> {caseDetail.legalCase.notes}</div>
              )}
            </div>

            {caseDetailMode === 'full' && (
              <>
                <div className="report-section-block">
                  <h4 className="report-section-heading">الجلسات ({caseDetail.hearings.length})</h4>
                  {caseDetail.hearings.length === 0 ? (
                    <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد جلسات مسجلة.</p>
                  ) : (
                    <table>
                      <thead>
                        <tr><th>المحكمة</th><th>التاريخ والوقت</th><th>النتيجة</th><th>الجلسة القادمة</th></tr>
                      </thead>
                      <tbody>
                        {caseDetail.hearings.map((h) => (
                          <tr key={h.id}>
                            <td>{h.court}</td>
                            <td>{formatDateTimeAr(h.sessionDateTime)}</td>
                            <td>{h.outcome || '—'}</td>
                            <td>{h.nextSessionDate ? formatDateAr(h.nextSessionDate) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="report-section-block">
                  <h4 className="report-section-heading">السجل الزمني وتطورات القضية ({caseDetail.timeline.length})</h4>
                  {caseDetail.timeline.length === 0 ? (
                    <p style={{ fontSize: '0.84rem', color: '#64748b' }}>السجل الزمني فارغ.</p>
                  ) : (
                    <table>
                      <thead>
                        <tr><th>التاريخ</th><th>الحدث</th><th>التفاصيل</th><th>بواسطة</th></tr>
                      </thead>
                      <tbody>
                        {caseDetail.timeline.map((item) => (
                          <tr key={item.id}>
                            <td>{formatDateTimeAr(item.eventDate)}</td>
                            <td>{item.title}</td>
                            <td>{item.description || '—'}</td>
                            <td>{item.authorName}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="report-section-block">
                  <h4 className="report-section-heading">المستندات المرتبطة ({caseDetail.documents.length})</h4>
                  {caseDetail.documents.length === 0 ? (
                    <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد مستندات مرتبطة.</p>
                  ) : (
                    <table>
                      <thead>
                        <tr><th>العنوان</th><th>اسم الملف</th><th>التصنيف</th><th>الحجم</th></tr>
                      </thead>
                      <tbody>
                        {caseDetail.documents.map((doc) => (
                          <tr key={doc.id}>
                            <td>{doc.title}</td><td>{doc.fileName}</td><td>{doc.docCategory}</td><td>{formatFileSize(doc.fileSizeBytes)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* All Clients / All Cases / Combined Office Overview Report */}
        {!loading && (mode === 'all-clients' || mode === 'all-cases' || mode === 'combined') && overview && (
          <>
            <div className="report-kpi-grid">
              <div className="report-kpi-card"><span>إجمالي العملاء</span><strong>{overview.stats.totalClients}</strong></div>
              <div className="report-kpi-card"><span>إجمالي القضايا</span><strong>{overview.stats.totalCases}</strong></div>
              <div className="report-kpi-card"><span>مفتوحة / معلقة / مغلقة</span><strong>{overview.stats.openCases} / {overview.stats.pendingCases} / {overview.stats.closedCases}</strong></div>
              <div className="report-kpi-card"><span>التوكيلات</span><strong>{overview.stats.totalPoas}</strong></div>
              <div className="report-kpi-card"><span>إجمالي الأتعاب</span><strong>{formatMoney(overview.stats.totalFeesAgreed)}</strong></div>
              <div className="report-kpi-card"><span>المحصّل / المتبقي</span><strong>{formatMoney(overview.stats.totalCollected)} / {formatMoney(overview.stats.remainingFees)}</strong></div>
            </div>

            {(mode === 'all-clients' || mode === 'combined') && (
              <div className="report-section-block">
                <h4 className="report-section-heading">سجل كل العملاء ({filteredClients.length})</h4>
                {filteredClients.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا يوجد عملاء مسجلون.</p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>رقم الملف</th>
                        <th>اسم العميل</th>
                        <th>الهاتف</th>
                        <th>البريد / العنوان</th>
                        <th>القضايا</th>
                        <th>التوكيلات</th>
                        <th>الأتعاب</th>
                        <th>المحصّل</th>
                        <th>المتبقي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredClients.map((c) => (
                        <tr key={c.id}>
                          <td>{c.fileNumber}</td>
                          <td><strong>{c.name}</strong></td>
                          <td dir="ltr">{c.phone}</td>
                          <td>{[c.email, c.address].filter(Boolean).join(' • ') || '—'}</td>
                          <td>{c.casesCount ?? 0}</td>
                          <td>{c.poasCount}</td>
                          <td>{formatMoney(c.totalFeesAgreed)}</td>
                          <td>{formatMoney(c.totalCollected)}</td>
                          <td>{formatMoney(c.remainingFees)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {(mode === 'all-cases' || mode === 'combined') && (
              <div className="report-section-block">
                <h4 className="report-section-heading">سجل كل القضايا ({filteredCases.length})</h4>
                {filteredCases.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد قضايا مطابقة.</p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>الفايل</th>
                        <th>رقم القضية</th>
                        <th>العنوان</th>
                        <th>العميل</th>
                        <th>النوع والدرجة</th>
                        <th>المحكمة والدائرة</th>
                        <th>الخصم</th>
                        <th>الحالة</th>
                        <th>الأرشيف الفعلي</th>
                        <th>ميعاد الطعن</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCases.map((cs) => (
                        <tr key={cs.id}>
                          <td>{cs.paperFileNumber || '—'}</td>
                          <td>{cs.caseNumber}</td>
                          <td>{cs.title}</td>
                          <td>{cs.clientName || '—'}</td>
                          <td>{cs.caseType} — {cs.litigationDegree}</td>
                          <td>{cs.court}{cs.circuit ? ` / ${cs.circuit}` : ''}</td>
                          <td>{cs.opponent}</td>
                          <td>{CASE_STATUS_LABELS[cs.status]}</td>
                          <td>{cs.physicalArchiveLocation || '—'}</td>
                          <td>{cs.appealDeadline ? formatDateAr(cs.appealDeadline) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </>
        )}

        <div className="report-signature-row">
          <div>اعتماد المكتب: {branding.counselorName}</div>
          <div>التوقيع / الختم: _____________________</div>
        </div>
      </div>
    </div>
  );
}
