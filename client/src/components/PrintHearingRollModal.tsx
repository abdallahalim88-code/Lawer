import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import type {
  Hearing,
  LegalCase,
  OfficeBranding
} from '@shared/types';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { Modal } from './Modal';
import { OfficeLogo } from './OfficeLogo';
import { formatDateAr, todayInputDate } from '../utils/format';

interface PrintHearingRollModalProps {
  open: boolean;
  onClose: () => void;
  branding: OfficeBranding;
  cases: LegalCase[];
  hearings: Hearing[];
  loading: boolean;
}

interface RollEntry {
  key: string;
  datePart: string;
  timePart: string;
  paperFileNumber: string;
  caseNumber: string;
  title: string;
  clientName: string;
  opponent: string;
  litigationDegree: string;
  court: string;
  circuit: string;
  decisionOrNotes: string;
}

type RollScope = 'upcoming' | 'today' | 'all' | 'date';

export function PrintHearingRollModal({
  open,
  onClose,
  branding,
  cases,
  hearings,
  loading
}: PrintHearingRollModalProps) {
  const { terms } = useLookupTerms();
  const { can } = useCurrentUser();
  const canPrint = can('canPrint');
  const [scope, setScope] = useState<RollScope>('upcoming');
  const [specificDate, setSpecificDate] = useState(todayInputDate());
  const [degreeFilter, setDegreeFilter] = useState<string>('all');
  const [courtQuery, setCourtQuery] = useState('');

  const today = todayInputDate();

  const entries = useMemo<RollEntry[]>(() => {
    const caseMap = new Map<string, LegalCase>();
    for (const c of cases) {
      caseMap.set(c.id, c);
    }

    const seenCaseDateKeys = new Set<string>();
    const list: RollEntry[] = [];

    for (const h of hearings) {
      const c = caseMap.get(h.caseId);
      const datePart = h.sessionDateTime.slice(0, 10);
      const timePart = h.sessionDateTime.length > 10 ? h.sessionDateTime.slice(11, 16) : '';
      seenCaseDateKeys.add(`${h.caseId}::${datePart}`);

      list.push({
        key: h.id,
        datePart,
        timePart: timePart || '—',
        paperFileNumber: c?.paperFileNumber || '—',
        caseNumber: c?.caseNumber || h.caseNumber || '—',
        title: c?.title || h.caseTitle || '—',
        clientName: c?.clientName || '—',
        opponent: c?.opponent || '—',
        litigationDegree: c?.litigationDegree || 'ابتدائي',
        court: h.court || c?.court || '—',
        circuit: c?.circuit || '—',
        decisionOrNotes: h.outcome || h.notes || 'جلسة مجدولة'
      });
    }

    for (const c of cases) {
      if (c.status === 'closed' || !c.nextHearingDate) continue;
      const key = `${c.id}::${c.nextHearingDate}`;
      if (seenCaseDateKeys.has(key)) continue;

      list.push({
        key: `case-next-${c.id}`,
        datePart: c.nextHearingDate,
        timePart: '—',
        paperFileNumber: c.paperFileNumber || '—',
        caseNumber: c.caseNumber,
        title: c.title,
        clientName: c.clientName || '—',
        opponent: c.opponent || '—',
        litigationDegree: c.litigationDegree || 'ابتدائي',
        court: c.court,
        circuit: c.circuit || '—',
        decisionOrNotes: c.notes || 'موعد جلسة قادم'
      });
    }

    return list.sort((a, b) => {
      const cmp = a.datePart.localeCompare(b.datePart);
      if (cmp !== 0) return cmp;
      return a.timePart.localeCompare(b.timePart);
    });
  }, [cases, hearings]);

  const filteredEntries = useMemo(() => {
    return entries.filter((item) => {
      if (scope === 'upcoming' && item.datePart < today) return false;
      if (scope === 'today' && item.datePart !== today) return false;
      if (scope === 'date' && specificDate && item.datePart !== specificDate) return false;
      if (degreeFilter !== 'all' && item.litigationDegree !== degreeFilter) return false;
      if (courtQuery.trim()) {
        const q = courtQuery.trim();
        if (!item.court.includes(q) && !item.circuit.includes(q)) return false;
      }
      return true;
    });
  }, [entries, scope, specificDate, degreeFilter, courtQuery, today]);

  const scopeLabel =
    scope === 'today'
      ? `جلسات اليوم (${formatDateAr(today)})`
      : scope === 'date'
        ? `جلسات يوم (${formatDateAr(specificDate)})`
        : scope === 'all'
          ? 'كشف جميع الجلسات المسجلة'
          : 'كشف الجلسات القادمة والمجدولة';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="معاينة وطباعة رول الجلسات"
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
              disabled={filteredEntries.length === 0}
            >
              <Printer size={16} /> طباعة الرول الآن
            </button>
          )}
        </div>
      }
    >
      <div className="no-print filters-bar" style={{ marginBottom: 16 }}>
        <div className="filter-control">
          <label htmlFor="roll-scope">نطاق الجلسات</label>
          <select
            id="roll-scope"
            className="select"
            value={scope}
            onChange={(e) => setScope(e.target.value as RollScope)}
          >
            <option value="upcoming">الجلسات القادمة</option>
            <option value="today">جلسات اليوم فقط</option>
            <option value="date">تاريخ محدد</option>
            <option value="all">جميع الجلسات</option>
          </select>
        </div>

        {scope === 'date' && (
          <div className="filter-control">
            <label htmlFor="roll-date">تاريخ الجلسة</label>
            <input
              id="roll-date"
              type="date"
              className="input"
              value={specificDate}
              onChange={(e) => setSpecificDate(e.target.value)}
            />
          </div>
        )}

        <div className="filter-control">
          <label htmlFor="roll-degree">درجة التقاضي</label>
          <select
            id="roll-degree"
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
          <label htmlFor="roll-court">تصفية المحكمة / الدائرة</label>
          <input
            id="roll-court"
            type="search"
            className="input"
            value={courtQuery}
            onChange={(e) => setCourtQuery(e.target.value)}
            placeholder="ابحث بالمحكمة أو الدائرة..."
          />
        </div>
      </div>

      <div id="printable-hearing-roll" className="print-roll-sheet" dir="rtl">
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
            <strong>رول الجلسات الرسمي</strong>
            <span>{scopeLabel}</span>
            <span>تاريخ الإصدار: {formatDateAr(today)}</span>
          </div>
        </div>

        {loading ? (
          <div className="card-body">جارٍ تجهيز بيانات رول الجلسات...</div>
        ) : filteredEntries.length === 0 ? (
          <div className="empty-state" style={{ padding: '28px 12px' }}>
            <p>لا توجد جلسات مطابقة للنطاق المحدد. يمكنك اختيار "جميع الجلسات" لعرض السجل الكامل.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="print-roll-table">
              <thead>
                <tr>
                  <th>م</th>
                  <th>رقم الفايل</th>
                  <th>رقم القضية</th>
                  <th>درجة التقاضي</th>
                  <th>الموكل والخصم</th>
                  <th>المحكمة والدائرة</th>
                  <th>موعد الجلسة</th>
                  <th>القرار / المطلوب بالجلسة</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((row, idx) => (
                  <tr key={row.key}>
                    <td>{idx + 1}</td>
                    <td><strong>{row.paperFileNumber}</strong></td>
                    <td>{row.caseNumber}</td>
                    <td>{row.litigationDegree}</td>
                    <td>
                      <div><strong>الموكل:</strong> {row.clientName}</div>
                      <div style={{ fontSize: '0.8rem' }}><strong>الخصم:</strong> {row.opponent}</div>
                    </td>
                    <td>
                      <div>{row.court}</div>
                      <div style={{ fontSize: '0.8rem' }}>{row.circuit}</div>
                    </td>
                    <td>
                      <div>{formatDateAr(row.datePart)}</div>
                      {row.timePart !== '—' && (
                        <div dir="ltr" style={{ fontSize: '0.8rem' }}>{row.timePart}</div>
                      )}
                    </td>
                    <td>{row.decisionOrNotes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="print-roll-footer">
          <span>إجمالي القضايا بالرول: {filteredEntries.length}</span>
          <span>توقيع المحامي المسؤول: ______________________</span>
        </div>
      </div>
    </Modal>
  );
}

