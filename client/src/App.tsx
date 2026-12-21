import { Component, useCallback, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  APP_THEMES,
  DEFAULT_OFFICE_BRANDING,
  hasUserPermission,
  normalizeThemeId,
  PRODUCT_FULL_TITLE,
  type AppThemeId,
  type DemoUser,
  type LicenseStatus,
  type OfficeBranding
} from '@shared/types';
import { AppShell } from './components/AppShell';
import { ToastProvider } from './components/ToastProvider';
import { CurrentUserProvider } from './contexts/CurrentUserContext';
import { LookupTermsProvider } from './contexts/LookupTermsContext';
import { AccountsPage } from './pages/AccountsPage';
import ActivationPage from './pages/ActivationPage';
import { AdminWorksPage } from './pages/AdminWorksPage';
import { ArchiveCabinetsPage } from './pages/ArchiveCabinetsPage';
import { ArchiveDocumentsPage } from './pages/ArchiveDocumentsPage';
import { CaseDetailPage } from './pages/CaseDetailPage';
import { CasesPage } from './pages/CasesPage';
import { ClientsPage } from './pages/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { HearingsPage } from './pages/HearingsPage';
import { LoginPage } from './pages/LoginPage';
import MaintenancePage from './pages/MaintenancePage';
import { OverviewDashboardPage } from './pages/OverviewDashboardPage';
import { PoaPage } from './pages/PoaPage';
import { QuickSearchPage, type QuickSearchTab } from './pages/QuickSearchPage';
import { ReportsPage, type ReportsMode } from './pages/ReportsPage';
import { SettingsUsersPage } from './pages/SettingsUsersPage';
import SetupWizardPage from './pages/SetupWizardPage';
import { TasksPage } from './pages/TasksPage';
import { api, setLicenseRequiredHandler, setUnauthorizedHandler } from './services/api';

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'حدث خطأ غير متوقع في الواجهة' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Sanad UI ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="login-page" dir="rtl">
          <div className="login-card" style={{ textAlign: 'center', padding: 36, maxWidth: 480 }}>
            <h2 style={{ marginTop: 0 }}>تعذر عرض هذه الصفحة</h2>
            <p style={{ color: 'var(--color-ink-secondary)', marginBottom: 20 }}>
              {this.state.message}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.assign('/')}
            >
              إعادة تحميل النظام
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function getCurrentLocation(): { pathname: string; searchParams: URLSearchParams } {
  return {
    pathname: window.location.pathname || '/',
    searchParams: new URLSearchParams(window.location.search)
  };
}

export function AppContent() {
  const [locationState, setLocationState] = useState(getCurrentLocation);
  const [currentUser, setCurrentUser] = useState<DemoUser | null>(null);
  const [branding, setBranding] = useState<OfficeBranding>(DEFAULT_OFFICE_BRANDING);
  const [activeThemeId, setActiveThemeId] = useState<AppThemeId>(() => {
    try {
      const saved = window.localStorage.getItem('sanad_user_theme');
      if (saved) return normalizeThemeId(saved);
    } catch {
      // ignore storage errors
    }
    return normalizeThemeId(DEFAULT_OFFICE_BRANDING.themeId);
  });
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', activeThemeId);
    document.body.setAttribute('data-theme', activeThemeId);
    const themeMeta = APP_THEMES.find((t) => t.id === activeThemeId);
    if (themeMeta) {
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'theme-color');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', themeMeta.previewPrimary);
    }
  }, [activeThemeId]);

  useEffect(() => {
    document.title = PRODUCT_FULL_TITLE;
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setLocationState(getCurrentLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null);
    });
    setLicenseRequiredHandler((lic) => {
      if (lic) {
        setLicenseStatus(lic);
      } else {
        setLicenseStatus((prev) => {
          if (prev) return { ...prev, valid: false, reason: 'expired' };
          void api.license
            .status()
            .then((fresh) => setLicenseStatus(fresh))
            .catch(() => {
              // ignore refresh failure
            });
          return prev;
        });
      }
    });
    return () => {
      setUnauthorizedHandler(null);
      setLicenseRequiredHandler(null);
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.auth.me(), api.branding.get(), api.license.status()])
      .then(([meRes, brandRes, licRes]) => {
        if (!active) return;
        if (brandRes.status === 'fulfilled') {
          setBranding(brandRes.value);
          try {
            const personal = window.localStorage.getItem('sanad_user_theme');
            if (!personal && brandRes.value.themeId) {
              setActiveThemeId(normalizeThemeId(brandRes.value.themeId));
            }
          } catch {
            if (brandRes.value.themeId) {
              setActiveThemeId(normalizeThemeId(brandRes.value.themeId));
            }
          }
        }
        if (licRes.status === 'fulfilled') {
          setLicenseStatus(licRes.value);
        }
        if (meRes.status === 'fulfilled') {
          setCurrentUser(meRes.value.authenticated ? meRes.value.user : null);
        } else {
          setCurrentUser(null);
        }
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const restricted = Boolean(currentUser && !hasUserPermission(currentUser, 'canPrint'));
    document.body.classList.toggle('print-restricted', restricted);
    return () => {
      document.body.classList.remove('print-restricted');
    };
  }, [currentUser]);

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setLocationState(getCurrentLocation());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleBrandingUpdated = useCallback((next: OfficeBranding) => {
    setBranding(next);
    if (next.themeId) {
      const normalized = normalizeThemeId(next.themeId);
      setActiveThemeId(normalized);
      try {
        window.localStorage.removeItem('sanad_user_theme');
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const handleSelectTheme = useCallback(
    (themeId: AppThemeId) => {
      setActiveThemeId(themeId);
      try {
        window.localStorage.setItem('sanad_user_theme', themeId);
      } catch {
        // ignore storage errors
      }
      if (currentUser?.role === 'admin' || currentUser?.role === 'maintenance') {
        void api.branding
          .updateTheme(themeId)
          .then((updated) => {
            setBranding(updated);
            try {
              window.localStorage.removeItem('sanad_user_theme');
            } catch {
              // ignore storage errors
            }
          })
          .catch(() => {
            // Keep instant local preview even if save fails
          });
      }
    },
    [currentUser?.role]
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Clear local session regardless
    }
    setCurrentUser(null);
    window.history.pushState({}, '', '/');
    setLocationState(getCurrentLocation());
  }, []);

  if (!authChecked) {
    return (
      <div className="login-page" dir="rtl">
        <div className="login-card" style={{ textAlign: 'center', padding: 36 }}>
          جارٍ التحقق من الجلسة...
        </div>
      </div>
    );
  }

  const isMaintenance = currentUser?.role === 'maintenance';
  const needsActivation = Boolean(licenseStatus && !licenseStatus.valid && !isMaintenance);
  const needsSetup = Boolean(licenseStatus?.valid && branding.isConfigured === false && !isMaintenance);

  if (needsActivation && licenseStatus) {
    return (
      <ActivationPage
        branding={branding}
        licenseStatus={licenseStatus}
        onActivated={(next) => setLicenseStatus(next)}
        onMaintenanceLogin={(user) => {
          setCurrentUser(user);
          navigate('/maintenance');
        }}
      />
    );
  }

  if (needsSetup) {
    return (
      <SetupWizardPage
        onSetupCompleted={(nextBranding, adminUser) => {
          handleBrandingUpdated(nextBranding);
          setCurrentUser(adminUser);
          navigate('/');
        }}
      />
    );
  }

  if (!currentUser) {
    return (
      <LoginPage
        branding={branding}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          if (user.role === 'maintenance') {
            navigate('/maintenance');
          }
        }}
      />
    );
  }

  const { pathname, searchParams } = locationState;

  const renderPage = () => {
    if (pathname === '/' || pathname === '') {
      return <DashboardPage branding={branding} onNavigate={navigate} />;
    }
    if (pathname === '/dashboard') {
      return <OverviewDashboardPage onNavigate={navigate} />;
    }
    if (pathname === '/clients') {
      return (
        <ClientsPage
          branding={branding}
          initialSearch={searchParams.get('search') ?? ''}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/cases') {
      return (
        <CasesPage
          branding={branding}
          initialClientId={searchParams.get('clientId') ?? 'all'}
          onNavigate={navigate}
        />
      );
    }
    if (pathname.startsWith('/cases/')) {
      const caseId = safeDecodeURIComponent(pathname.slice('/cases/'.length));
      return <CaseDetailPage caseId={caseId} branding={branding} onNavigate={navigate} />;
    }
    if (pathname === '/poa') {
      return (
        <PoaPage
          initialSearch={searchParams.get('search') ?? ''}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/admin-works') {
      return <AdminWorksPage onNavigate={navigate} />;
    }
    if (pathname === '/accounts') {
      return <AccountsPage onNavigate={navigate} />;
    }
    if (pathname === '/reports') {
      const rawMode = searchParams.get('mode');
      const validModes: ReportsMode[] = ['single-client', 'single-case', 'all-clients', 'all-cases', 'combined'];
      const mode: ReportsMode = validModes.includes(rawMode as ReportsMode) ? (rawMode as ReportsMode) : 'combined';
      return (
        <ReportsPage
          branding={branding}
          initialMode={mode}
          initialClientId={searchParams.get('clientId') ?? ''}
          initialCaseId={searchParams.get('caseId') ?? ''}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/search') {
      const rawTab = searchParams.get('tab');
      const tab: QuickSearchTab =
        rawTab === 'poa' || rawTab === 'admin-works' ? rawTab : 'cases';
      return <QuickSearchPage initialTab={tab} onNavigate={navigate} />;
    }
    if (pathname === '/archive') {
      return (
        <ArchiveDocumentsPage
          initialSearch={searchParams.get('search') ?? ''}
          initialCaseId={searchParams.get('caseId') ?? 'all'}
          initialClientId={searchParams.get('clientId') ?? 'all'}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/cabinets') {
      return <ArchiveCabinetsPage onNavigate={navigate} />;
    }
    if (pathname === '/hearings') {
      return <HearingsPage onNavigate={navigate} />;
    }
    if (pathname === '/tasks') {
      return <TasksPage onNavigate={navigate} />;
    }
    if (pathname === '/settings') {
      return (
        <SettingsUsersPage
          currentUser={currentUser}
          branding={branding}
          onBrandingUpdated={handleBrandingUpdated}
          onPreviewTheme={setActiveThemeId}
          onUserUpdated={(updated) => setCurrentUser(updated)}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/maintenance') {
      return (
        <MaintenancePage
          currentUser={currentUser}
          branding={branding}
          licenseStatus={licenseStatus}
          onBrandingUpdated={handleBrandingUpdated}
          onPreviewTheme={setActiveThemeId}
          onLicenseUpdated={setLicenseStatus}
        />
      );
    }
    return <DashboardPage branding={branding} onNavigate={navigate} />;
  };

  return (
    <CurrentUserProvider user={currentUser}>
      <LookupTermsProvider active={Boolean(currentUser)}>
        <AppShell
          currentPath={pathname}
          onNavigate={navigate}
          currentUser={currentUser}
          branding={branding}
          activeThemeId={activeThemeId}
          onSelectTheme={handleSelectTheme}
          licenseStatus={licenseStatus}
          onLogout={handleLogout}
        >
          {renderPage()}
        </AppShell>
      </LookupTermsProvider>
    </CurrentUserProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </ErrorBoundary>
  );
}
