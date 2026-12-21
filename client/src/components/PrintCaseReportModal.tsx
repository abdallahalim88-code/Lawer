import { useEffect, useState } from 'react';
import { FileText, Printer } from 'lucide-react';
import {
  CASE_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type CaseDetailData,
  type OfficeBranding
} from '@shared/types';
import { evaluateAppealDeadline } from '@shared/validation';
import { Modal } from './Modal';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { OfficeLogo } from './OfficeLogo';
import { formatDateAr, formatDateTimeAr, formatFileSize, todayInputDate } from '../utils/format';

export type CasePrintMode = 'summary' | 'full';

interface PrintCaseReportModalProps {
  open: boolean;
  onClose: () => void;
  branding: OfficeBranding;
  detail: CaseDetailData | null;
  loading?: boolean;
  initialMode?: CasePrintMode;
}

export function PrintCaseReportModal({
  open,
  onClose,
  branding,
  detail,
  loading = false,
  initialMode = 'summary'
}: PrintCaseReportModalProps) {
  const { can } = useCurrentUser();
  const canPrint = can('canPrint');
  const [mode, setMode] = useState<CasePrintMode>(initialMode);
  const [includeHearings, setIncludeHearings] = useState(true);
  const [includeTimeline, setIncludeTimeline] = useState(true);
  const [includeTasks, setIncludeTasks] = useState(true);
  const [includeDocuments, setIncludeDocuments] = useState(true);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setIncludeHearings(true);
      setIncludeTimeline(true);
      setIncludeTasks(true);
      setIncludeDocuments(true);
    }
  }, [open, initialMode]);

  const today = todayInputDate();
  const legalCase = detail?.legalCase;
  const client = detail?.client;
  const hearings = detail?.hearings ?? [];
  const timeline = detail?.timeline ?? [];
  const tasks = detail?.tasks ?? [];
  const documents = detail?.documents ?? [];
  const folders = detail?.folders ?? [];

  const appealInfo =
    legalCase?.appealDeadline && legalCase.status !== 'closed'
      ? evaluateAppealDeadline(legalCase.appealDeadline)
      : null;

  const latestOrUpcomingHearing = hearings[0] ?? null;
  const openTasks = tasks.filter((t) => t.status !== 'done');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'summary' ? 'معاينة وطباعة ملخص القضية' : 'معاينة وطباعة ملف القضية الكامل'}
      size="lg"
      footer={
        <div className="no-print" style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            إغلاق
          </button>
          {canPrint && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.print()}
              disabled={loading || !detail}
            >
              <Printer size={16} /> طباعة الآن
            </button>
          )}
        </div>
      }
    >
      {/* Print Mode Switcher (Hidden on print) */}
      <div className="no-print stack-sm" style={{ marginBottom: 16 }}>
        <div className="tabs-bar" role="tablist" aria-label="نمط طباعة القضية" style={{ marginBottom: 0 }}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'summary'}
            className={`tab-btn ${mode === 'summary' ? 'active' : ''}`}
            onClick={() => setMode('summary')}
          >
            <FileText size={15} /> طباعة ملخص القضية
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'full'}
            className={`tab-btn ${mode === 'full' ? 'active' : ''}`}
            onClick={() => setMode('full')}
          >
            <Printer size={15} /> طباعة القضية كاملة
          </button>
        </div>

        {mode === 'full' && (
          <div
            className="muted-box"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 14,
              padding: '8px 12px',
              fontSize: '0.85rem'
            }}
          >
            <span style={{ fontWeight: 700 }}>أقسام التقرير الكامل:</span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeHearings}
                onChange={(e) => setIncludeHearings(e.target.checked)}
              />
              سجل الجلسات ({hearings.length})
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeTimeline}
                onChange={(e) => setIncludeTimeline(e.target.checked)}
              />
              السجل الزمني ({timeline.length})
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeTasks}
                onChange={(e) => setIncludeTasks(e.target.checked)}
              />
              المهام ({tasks.length})
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeDocuments}
                onChange={(e) => setIncludeDocuments(e.target.checked)}
              />
              المستندات والأرشيف ({documents.length})
            </label>
          </div>
        )}
      </div>

      {loading ? (
        <div className="card-body">جارٍ تجهيز بيانات القضية للطباعة...</div>
      ) : !detail || !legalCase ? (
        <div className="empty-state" style={{ padding: '28px 12px' }}>
          <p>تعذر تحميل بيانات القضية للطباعة.</p>
        </div>
      ) : (
        <div id="printable-case-report" className="print-roll-sheet" dir="rtl">
          {/* Official White-Label Header */}
          <div className="print-roll-header">
            <div className="print-roll-brand">
              <OfficeLogo logoDataUrl={branding.logoDataUrl} officeName={branding.officeName} size={56} />
              <div>
                <h2 className="print-roll-office">{branding.officeName}</h2>
                <p className="print-roll-meta">
                  {branding.counselorName}
                  {branding.address ? ` • ${branding.address}` : ''}
                  {branding.phone ? ` • ${branding.phone}` : ''}
                </p>
              </div>
            </div>
            <div className="print-roll-title-box">
              <strong>{mode === 'summary' ? 'ملخص ملف القضية' : 'ملف القضية الشامل'}</strong>
              <span>رقم القضية: {legalCase.caseNumber}</span>
              <span>تاريخ الإصدار: {formatDateAr(today)}</span>
            </div>
          </div>

          {/* Title & Status Banner */}
          <div className="print-case-banner">
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-navy-900)' }}>
                {legalCase.title}
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--color-ink-secondary)', marginTop: 3 }}>
                رقم الفايل الورقي: <strong>{legalCase.paperFileNumber || '—'}</strong> • مكان الحفظ بالأرشيف:{' '}
                <strong>{legalCase.physicalArchiveLocation || 'غير محدد'}</strong>
              </div>
            </div>
            <span className="badge badge-navy">{CASE_STATUS_LABELS[legalCase.status]}</span>
          </div>

          {/* Core Case Metadata Table */}
          <table className="print-roll-table" style={{ marginBottom: 14 }}>
            <tbody>
              <tr>
                <th>الموكل (العميل)</th>
                <td>
                  <strong>{client?.name ?? legalCase.clientName ?? '—'}</strong>
                  {client?.phone ? ` (${client.phone})` : ''}
                </td>
                <th>الخصم</th>
                <td>{legalCase.opponent}</td>
              </tr>
              <tr>
                <th>نوع القضية</th>
                <td>{legalCase.caseType}</td>
                <th>درجة التقاضي</th>
                <td>{legalCase.litigationDegree || 'ابتدائي'}</td>
              </tr>
              <tr>
                <th>المحكمة</th>
                <td>{legalCase.court}</td>
                <th>الدائرة</th>
                <td>{legalCase.circuit || 'غير محددة'}</td>
              </tr>
              <tr>
                <th>المحامي المسؤول</th>
                <td>{legalCase.assignedLawyerName}</td>
                <th>تاريخ الفتح</th>
                <td>{formatDateAr(legalCase.openedAt)}</td>
              </tr>
              <tr>
                <th>موعد الجلسة القادمة</th>
                <td>{legalCase.nextHearingDate ? formatDateAr(legalCase.nextHearingDate) : 'غير محدد'}</td>
                <th>تاريخ الحكم / الطعن</th>
                <td>
                  {legalCase.judgmentDate ? `الحكم: ${formatDateAr(legalCase.judgmentDate)}` : 'لم يصدر حكم'}
                  {legalCase.appealDeadline && (
                    <div style={{ marginTop: 2 }}>
                      آخر موعد للطعن: <strong>{formatDateAr(legalCase.appealDeadline)}</strong>
                      {appealInfo ? ` (${appealInfo.label})` : ''}
                    </div>
                  )}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Summary Counts Strip */}
          <div className="print-case-stats">
            <div className="print-case-stat-box">
              <span>الجلسات</span>
              <strong>{hearings.length}</strong>
            </div>
            <div className="print-case-stat-box">
              <span>التحديثات</span>
              <strong>{timeline.length}</strong>
            </div>
            <div className="print-case-stat-box">
              <span>المهام</span>
              <strong>{tasks.length}</strong>
            </div>
            <div className="print-case-stat-box">
              <span>المستندات</span>
              <strong>{documents.length}</strong>
            </div>
          </div>

          {/* Notes */}
          {legalCase.notes && (
            <div className="print-case-section">
              <h4 className="print-case-section-title">ملاحظات وموضوع القضية</h4>
              <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.65 }}>{legalCase.notes}</p>
            </div>
          )}

          {/* Summary Mode Concise Overview */}
          {mode === 'summary' && (
            <>
              <div className="print-case-section">
                <h4 className="print-case-section-title">ملخص آخر المستجدات والموقف الحالي</h4>
                <table className="print-roll-table">
                  <tbody>
                    <tr>
                      <th style={{ width: '28%' }}>آخر / أقرب جلسة</th>
                      <td>
                        {latestOrUpcomingHearing
                          ? `${formatDateTimeAr(latestOrUpcomingHearing.sessionDateTime)} — ${
                              latestOrUpcomingHearing.outcome || latestOrUpcomingHearing.notes || 'جلسة مجدولة'
                            }`
                          : 'لا توجد جلسات مسجلة'}
                      </td>
                    </tr>
                    <tr>
                      <th>آخر تحديث بالسجل</th>
                      <td>
                        {timeline[0]
                          ? `${formatDateTimeAr(timeline[0].eventDate)} — ${timeline[0].title}${
                              timeline[0].description ? `: ${timeline[0].description}` : ''
                            }`
                          : 'لا توجد تحديثات مسجلة'}
                      </td>
                    </tr>
                    <tr>
                      <th>المهام الجارية</th>
                      <td>
                        {openTasks.length === 0
                          ? 'لا توجد مهام مفتوحة حاليًا'
                          : openTasks
                              .slice(0, 4)
                              .map((t) => `${t.title} (${formatDateAr(t.dueDate)})`)
                              .join(' • ')}
                      </td>
                    </tr>
                    <tr>
                      <th>أبرز المستندات</th>
                      <td>
                        {documents.length === 0
                          ? 'لا توجد مستندات مؤرشفة'
                          : documents
                              .slice(0, 5)
                              .map((d) => d.title)
                              .join(' • ')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Full Case Mode Detailed Sections */}
          {mode === 'full' && (
            <>
              {includeHearings && (
                <div className="print-case-section">
                  <h4 className="print-case-section-title">سجل الجلسات ({hearings.length})</h4>
                  {hearings.length === 0 ? (
                    <p className="muted-caption">لا توجد جلسات مسجلة لهذه القضية.</p>
                  ) : (
                    <table className="print-roll-table">
                      <thead>
                        <tr>
                          <th>م</th>
                          <th>التاريخ والوقت</th>
                          <th>المحكمة</th>
                          <th>النتيجة / ما تم بالجلسة</th>
                          <th>الجلسة القادمة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hearings.map((h, i) => (
                          <tr key={h.id}>
                            <td>{i + 1}</td>
                            <td>{formatDateTimeAr(h.sessionDateTime)}</td>
                            <td>{h.court}</td>
                            <td>
                              {h.outcome || 'بانتظار الانعقاد'}
                              {h.notes ? ` — ${h.notes}` : ''}
                            </td>
                            <td>{h.nextSessionDate ? formatDateAr(h.nextSessionDate) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {includeTimeline && (
                <div className="print-case-section">
                  <h4 className="print-case-section-title">السجل الزمني وتطورات القضية ({timeline.length})</h4>
                  {timeline.length === 0 ? (
                    <p className="muted-caption">السجل الزمني فارغ.</p>
                  ) : (
                    <table className="print-roll-table">
                      <thead>
                        <tr>
                          <th>م</th>
                          <th>التاريخ</th>
                          <th>التحديث</th>
                          <th>التفاصيل</th>
                          <th>بواسطة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {timeline.map((item, i) => (
                          <tr key={item.id}>
                            <td>{i + 1}</td>
                            <td>{formatDateTimeAr(item.eventDate)}</td>
                            <td><strong>{item.title}</strong></td>
                            <td>{item.description || '—'}</td>
                            <td>{item.authorName}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {includeTasks && (
                <div className="print-case-section">
                  <h4 className="print-case-section-title">المهام والتكليفات المرتبطة ({tasks.length})</h4>
                  {tasks.length === 0 ? (
                    <p className="muted-caption">لا توجد مهام مسجلة لهذه القضية.</p>
                  ) : (
                    <table className="print-roll-table">
                      <thead>
                        <tr>
                          <th>م</th>
                          <th>المهمة</th>
                          <th>المسؤول</th>
                          <th>الأولوية</th>
                          <th>الحالة</th>
                          <th>الاستحقاق</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tasks.map((t, i) => (
                          <tr key={t.id}>
                            <td>{i + 1}</td>
                            <td><strong>{t.title}</strong></td>
                            <td>{t.assigneeName}</td>
                            <td>{TASK_PRIORITY_LABELS[t.priority]}</td>
                            <td>{TASK_STATUS_LABELS[t.status]}</td>
                            <td>{formatDateAr(t.dueDate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {includeDocuments && (
                <div className="print-case-section">
                  <h4 className="print-case-section-title">
                    المستندات والمجلدات المؤرشفة ({documents.length} مستند • {folders.length} مجلد)
                  </h4>
                  {documents.length === 0 ? (
                    <p className="muted-caption">لا توجد مستندات مؤرشفة لهذه القضية.</p>
                  ) : (
                    <table className="print-roll-table">
                      <thead>
                        <tr>
                          <th>م</th>
                          <th>عنوان المستند</th>
                          <th>الملف والحجم</th>
                          <th>التصنيف</th>
                          <th>الأرشيف</th>
                          <th>تاريخ الإضافة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {documents.map((d, i) => (
                          <tr key={d.id}>
                            <td>{i + 1}</td>
                            <td>
                              <strong>{d.title}</strong>
                              {d.demoSummary ? <div style={{ fontSize: '0.78rem' }}>{d.demoSummary}</div> : null}
                            </td>
                            <td>
                              {d.fileName} ({d.fileType} • {formatFileSize(d.fileSizeBytes)})
                            </td>
                            <td>{d.docCategory}</td>
                            <td>
                              {d.folderCode
                                ? `${d.folderCode}${d.cabinetName ? ` (${d.cabinetName})` : ''}`
                                : 'غير محدد'}
                            </td>
                            <td>{formatDateAr(d.addedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </>
          )}

          <div className="print-roll-footer">
            <span>{branding.officeName}</span>
            <span>المحامي المسؤول: {legalCase.assignedLawyerName}</span>
            <span>تاريخ الطباعة: {formatDateAr(today)}</span>
          </div>
        </div>
      )}
    </Modal>
  );
}
