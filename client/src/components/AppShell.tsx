import React, { useState } from 'react';
import {
  Archive,
  Briefcase,
  Calculator,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  FileSignature,
  FolderArchive,
  Home,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  Users,
  X
} from 'lucide-react';
import {
  DEVELOPER_CREDIT,
  isTrialPlan,
  TRIAL_PLAN_LIMITS,
  UPGRADE_CONTACT,
  USER_ROLE_LABELS,
  type DemoUser,
  type LicenseStatus,
  type OfficeBranding
} from '@shared/types';
import { AboutModal } from './AboutModal';
import { GlobalSearchBar } from './GlobalSearchBar';
import { OfficeLogo } from './OfficeLogo';
import { SanadLogo } from './SanadLogo';

interface AppShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  currentUser: DemoUser;
  branding: OfficeBranding;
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
  licenseStatus,
  onLogout,
  children
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const navItems =
    currentUser.role === 'maintenance' ? [...NAV_ITEMS, MAINTENANCE_NAV_ITEM] : NAV_ITEMS;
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
            <GlobalSearchBar onNavigate={handleNav} />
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

      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        branding={branding}
        licenseStatus={licenseStatus}
      />
    </div>
  );
}
