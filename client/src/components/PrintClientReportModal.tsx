import { useState } from 'react';
import { Printer } from 'lucide-react';
import {
  ACCOUNT_ENTRY_TYPE_LABELS,
  ADMIN_WORK_STATUS_LABELS,
  CASE_STATUS_LABELS,
  POA_STATUS_LABELS,
  type ClientFullReportData,
  type OfficeBranding
} from '@shared/types';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { Modal } from './Modal';
import { OfficeLogo } from './OfficeLogo';
import { formatDateAr, formatDateTimeAr, formatFileSize, todayInputDate } from '../utils/format';

interface PrintClientReportModalProps {
  open: boolean;
  onClose: () => void;
  branding: OfficeBranding;
  report: ClientFullReportData | null;
  loading?: boolean;
}

function formatMoney(value: number): string {
  return `${new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(value)} ج.م`;
}

export function PrintClientReportModal({
  open,
  onClose,
  branding,
  report,
  loading = false
}: PrintClientReportModalProps) {
  const { can } = useCurrentUser();
  const canPrint = can('canPrint');

  const [showCases, setShowCases] = useState(true);
  const [showHearings, setShowHearings] = useState(true);
  const [showPoas, setShowPoas] = useState(true);
  const [showAdminWorks, setShowAdminWorks] = useState(true);
  const [showAccounts, setShowAccounts] = useState(true);
  const [showDocs, setShowDocs] = useState(true);

  const today = todayInputDate();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={report ? `تقرير شامل للعميل: ${report.client.name}` : 'تقرير العميل الشامل'}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            إغلاق
          </button>
          {canPrint && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.print()}
              disabled={loading || !report}
            >
              <Printer size={16} /> طباعة التقرير الآن
            </button>
          )}
        </>
      }
    >
      <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 14, fontSize: '0.85rem' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={showCases} onChange={(e) => setShowCases(e.target.checked)} />
          القضايا
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={showHearings} onChange={(e) => setShowHearings(e.target.checked)} />
          الجلسات
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={showPoas} onChange={(e) => setShowPoas(e.target.checked)} />
          التوكيلات
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={showAdminWorks} onChange={(e) => setShowAdminWorks(e.target.checked)} />
          الأعمال الإدارية
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={showAccounts} onChange={(e) => setShowAccounts(e.target.checked)} />
          الحسابات والأتعاب
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={showDocs} onChange={(e) => setShowDocs(e.target.checked)} />
          المستندات المؤرشفة
        </label>
      </div>

      {loading ? (
        <div style={{ padding: 24, textAlign: 'center' }}>جارٍ تجميع تقرير العميل الكامل...</div>
      ) : !report ? (
        <div style={{ padding: 24, textAlign: 'center' }}>لم يتم العثور على بيانات التقرير.</div>
      ) : (
        <div id="printable-client-report" className="report-sheet-paper">
          <div className="print-roll-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0f2942', paddingBottom: 12, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <OfficeLogo logoDataUrl={branding.logoDataUrl} officeName={branding.officeName} size={52} />
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f2942' }}>{branding.officeName}</h2>
                <div style={{ fontSize: '0.82rem', color: '#475569' }}>{branding.counselorName}</div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  {[branding.address, branding.phone].filter(Boolean).join(' • ')}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'end' }}>
              <div style={{ fontWeight: 800, color: '#0f2942', fontSize: '1rem' }}>تقرير ملف عميل شامل</div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>تاريخ الإصدار: {formatDateAr(today)}</div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>رقم ملف العميل: {report.client.fileNumber}</div>
            </div>
          </div>

          <div className="report-info-grid">
            <div><strong>اسم العميل:</strong> {report.client.name}</div>
            <div><strong>رقم الملف:</strong> {report.client.fileNumber}</div>
            <div><strong>الهاتف:</strong> <span dir="ltr">{report.client.phone}</span></div>
            <div><strong>البريد الإلكتروني:</strong> {report.client.email || '—'}</div>
            <div><strong>العنوان:</strong> {report.client.address || '—'}</div>
            <div><strong>تاريخ التسجيل:</strong> {formatDateAr(report.client.createdAt)}</div>
            {report.client.notes && (
              <div style={{ gridColumn: '1 / -1' }}><strong>ملاحظات:</strong> {report.client.notes}</div>
            )}
          </div>

          <div className="report-kpi-grid">
            <div className="report-kpi-card">
              <span>عدد القضايا</span>
              <strong>{report.cases.length}</strong>
            </div>
            <div className="report-kpi-card">
              <span>التوكيلات</span>
              <strong>{report.poas.length}</strong>
            </div>
            <div className="report-kpi-card">
              <span>الأتعاب المتفق عليها</span>
              <strong>{formatMoney(report.accountsSummary.totalFeesAgreed)}</strong>
            </div>
            <div className="report-kpi-card">
              <span>المحصّل</span>
              <strong>{formatMoney(report.accountsSummary.totalCollected)}</strong>
            </div>
            <div className="report-kpi-card">
              <span>المتبقي</span>
              <strong>{formatMoney(report.accountsSummary.remainingFees)}</strong>
            </div>
            <div className="report-kpi-card">
              <span>مصروفات القضايا</span>
              <strong>{formatMoney(report.accountsSummary.totalCaseExpenses)}</strong>
            </div>
          </div>

          {showCases && (
            <div className="report-section-block">
              <h4 className="report-section-heading">القضايا المرتبطة ({report.cases.length})</h4>
              {report.cases.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد قضايا مسجلة لهذا العميل.</p>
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
                    {report.cases.map((cs) => (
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
          )}

          {showHearings && (
            <div className="report-section-block">
              <h4 className="report-section-heading">الجلسات ({report.hearings.length})</h4>
              {report.hearings.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد جلسات مسجلة.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>القضية</th>
                      <th>المحكمة</th>
                      <th>موعد الجلسة</th>
                      <th>القرار / النتيجة</th>
                      <th>الجلسة القادمة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.hearings.map((h) => (
                      <tr key={h.id}>
                        <td>{h.caseNumber || h.caseId}</td>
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
          )}

          {showPoas && (
            <div className="report-section-block">
              <h4 className="report-section-heading">التوكيلات ({report.poas.length})</h4>
              {report.poas.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد توكيلات مرتبطة بهذا العميل.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>رقم التوكيل</th>
                      <th>النوع</th>
                      <th>مكتب التوثيق</th>
                      <th>الوكيل</th>
                      <th>تاريخ التحرير</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.poas.map((p) => (
                      <tr key={p.id}>
                        <td>{p.poaNumber}</td>
                        <td>{p.poaType}</td>
                        <td>{p.notaryOffice}</td>
                        <td>{p.attorneyName}</td>
                        <td>{formatDateAr(p.issueDate)}</td>
                        <td>{POA_STATUS_LABELS[p.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {showAdminWorks && (
            <div className="report-section-block">
              <h4 className="report-section-heading">الأعمال الإدارية ({report.adminWorks.length})</h4>
              {report.adminWorks.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد أعمال إدارية مرتبطة بهذا العميل.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>رقم العمل</th>
                      <th>الموضوع</th>
                      <th>الجهة المختصة</th>
                      <th>المكلف</th>
                      <th>التاريخ</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.adminWorks.map((w) => (
                      <tr key={w.id}>
                        <td>{w.workNumber}</td>
                        <td>{w.title}</td>
                        <td>{w.authority}</td>
                        <td>{w.assignedTo}</td>
                        <td>{formatDateAr(w.workDate)}</td>
                        <td>{ADMIN_WORK_STATUS_LABELS[w.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {showAccounts && (
            <div className="report-section-block">
              <h4 className="report-section-heading">الحسابات والأتعاب والمصروفات ({report.accountEntries.length})</h4>
              {report.accountEntries.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد قيود مالية مسجلة لهذا العميل.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>رقم السند</th>
                      <th>النوع</th>
                      <th>البيان</th>
                      <th>المبلغ</th>
                      <th>طريقة الدفع</th>
                      <th>التاريخ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.accountEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.entryNumber}</td>
                        <td>{ACCOUNT_ENTRY_TYPE_LABELS[entry.entryType]}</td>
                        <td>{entry.title}</td>
                        <td>{formatMoney(entry.amount)}</td>
                        <td>{entry.paymentMethod}</td>
                        <td>{formatDateAr(entry.entryDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {showDocs && (
            <div className="report-section-block">
              <h4 className="report-section-heading">المستندات المؤرشفة ({report.documents.length})</h4>
              {report.documents.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: '#64748b' }}>لا توجد مستندات مؤرشفة لهذا العميل.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>العنوان</th>
                      <th>اسم الملف</th>
                      <th>التصنيف</th>
                      <th>الحجم</th>
                      <th>الموقع بالأرشيف</th>
                      <th>تاريخ الإضافة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.documents.map((doc) => (
                      <tr key={doc.id}>
                        <td>{doc.title}</td>
                        <td>{doc.fileName}</td>
                        <td>{doc.docCategory}</td>
                        <td>{formatFileSize(doc.fileSizeBytes)}</td>
                        <td>{doc.cabinetName ? `${doc.cabinetName} / ${doc.drawerName ?? ''}` : '—'}</td>
                        <td>{formatDateAr(doc.addedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          <div className="report-signature-row">
            <div>إدارة المكتب: {branding.counselorName}</div>
            <div>التوقيع / الختم: _____________________</div>
          </div>
        </div>
      )}
    </Modal>
  );
}
