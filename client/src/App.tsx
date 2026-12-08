import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_OFFICE_BRANDING,
  PRODUCT_FULL_TITLE,
  type DemoUser,
  type LicenseStatus,
  type OfficeBranding
} from '@shared/types';
import { AppShell } from './components/AppShell';
import { ToastProvider } from './components/ToastProvider';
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
import { SettingsUsersPage } from './pages/SettingsUsersPage';
import SetupWizardPage from './pages/SetupWizardPage';
import { TasksPage } from './pages/TasksPage';
import { api, setLicenseRequiredHandler, setUnauthorizedHandler } from './services/api';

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
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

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
        setLicenseStatus((prev) => (prev ? { ...prev, valid: false, reason: 'expired' } : prev));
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

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setLocationState(getCurrentLocation());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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
          setBranding(nextBranding);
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
      const caseId = decodeURIComponent(pathname.slice('/cases/'.length));
      return <CaseDetailPage caseId={caseId} onNavigate={navigate} />;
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
          onBrandingUpdated={setBranding}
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
          onBrandingUpdated={setBranding}
          onLicenseUpdated={setLicenseStatus}
        />
      );
    }
    return <DashboardPage branding={branding} onNavigate={navigate} />;
  };

  return (
    <AppShell
      currentPath={pathname}
      onNavigate={navigate}
      currentUser={currentUser}
      branding={branding}
      licenseStatus={licenseStatus}
      onLogout={handleLogout}
    >
      {renderPage()}
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
