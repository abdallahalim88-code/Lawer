import { useEffect, useState } from 'react';
import {
  Briefcase,
  Calculator,
  ClipboardList,
  FileBarChart2,
  FileSignature,
  FolderArchive,
  Lock,
  QrCode,
  Search,
  Table2,
  Unlock,
  Users,
  XCircle
} from 'lucide-react';
import type { DashboardSummary, OfficeBranding } from '@shared/types';
import { api } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { MobileQrModal } from '../components/MobileQrModal';
import { OfficeLogo } from '../components/OfficeLogo';

function formatLiveDateParts(now: Date): { numericDate: string; arabicDate: string; timeText: string } {
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  const numericDate = `${day}/${month}/${year}`;

  const arabicDate = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(now);

  const rawHours = now.getHours();
  const period = rawHours >= 12 ? 'م' : 'ص';
  const hour12 = String(rawHours % 12 === 0 ? 12 : rawHours % 12).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const timeText = `${hour12}:${minutes}:${seconds} ${period}`;

  return { numericDate, arabicDate, timeText };
}

export function DashboardPage({
  branding,
  onNavigate
}: {
  branding: OfficeBranding;
  onNavigate: (path: string) => void;
}) {
  const { can } = useCurrentUser();
  const canSearch = can('canSearch');
  const canPrint = can('canPrint');
  const [now, setNow] = useState<Date>(() => new Date());
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [locked, setLocked] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getDashboard()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {
        // Keep home screen launcher usable even if summary fetch fails
      });
    return () => {
      active = false;
    };
  }, []);

  const { numericDate, arabicDate, timeText } = formatLiveDateParts(now);

  if (locked) {
    return (
      <section className="home-switchboard home-lock-screen" aria-label="وضع قفل الشاشة">
        <OfficeLogo logoDataUrl={branding.logoDataUrl} officeName={branding.officeName} size={104} />
        <div className="switchboard-title-banner" style={{ maxWidth: 680 }}>
          {branding.officeName}
        </div>
        <div className="switchboard-clock-bar" style={{ marginTop: 8 }}>
          <div className="switchboard-date-num" dir="ltr">{numericDate}</div>
          <div className="switchboard-time-live" dir="ltr">{timeText}</div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          style={{ padding: '12px 28px', fontSize: '1rem', marginTop: 10 }}
          onClick={() => setLocked(false)}
        >
          <Unlock size={18} /> فتح الواجهة الرئيسية
        </button>
      </section>
    );
  }

  return (
    <section className="home-switchboard" aria-label={`الواجهة الرئيسية — ${branding.officeName}`}>
      {/* Top Center Live Date & Time */}
      <div className="switchboard-clock-bar" aria-live="off">
        <div className="switchboard-date-num" dir="ltr" data-testid="live-date">
          {numericDate}
        </div>
        <div className="switchboard-time-live" data-testid="live-time">
          <span dir="ltr">{timeText.slice(0, 8)}</span>{' '}
          <span>{timeText.slice(9)}</span>
        </div>
        <div className="switchboard-date-ar">{arabicDate}</div>
      </div>

      {/* Top Header: Office Title Banner + Office Emblem */}
      <div className="switchboard-brand-row">
        <div className="switchboard-title-spacer" aria-hidden="true" />
        <h2 className="switchboard-title-banner">
          {branding.officeName}
        </h2>
        <div className="switchboard-emblem-box">
          <OfficeLogo logoDataUrl={branding.logoDataUrl} officeName={branding.officeName} size={92} />
        </div>
      </div>

      {/* Row 1: Main Sections (5 Large Organized Buttons) */}
      <div className="switchboard-row-1" role="navigation" aria-label="الأقسام الرئيسية">
        <button
          type="button"
          className="switchboard-btn switchboard-btn-primary"
          onClick={() => onNavigate('/cases')}
        >
          <Briefcase size={22} className="switchboard-btn-icon" />
          <span className="switchboard-btn-label">بيان القضايا</span>
        </button>

        <button
          type="button"
          className="switchboard-btn switchboard-btn-primary"
          onClick={() => onNavigate('/admin-works')}
        >
          <ClipboardList size={22} className="switchboard-btn-icon" />
          <span className="switchboard-btn-label">أعمال إدارية</span>
        </button>

        <button
          type="button"
          className="switchboard-btn switchboard-btn-primary"
          onClick={() => onNavigate('/poa')}
        >
          <FileSignature size={22} className="switchboard-btn-icon" />
          <span className="switchboard-btn-label">بيانات التوكيلات</span>
        </button>

        <button
          type="button"
          className="switchboard-btn switchboard-btn-primary"
          onClick={() => onNavigate('/clients')}
        >
          <Users size={22} className="switchboard-btn-icon" />
          <span className="switchboard-btn-label">بيانات العملاء</span>
        </button>

        <button
          type="button"
          className="switchboard-btn switchboard-btn-primary"
          onClick={() => onNavigate('/accounts')}
        >
          <Calculator size={22} className="switchboard-btn-icon" />
          <span className="switchboard-btn-label">الحسابات</span>
        </button>
      </div>

      {/* Row 2: Quick Search (3 Centered Blue Action Buttons) */}
      {canSearch && (
        <div className="switchboard-row-2" role="navigation" aria-label="بحث سريع">
          <button
            type="button"
            className="switchboard-btn switchboard-btn-search"
            onClick={() => onNavigate('/search?tab=cases')}
          >
            <span className="switchboard-search-head">
              <Search size={18} />
              <span>بحث قضايا</span>
            </span>
            <span className="switchboard-search-sub">
              بالرقم والمحكمة والدائرة ومكان الحفظ/الأرشيف
            </span>
          </button>

          <button
            type="button"
            className="switchboard-btn switchboard-btn-search"
            onClick={() => onNavigate('/search?tab=poa')}
          >
            <span className="switchboard-search-head">
              <Search size={18} />
              <span>بحث توكيلات</span>
            </span>
            <span className="switchboard-search-sub">
              برقم التوكيل والموكل وجهة التوثيق والأرشيف
            </span>
          </button>

          <button
            type="button"
            className="switchboard-btn switchboard-btn-search"
            onClick={() => onNavigate('/search?tab=admin-works')}
          >
            <span className="switchboard-search-head">
              <Search size={18} />
              <span>بحث أعمال إدارية</span>
            </span>
            <span className="switchboard-search-sub">
              بالموضوع والجهة والمكلف ومكان الحفظ
            </span>
          </button>
        </div>
      )}

      {/* Row 3: Compact Utility Buttons */}
      <div className="switchboard-row-3" role="navigation" aria-label="أدوات سريعة">
        <button
          type="button"
          className="switchboard-btn switchboard-btn-utility"
          title="لوحة المتابعة والإحصائيات"
          aria-label="لوحة المتابعة والإحصائيات"
          onClick={() => onNavigate('/dashboard')}
        >
          <Table2 size={22} color="var(--color-navy-700)" />
          <span className="switchboard-utility-label">لوحة المتابعة</span>
        </button>

        <button
          type="button"
          className="switchboard-btn switchboard-btn-utility"
          title="الأرشيف الإلكتروني والخزائن"
          aria-label="الأرشيف الإلكتروني والخزائن"
          onClick={() => onNavigate('/cabinets')}
        >
          <FolderArchive size={22} color="var(--color-gold-600)" />
          <span className="switchboard-utility-label">الخزائن والأرشيف</span>
        </button>

        {canPrint && (
          <button
            type="button"
            className="switchboard-btn switchboard-btn-utility"
            title="التقارير والطباعة الشاملة"
            aria-label="التقارير والطباعة"
            onClick={() => onNavigate('/reports')}
          >
            <FileBarChart2 size={22} color="var(--color-success-fg)" />
            <span className="switchboard-utility-label">التقارير والطباعة</span>
          </button>
        )}

        <button
          type="button"
          className="switchboard-btn switchboard-btn-utility"
          title="متابعة القضايا من الموبايل عبر كود QR"
          aria-label="متابعة من الموبايل (QR)"
          onClick={() => setQrOpen(true)}
        >
          <QrCode size={22} color="var(--color-navy-700)" />
          <span className="switchboard-utility-label">متابعة من الموبايل</span>
        </button>

        <button
          type="button"
          className="switchboard-btn switchboard-btn-utility"
          title="قفل الشاشة الرئيسية"
          aria-label="قفل الشاشة الرئيسية"
          onClick={() => setLocked(true)}
        >
          <XCircle size={22} color="var(--color-danger-fg)" />
          <span className="switchboard-utility-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Lock size={12} /> إغلاق / قفل
          </span>
        </button>
      </div>

      {/* Subtle Live Summary Strip */}
      {summary && (
        <div className="switchboard-status-strip">
          <button type="button" className="switchboard-stat-pill" onClick={() => onNavigate('/cases')}>
            القضايا المفتوحة: <strong>{summary.stats.openCases}</strong>
          </button>
          <button type="button" className="switchboard-stat-pill" onClick={() => onNavigate('/hearings')}>
            الجلسات القادمة: <strong>{summary.stats.upcomingHearingsCount}</strong>
          </button>
          <button type="button" className="switchboard-stat-pill" onClick={() => onNavigate('/poa')}>
            التوكيلات السارية: <strong>{summary.stats.activePoasCount ?? 0}</strong>
          </button>
          <button type="button" className="switchboard-stat-pill" onClick={() => onNavigate('/admin-works')}>
            أعمال إدارية قيد المتابعة: <strong>{summary.stats.pendingAdminWorksCount ?? 0}</strong>
          </button>
          <button type="button" className="switchboard-stat-pill" onClick={() => onNavigate('/archive')}>
            المستندات المؤرشفة: <strong>{summary.stats.totalDocuments}</strong>
          </button>
        </div>
      )}
      <MobileQrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </section>
  );
}
