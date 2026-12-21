import React, { useState } from 'react';
import {
  Archive,
  Briefcase,
  Calculator,
  CalendarClock,
  Check,
  CheckSquare,
  ClipboardList,
  FileBarChart2,
  FileSignature,
  FolderArchive,
  Home,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  QrCode,
  Search,
  Settings,
  ShieldAlert,
  Smartphone,
  Users,
  X
} from 'lucide-react';
import {
  APP_THEMES,
  DEVELOPER_CREDIT,
  hasUserPermission,
  isTrialPlan,
  TRIAL_PLAN_LIMITS,
  UPGRADE_CONTACT,
  USER_ROLE_LABELS,
  type AppThemeId,
  type DemoUser,
  type LicenseStatus,
  type OfficeBranding
} from '@shared/types';
import { AboutModal } from './AboutModal';
import { GlobalSearchBar } from './GlobalSearchBar';
import { MobileQrModal } from './MobileQrModal';
import { Modal } from './Modal';
import { OfficeLogo } from './OfficeLogo';
import { SanadLogo } from './SanadLogo';
import { useToast } from './ToastProvider';
import { usePwaInstall } from '../hooks/usePwaInstall';

interface AppShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  currentUser: DemoUser;
  branding: OfficeBranding;
  activeThemeId: AppThemeId;
  onSelectTheme: (themeId: AppThemeId) => void;
  licenseStatus: LicenseStatus | null;
  onLogout: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { path: '/', label: 'الشاشة الرئيسية', icon: Home, section: 'المكتب' },
  { path: '/cases', label: 'بيان القضايا', icon: Briefcase, section: 'المكتب' },
  { path: '/admin-works', label: 'أعمال إدارية', icon: ClipboardList, section: 'المكتب' },
  { path: '/poa', label: 'بيانات التوكيلات', icon: FileSignature, section: 'المكتب' },
  { path: '/clients', label: 'بيانات العملاء', icon: Users, section: 'المكتب' },
  { path: '/accounts', label: 'الحسابات', icon: Calculator, section: 'المكتب' },
  { path: '/reports', label: 'التقارير والطباعة', icon: FileBarChart2, section: 'المكتب' },
  { path: '/search', label: 'البحث السريع', icon: Search, section: 'المكتب' },
  { path: '/dashboard', label: 'لوحة المتابعة العامة', icon: LayoutDashboard, section: 'الأرشفة والمتابعة' },
  { path: '/hearings', label: 'سجل الجلسات', icon: CalendarClock, section: 'الأرشفة والمتابعة' },
  { path: '/tasks', label: 'المهام والتذكيرات', icon: CheckSquare, section: 'الأرشفة والمتابعة' },
  { path: '/archive', label: 'أرشيف المستندات', icon: FolderArchive, section: 'الأرشفة والمتابعة' },
  { path: '/cabinets', label: 'الخزائن والأدراج', icon: Archive, section: 'الأرشفة والمتابعة' },
  { path: '/settings', label: 'الإعدادات والمستخدمون', icon: Settings, section: 'الإدارة' }
];

const MAINTENANCE_NAV_ITEM = {
  path: '/maintenance',
  label: 'لوحة الصيانة والترخيص',
  icon: ShieldAlert,
  section: 'الصيانة'
};

export function AppShell({
  currentPath,
  onNavigate,
  currentUser,
  branding,
  activeThemeId,
  onSelectTheme,
  licenseStatus,
  onLogout,
  children
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themePickerRef = React.useRef<HTMLDivElement | null>(null);
  const { showToast } = useToast();
  const { isInstalled, canNativePrompt, isIos, promptInstall } = usePwaInstall();

  const handleInstallAppClick = async () => {
    if (canNativePrompt) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        showToast('تم تثبيت تطبيق سند سيستم على جهازك بنجاح');
      }
      return;
    }
    setInstallHelpOpen(true);
  };

  React.useEffect(() => {
    if (!themeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (themePickerRef.current && !themePickerRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [themeMenuOpen]);

  const canSearch = hasUserPermission(currentUser, 'canSearch');
  const canPrint = hasUserPermission(currentUser, 'canPrint');
  const baseNavItems = NAV_ITEMS.filter((i) => {
    if (i.path === '/search' && !canSearch) return false;
    if (i.path === '/reports' && !canPrint) return false;
    return true;
  });
  const navItems =
    currentUser.role === 'maintenance' ? [...baseNavItems, MAINTENANCE_NAV_ITEM] : baseNavItems;
  const sections =
    currentUser.role === 'maintenance'
      ? (['الصيانة', 'المكتب', 'الأرشفة والمتابعة', 'الإدارة'] as const)
      : (['المكتب', 'الأرشفة والمتابعة', 'الإدارة'] as const);

  const handleNav = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  const isActive = (itemPath: string) => {
    if (itemPath === '/') return currentPath === '/';
    return currentPath === itemPath || currentPath.startsWith(`${itemPath}/`);
  };

  return (
    <div className="app-layout">
      <div
        className={`sidebar-backdrop ${mobileMenuOpen ? 'open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
      />

      <aside className={`sidebar ${mobileMenuOpen ? 'open' : ''}`} aria-label="القائمة الجانبية">
        <div className="sidebar-brand">
          <div className="brand-emblem">
            <OfficeLogo logoDataUrl={branding.logoDataUrl} officeName={branding.officeName} size={28} />
          </div>
          <div className="brand-text" style={{ flex: 1 }}>
            <h1>{branding.officeName}</h1>
            <span>{branding.subtitle || 'للمحاماة والتحكيم'}</span>
          </div>
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="إغلاق القائمة"
            style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff' }}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {sections.map((section) => (
            <React.Fragment key={section}>
              <div className="nav-section-label">{section}</div>
              {navItems.filter((i) => i.section === section).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`nav-item ${isActive(item.path) ? 'active' : ''}`}
                    onClick={() => handleNav(item.path)}
                  >
                    <Icon size={18} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontWeight: 700, color: '#e8d8ba', marginBottom: 4 }}>
            {currentUser.fullName}
          </div>
          <div>
            الصلاحية: {USER_ROLE_LABELS[currentUser.role]} ({currentUser.username})
          </div>
        </div>
      </aside>

      <div className="main-wrapper">
        <header className="topbar">
          <div className="topbar-start">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة الجانبية"
            >
              <Menu size={20} />
            </button>
            {canSearch && <GlobalSearchBar onNavigate={handleNav} />}
          </div>

          <div className="topbar-end">
            {licenseStatus && (
              <div
                className={`license-topbar-pill ${isTrialPlan(licenseStatus.plan) ? 'plan-trial' : 'plan-pro'}`}
                data-testid="license-plan-badge"
                title={
                  isTrialPlan(licenseStatus.plan)
                    ? `النسخة التجريبية TRIAL — للترقية إلى PRO تواصل مع ${UPGRADE_CONTACT.name} (${UPGRADE_CONTACT.phone})`
                    : `باقة ${licenseStatus.plan || 'PRO'} الكاملة`
                }
              >
                <span className="license-plan-tag">
                  {(licenseStatus.plan || 'PRO').toUpperCase()}
                </span>
                <span className="license-expiry-text">
                  {licenseStatus.expiresAt === '9999-12-31'
                    ? 'مدى الحياة'
                    : licenseStatus.expiresAt
                      ? `ينتهي: ${licenseStatus.expiresAt}`
                      : licenseStatus.valid
                        ? 'مفعل'
                        : 'غير مفعل'}
                </span>
              </div>
            )}
            {!isInstalled && (
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={handleInstallAppClick}
                title="تثبيت برنامج سند سيستم كتطبيق على الموبايل أو الكمبيوتر"
                aria-label="تثبيت التطبيق"
              >
                <Smartphone size={15} />
                <span className="role-pill-text">تثبيت التطبيق</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setQrOpen(true)}
              title="فتح كود QR لمتابعة القضايا من الموبايل"
              aria-label="الموبايل QR"
            >
              <QrCode size={15} />
              <span className="role-pill-text">الموبايل QR</span>
            </button>
            <div className="theme-picker-wrap" ref={themePickerRef}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setThemeMenuOpen((prev) => !prev)}
                title="تغيير ألوان وثيم التطبيق"
                aria-label="تغيير ألوان التطبيق"
                aria-expanded={themeMenuOpen}
              >
                <Palette size={15} />
                <span className="role-pill-text">الألوان</span>
              </button>
              {themeMenuOpen && (
                <div className="theme-popover" role="menu" aria-label="اختر ثيم الألوان">
                  <p className="theme-popover-title">اختر ثيم ألوان التطبيق</p>
                  <div className="theme-popover-list">
                    {APP_THEMES.map((theme) => {
                      const isSelected = activeThemeId === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          className={`theme-swatch-card ${isSelected ? 'active' : ''}`}
                          onClick={() => {
                            onSelectTheme(theme.id);
                            setThemeMenuOpen(false);
                            showToast(`تم تطبيق ثيم: ${theme.name}`);
                          }}
                        >
                          <span className="theme-swatch-dots" aria-hidden="true">
                            <span className="theme-swatch-dot" style={{ background: theme.previewPrimary }} />
                            <span className="theme-swatch-dot" style={{ background: theme.previewAccent }} />
                            <span className="theme-swatch-dot" style={{ background: theme.previewBg }} />
                          </span>
                          <span className="theme-swatch-meta">
                            <span className="theme-swatch-name">{theme.name}</span>
                            <span className="theme-swatch-desc">{theme.description}</span>
                          </span>
                          {isSelected && <Check size={15} color="var(--color-gold-600)" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setAboutOpen(true)}
              title="حول برنامج سند سيستم"
              aria-label="حول البرنامج"
            >
              <Info size={15} />
              <span className="role-pill-text">حول البرنامج</span>
            </button>
            <button
              type="button"
              className="role-pill"
              onClick={() => handleNav('/settings')}
              title="حسابي وإعدادات المستخدمين"
            >
              <span className="badge badge-gold" style={{ padding: '1px 7px' }}>
                {USER_ROLE_LABELS[currentUser.role]}
              </span>
              <span className="role-pill-text">{currentUser.fullName}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onLogout}
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
            >
              <LogOut size={15} />
              <span className="role-pill-text">خروج</span>
            </button>
          </div>
        </header>

        <main className="page-content">
          {licenseStatus?.valid && isTrialPlan(licenseStatus.plan) && (
            <div
              className="alert alert-warning"
              style={{
                marginBottom: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8
              }}
            >
              <span>
                النسخة التجريبية (<strong>TRIAL</strong>): بحد أقصى {TRIAL_PLAN_LIMITS.cases} قضايا،{' '}
                {TRIAL_PLAN_LIMITS.clients} عملاء، {TRIAL_PLAN_LIMITS.poas} توكيلات،{' '}
                {TRIAL_PLAN_LIMITS.adminWorks} أعمال إدارية، ومستخدم واحد.
              </span>
              <span>
                للترقية إلى باقة <strong>PRO</strong>: <strong>{UPGRADE_CONTACT.name}</strong> —{' '}
                <strong dir="ltr">{UPGRADE_CONTACT.phone}</strong>
              </span>
            </div>
          )}
          {licenseStatus?.valid &&
            licenseStatus.daysRemaining !== null &&
            licenseStatus.daysRemaining <= 15 && (
              <div className="alert alert-warning" style={{ marginBottom: 14 }}>
                <span>
                  تنبيه الترخيص: يتبقى <strong>{licenseStatus.daysRemaining}</strong> يوم على انتهاء صلاحية ترخيص النظام ({licenseStatus.expiresAt === '9999-12-31' ? 'مدى الحياة' : licenseStatus.expiresAt}).
                </span>
              </div>
            )}
          {children}
        </main>

        <footer className="app-footer no-print">
          <div className="app-footer-brand">
            <SanadLogo size={26} showText compact />
          </div>
          <div className="app-footer-credit">{DEVELOPER_CREDIT}</div>
          <button type="button" className="btn-link-subtle" onClick={() => setAboutOpen(true)}>
            حول البرنامج
          </button>
        </footer>
      </div>

      <nav className="mobile-bottom-nav no-print" aria-label="التنقل السريع للموبايل">
        <button
          type="button"
          className={`mobile-bottom-tab ${currentPath === '/' ? 'active' : ''}`}
          onClick={() => handleNav('/')}
        >
          <Home size={19} />
          <span>الرئيسية</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-tab ${currentPath.startsWith('/cases') ? 'active' : ''}`}
          onClick={() => handleNav('/cases')}
        >
          <Briefcase size={19} />
          <span>القضايا</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-tab ${currentPath.startsWith('/clients') ? 'active' : ''}`}
          onClick={() => handleNav('/clients')}
        >
          <Users size={19} />
          <span>العملاء</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-tab ${currentPath.startsWith('/hearings') ? 'active' : ''}`}
          onClick={() => handleNav('/hearings')}
        >
          <CalendarClock size={19} />
          <span>الجلسات</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-tab ${mobileMenuOpen ? 'active' : ''}`}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
        >
          <Menu size={19} />
          <span>القائمة</span>
        </button>
      </nav>

      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        branding={branding}
        licenseStatus={licenseStatus}
      />
      <MobileQrModal open={qrOpen} onClose={() => setQrOpen(false)} />
      <Modal
        open={installHelpOpen}
        onClose={() => setInstallHelpOpen(false)}
        title="تثبيت سند سيستم كتطبيق على الموبايل"
        size="sm"
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setInstallHelpOpen(false)}>
            فهمت
          </button>
        }
      >
        <div className="stack-md" style={{ fontSize: '0.92rem', lineHeight: 1.7 }}>
          {isIos ? (
            <>
              <p style={{ margin: 0 }}>
                <strong>على هواتف آيفون (Safari):</strong>
              </p>
              <ol style={{ margin: 0, paddingInlineStart: 20 }}>
                <li>افتح رابط النظام في متصفح <strong>Safari</strong>.</li>
                <li>اضغط على زر <strong>المشاركة (Share)</strong> أسفل الشاشة.</li>
                <li>اختر <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong> ثم <strong>إضافة</strong>.</li>
              </ol>
            </>
          ) : (
            <>
              <p style={{ margin: 0 }}>
                <strong>على هواتف أندرويد (Chrome):</strong>
              </p>
              <ol style={{ margin: 0, paddingInlineStart: 20 }}>
                <li>افتح رابط النظام عبر متصفح <strong>Chrome</strong> (يفضّل الرابط الأونلاين <code>https://</code>).</li>
                <li>اضغط على قائمة <strong>الثلاث نقاط (⋮)</strong> أعلى المتصفح.</li>
                <li>اختر <strong>«تثبيت التطبيق» (Install App)</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.</li>
              </ol>
            </>
          )}
          <div className="alert alert-warning" style={{ marginBottom: 0, fontSize: '0.82rem' }}>
            بعد التثبيت سيظهر التطبيق بأيقونة <strong>سند سيستم</strong> على شاشة هاتفك بوضع ملء الشاشة وشريط تنقل سفلي مثل التطبيقات الأصلية.
          </div>
        </div>
      </Modal>
    </div>
  );
}
