import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Briefcase,
  ClipboardList,
  Eye,
  FileSignature,
  FolderArchive,
  RotateCcw,
  Search
} from 'lucide-react';
import {
  ADMIN_WORK_STATUS_LABELS,
  CASE_STATUS_LABELS,
  POA_STATUS_LABELS,
  type AdminWork,
  type LegalCase,
  type PowerOfAttorney
} from '@shared/types';
import { api } from '../services/api';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useToast } from '../components/ToastProvider';
import { CaseStatusBadge, EmptyState, PageHeader } from '../components/UiPrimitives';
import { formatDateAr } from '../utils/format';

export type QuickSearchTab = 'cases' | 'poa' | 'admin-works';

export function QuickSearchPage({
  initialTab = 'cases',
  onNavigate
}: {
  initialTab?: QuickSearchTab;
  onNavigate: (path: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<QuickSearchTab>(initialTab);
  const { showToast } = useToast();
  const { terms } = useLookupTerms();
  const { can } = useCurrentUser();
  const canSearch = can('canSearch');
  const canDownload = can('canDownload');

  // Case search filters
  const [casePaperFile, setCasePaperFile] = useState('');
  const [caseNumber, setCaseNumber] = useState('');
  const [caseCourt, setCaseCourt] = useState('');
  const [caseCircuit, setCaseCircuit] = useState('');
  const [caseArchiveLocation, setCaseArchiveLocation] = useState('');
  const [caseStatus, setCaseStatus] = useState('all');
  const [caseGeneral, setCaseGeneral] = useState('');
  const [caseResults, setCaseResults] = useState<LegalCase[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);

  // POA search filters
  const [poaPaperFile, setPoaPaperFile] = useState('');
  const [poaSearch, setPoaSearch] = useState('');
  const [poaType, setPoaType] = useState('all');
  const [poaNotary, setPoaNotary] = useState('');
  const [poaArchiveLocation, setPoaArchiveLocation] = useState('');
  const [poaStatus, setPoaStatus] = useState('all');
  const [poaResults, setPoaResults] = useState<PowerOfAttorney[]>([]);
  const [loadingPoa, setLoadingPoa] = useState(false);

  // Admin works search filters
  const [workPaperFile, setWorkPaperFile] = useState('');
  const [workSearch, setWorkSearch] = useState('');
  const [workType, setWorkType] = useState('all');
  const [workAuthority, setWorkAuthority] = useState('');
  const [workArchiveLocation, setWorkArchiveLocation] = useState('');
  const [workStatus, setWorkStatus] = useState('all');
  const [workResults, setWorkResults] = useState<AdminWork[]>([]);
  const [loadingWorks, setLoadingWorks] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const fetchCases = useCallback(async () => {
    setLoadingCases(true);
    try {
      const rows = await api.cases.list({
        search: caseGeneral,
        paperFileNumber: casePaperFile,
        caseNumber,
        court: caseCourt,
        circuit: caseCircuit,
        archiveLocation: caseArchiveLocation,
        status: caseStatus
      });
      setCaseResults(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر البحث في القضايا', 'error');
    } finally {
      setLoadingCases(false);
    }
  }, [caseGeneral, casePaperFile, caseNumber, caseCourt, caseCircuit, caseArchiveLocation, caseStatus, showToast]);

  const fetchPoas = useCallback(async () => {
    setLoadingPoa(true);
    try {
      const rows = await api.poa.list({
        search: poaSearch,
        paperFileNumber: poaPaperFile,
        poaType,
        notaryOffice: poaNotary,
        archiveLocation: poaArchiveLocation,
        status: poaStatus
      });
      setPoaResults(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر البحث في التوكيلات', 'error');
    } finally {
      setLoadingPoa(false);
    }
  }, [poaSearch, poaPaperFile, poaType, poaNotary, poaArchiveLocation, poaStatus, showToast]);

  const fetchWorks = useCallback(async () => {
    setLoadingWorks(true);
    try {
      const rows = await api.adminWorks.list({
        search: workSearch,
        paperFileNumber: workPaperFile,
        workType,
        authority: workAuthority,
        archiveLocation: workArchiveLocation,
        status: workStatus
      });
      setWorkResults(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر البحث في الأعمال الإدارية', 'error');
    } finally {
      setLoadingWorks(false);
    }
  }, [workSearch, workPaperFile, workType, workAuthority, workArchiveLocation, workStatus, showToast]);

  useEffect(() => {
    if (activeTab === 'cases') fetchCases();
  }, [activeTab, fetchCases]);

  useEffect(() => {
    if (activeTab === 'poa') fetchPoas();
  }, [activeTab, fetchPoas]);

  useEffect(() => {
    if (activeTab === 'admin-works') fetchWorks();
  }, [activeTab, fetchWorks]);

  const switchTab = (tab: QuickSearchTab) => {
    setActiveTab(tab);
    onNavigate(`/search?tab=${tab}`);
  };

  if (!canSearch) {
    return (
      <div>
        <PageHeader
          title="شاشة البحث السريع المتخصص"
          subtitle="غير مصرح لك باستخدام البحث السريع."
          actions={
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/')}>
              <ArrowRight size={16} /> العودة للرئيسية
            </button>
          }
        />
        <EmptyState
          icon={<Search size={24} />}
          title="البحث غير متاح لهذا الحساب"
          description="ليس لديك صلاحية البحث في القضايا والتوكيلات والأعمال الإدارية. راجع مدير المكتب لتفعيل صلاحية البحث."
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="شاشة البحث السريع المتخصص"
        subtitle="بحث مباشر في القضايا (بالرقم والمحكمة والدائرة ومكان الحفظ بالأرشيف) والتوكيلات والأعمال الإدارية."
        actions={
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/')}>
            <ArrowRight size={16} /> العودة للرئيسية
          </button>
        }
      />

      <div className="tabs-bar" role="tablist" aria-label="أقسام البحث السريع">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cases'}
          className={`tab-btn ${activeTab === 'cases' ? 'active' : ''}`}
          onClick={() => switchTab('cases')}
        >
          <Briefcase size={16} /> بحث قضايا
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'poa'}
          className={`tab-btn ${activeTab === 'poa' ? 'active' : ''}`}
          onClick={() => switchTab('poa')}
        >
          <FileSignature size={16} /> بحث توكيلات
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'admin-works'}
          className={`tab-btn ${activeTab === 'admin-works' ? 'active' : ''}`}
          onClick={() => switchTab('admin-works')}
        >
          <ClipboardList size={16} /> بحث أعمال إدارية
        </button>
      </div>

      {/* Tab 1: Cases Quick Search */}
      {activeTab === 'cases' && (
        <div>
          <div className="filters-bar">
            <div className="filter-control" style={{ maxWidth: 140 }}>
              <label htmlFor="qs-case-paper">رقم الفايل الورقي</label>
              <input
                id="qs-case-paper"
                type="search"
                className="input"
                placeholder="1، 2، 3..."
                value={casePaperFile}
                onChange={(e) => setCasePaperFile(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-case-number">رقم القضية</label>
              <input
                id="qs-case-number"
                type="search"
                className="input"
                placeholder="مثال: CASE-2026-101"
                value={caseNumber}
                onChange={(e) => setCaseNumber(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-case-court">المحكمة</label>
              <input
                id="qs-case-court"
                type="search"
                className="input"
                placeholder="اسم المحكمة..."
                value={caseCourt}
                onChange={(e) => setCaseCourt(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-case-circuit">الدائرة</label>
              <input
                id="qs-case-circuit"
                type="search"
                className="input"
                placeholder="رقم أو اسم الدائرة..."
                value={caseCircuit}
                onChange={(e) => setCaseCircuit(e.target.value)}
              />
            </div>

            <div className="filter-control" style={{ minWidth: 230 }}>
              <label htmlFor="qs-case-archive">
                مكان حفظ الملف في الأرشيف الفعلي (رقم الرف / الدرج / الصندوق)
              </label>
              <input
                id="qs-case-archive"
                type="search"
                className="input"
                placeholder="مثال: رف أ-1 / درج 1 / صندوق 101"
                value={caseArchiveLocation}
                onChange={(e) => setCaseArchiveLocation(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-case-general">بحث نصي (العميل / العنوان / الخصم)</label>
              <input
                id="qs-case-general"
                type="search"
                className="input"
                placeholder="اسم العميل، العنوان، الخصم..."
                value={caseGeneral}
                onChange={(e) => setCaseGeneral(e.target.value)}
              />
            </div>

            <div className="filter-control" style={{ maxWidth: 160 }}>
              <label htmlFor="qs-case-status">الحالة</label>
              <select
                id="qs-case-status"
                className="select"
                value={caseStatus}
                onChange={(e) => setCaseStatus(e.target.value)}
              >
                <option value="all">الكل</option>
                <option value="open">{CASE_STATUS_LABELS.open}</option>
                <option value="pending">{CASE_STATUS_LABELS.pending}</option>
                <option value="closed">{CASE_STATUS_LABELS.closed}</option>
              </select>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setCasePaperFile('');
                setCaseNumber('');
                setCaseCourt('');
                setCaseCircuit('');
                setCaseArchiveLocation('');
                setCaseStatus('all');
                setCaseGeneral('');
              }}
            >
              <RotateCcw size={15} /> مسح
            </button>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Search size={18} color="var(--color-navy-700)" />
                نتائج بحث القضايا ({caseResults.length})
              </h3>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('/cases')}>
                إدارة القضايا
              </button>
            </div>

            {loadingCases ? (
              <div className="card-body">جارٍ البحث في القضايا...</div>
            ) : caseResults.length === 0 ? (
              <EmptyState
                icon={<Briefcase size={24} />}
                title="لا توجد قضايا مطابقة لبحثك"
                description="جرّب تعديل رقم القضية أو المحكمة أو الدائرة أو مكان الحفظ في الأرشيف."
              />
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>رقم الفايل ومكان الحفظ</th>
                      <th>رقم القضية</th>
                      <th>عنوان القضية والعميل</th>
                      <th>المحكمة</th>
                      <th>الدائرة</th>
                      <th>الأرشفة الإلكترونية</th>
                      <th>الحالة</th>
                      <th>إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {caseResults.map((cs) => (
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
                          <button type="button" className="link-btn" onClick={() => onNavigate(`/cases/${cs.id}`)}>
                            {cs.title}
                          </button>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)' }}>
                            {cs.clientName || '—'}
                          </div>
                        </td>
                        <td>{cs.court}</td>
                        <td>{cs.circuit || '—'}</td>
                        <td>
                          {canDownload ? (
                            <button
                              type="button"
                              className="badge badge-gold"
                              style={{ cursor: 'pointer' }}
                              onClick={() => onNavigate(`/archive?caseId=${cs.id}`)}
                            >
                              <FolderArchive size={13} />
                              {cs.documentsCount ?? 0} مستند إلكتروني
                              {cs.electronicFolderCodes ? ` (${cs.electronicFolderCodes})` : ''}
                            </button>
                          ) : (
                            <span className="badge badge-gold">
                              <FolderArchive size={13} />
                              {cs.documentsCount ?? 0} مستند إلكتروني
                              {cs.electronicFolderCodes ? ` (${cs.electronicFolderCodes})` : ''}
                            </span>
                          )}
                        </td>
                        <td>
                          <CaseStatusBadge status={cs.status} />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onNavigate(`/cases/${cs.id}`)}
                          >
                            <Eye size={14} /> فتح الملف
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Powers of Attorney Quick Search */}
      {activeTab === 'poa' && (
        <div>
          <div className="filters-bar">
            <div className="filter-control" style={{ maxWidth: 140 }}>
              <label htmlFor="qs-poa-paper">رقم الفايل الورقي</label>
              <input
                id="qs-poa-paper"
                type="search"
                className="input"
                placeholder="1، 2، 3..."
                value={poaPaperFile}
                onChange={(e) => setPoaPaperFile(e.target.value)}
              />
            </div>

            <div className="filter-control" style={{ minWidth: 210 }}>
              <label htmlFor="qs-poa-search">رقم التوكيل / الموكل / الوكيل</label>
              <input
                id="qs-poa-search"
                type="search"
                className="input"
                placeholder="رقم التوكيل، اسم الموكل، المحامي..."
                value={poaSearch}
                onChange={(e) => setPoaSearch(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-poa-type">نوع التوكيل</label>
              <select
                id="qs-poa-type"
                className="select"
                value={poaType}
                onChange={(e) => setPoaType(e.target.value)}
              >
                <option value="all">كل الأنواع</option>
                {terms.poaTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="filter-control">
              <label htmlFor="qs-poa-notary">مكتب التوثيق / الشهر العقاري</label>
              <input
                id="qs-poa-notary"
                type="search"
                className="input"
                placeholder="جهة التوثيق..."
                value={poaNotary}
                onChange={(e) => setPoaNotary(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-poa-archive">مكان الحفظ بالأرشيف الفعلي</label>
              <input
                id="qs-poa-archive"
                type="search"
                className="input"
                placeholder="رقم الرف / الدرج / الصندوق..."
                value={poaArchiveLocation}
                onChange={(e) => setPoaArchiveLocation(e.target.value)}
              />
            </div>

            <div className="filter-control" style={{ maxWidth: 160 }}>
              <label htmlFor="qs-poa-status">الحالة</label>
              <select
                id="qs-poa-status"
                className="select"
                value={poaStatus}
                onChange={(e) => setPoaStatus(e.target.value)}
              >
                <option value="all">الكل</option>
                <option value="active">{POA_STATUS_LABELS.active}</option>
                <option value="expired">{POA_STATUS_LABELS.expired}</option>
                <option value="revoked">{POA_STATUS_LABELS.revoked}</option>
              </select>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPoaPaperFile('');
                setPoaSearch('');
                setPoaType('all');
                setPoaNotary('');
                setPoaArchiveLocation('');
                setPoaStatus('all');
              }}
            >
              <RotateCcw size={15} /> مسح
            </button>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <FileSignature size={18} color="var(--color-navy-700)" />
                نتائج بحث التوكيلات ({poaResults.length})
              </h3>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('/poa')}>
                إدارة بيانات التوكيلات
              </button>
            </div>

            {loadingPoa ? (
              <div className="card-body">جارٍ البحث في التوكيلات...</div>
            ) : poaResults.length === 0 ? (
              <EmptyState
                icon={<FileSignature size={24} />}
                title="لا توجد توكيلات مطابقة"
                description="جرّب تغيير رقم التوكيل أو اسم الموكل أو جهة التوثيق."
              />
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>رقم الفايل ومكان الحفظ</th>
                      <th>رقم التوكيل</th>
                      <th>النوع</th>
                      <th>الموكل (العميل)</th>
                      <th>المحامي الوكيل</th>
                      <th>جهة التوثيق</th>
                      <th>الأرشيف الإلكتروني</th>
                      <th>تاريخ التحرير</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {poaResults.map((p) => (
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
                        <td><strong>{p.clientName}</strong></td>
                        <td>{p.attorneyName}</td>
                        <td>{p.notaryOffice}</td>
                        <td>{p.electronicDocRef ? <span className="badge badge-gold">{p.electronicDocRef}</span> : '—'}</td>
                        <td>{formatDateAr(p.issueDate)}</td>
                        <td>
                          <span className={`badge badge-${p.status === 'active' ? 'success' : p.status === 'expired' ? 'warning' : 'danger'}`}>
                            {POA_STATUS_LABELS[p.status]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Administrative Works Quick Search */}
      {activeTab === 'admin-works' && (
        <div>
          <div className="filters-bar">
            <div className="filter-control" style={{ maxWidth: 140 }}>
              <label htmlFor="qs-work-paper">رقم الفايل الورقي</label>
              <input
                id="qs-work-paper"
                type="search"
                className="input"
                placeholder="1، 2، 3..."
                value={workPaperFile}
                onChange={(e) => setWorkPaperFile(e.target.value)}
              />
            </div>

            <div className="filter-control" style={{ minWidth: 210 }}>
              <label htmlFor="qs-work-search">رقم العمل / الموضوع / المكلف</label>
              <input
                id="qs-work-search"
                type="search"
                className="input"
                placeholder="رقم العمل، الموضوع، اسم المكلف..."
                value={workSearch}
                onChange={(e) => setWorkSearch(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-work-type">نوع العمل الإداري</label>
              <select
                id="qs-work-type"
                className="select"
                value={workType}
                onChange={(e) => setWorkType(e.target.value)}
              >
                <option value="all">كل الأنواع</option>
                {terms.adminWorkTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="filter-control">
              <label htmlFor="qs-work-authority">الجهة المختصة</label>
              <input
                id="qs-work-authority"
                type="search"
                className="input"
                placeholder="قلم المحضرين، الشهر العقاري..."
                value={workAuthority}
                onChange={(e) => setWorkAuthority(e.target.value)}
              />
            </div>

            <div className="filter-control">
              <label htmlFor="qs-work-archive">مكان الحفظ بالأرشيف الفعلي</label>
              <input
                id="qs-work-archive"
                type="search"
                className="input"
                placeholder="رقم الرف / الدرج / الصندوق..."
                value={workArchiveLocation}
                onChange={(e) => setWorkArchiveLocation(e.target.value)}
              />
            </div>

            <div className="filter-control" style={{ maxWidth: 160 }}>
              <label htmlFor="qs-work-status">الحالة</label>
              <select
                id="qs-work-status"
                className="select"
                value={workStatus}
                onChange={(e) => setWorkStatus(e.target.value)}
              >
                <option value="all">الكل</option>
                <option value="pending">{ADMIN_WORK_STATUS_LABELS.pending}</option>
                <option value="in_progress">{ADMIN_WORK_STATUS_LABELS.in_progress}</option>
                <option value="completed">{ADMIN_WORK_STATUS_LABELS.completed}</option>
              </select>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setWorkPaperFile('');
                setWorkSearch('');
                setWorkType('all');
                setWorkAuthority('');
                setWorkArchiveLocation('');
                setWorkStatus('all');
              }}
            >
              <RotateCcw size={15} /> مسح
            </button>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <ClipboardList size={18} color="var(--color-navy-700)" />
                نتائج بحث الأعمال الإدارية ({workResults.length})
              </h3>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('/admin-works')}>
                إدارة الأعمال الإدارية
              </button>
            </div>

            {loadingWorks ? (
              <div className="card-body">جارٍ البحث في الأعمال الإدارية...</div>
            ) : workResults.length === 0 ? (
              <EmptyState
                icon={<ClipboardList size={24} />}
                title="لا توجد أعمال إدارية مطابقة"
                description="جرّب تغيير عبارة البحث أو الجهة أو مكان الحفظ."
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
                      <th>المكلف</th>
                      <th>التاريخ</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workResults.map((w) => (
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
                            <div style={{ fontSize: '0.77rem', color: 'var(--color-ink-secondary)' }}>
                              {w.clientName}{w.caseNumber ? ` • ${w.caseNumber}` : ''}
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

