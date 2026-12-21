import type {
  AccountEntry,
  AccountsListResponse,
  ActiveSessionInfo,
  AdminMobileAccessStatus,
  AdminWork,
  AppThemeId,
  ArchiveCabinet,
  ArchiveDocument,
  ArchiveDrawer,
  ArchiveFolder,
  ArchiveHierarchy,
  AuthState,
  BackupFileEntry,
  CaseDetailData,
  CaseTimelineEntry,
  Client,
  ClientFullReportData,
  DashboardSummary,
  DbHealthReport,
  DemoUser,
  GlobalSearchResults,
  Hearing,
  LegalCase,
  LicenseLimits,
  LicenseStatus,
  LookupTerm,
  LookupTermsMap,
  OfficeBranding,
  OfficeOverviewReportData,
  PowerOfAttorney,
  SystemAccessInfo,
  TaskItem
} from '@shared/types';
import type {
  AccountEntryInput,
  AdminWorkInput,
  CabinetInput,
  CaseInput,
  ClientInput,
  DemoUserInput,
  DocumentInput,
  DrawerInput,
  FirstTimeSetupInput,
  FolderInput,
  HearingInput,
  LoginInput,
  LookupTermInput,
  OfficeBrandingInput,
  PoaInput,
  TaskInput
} from '@shared/validation';

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

let unauthorizedHandler: (() => void) | null = null;
let licenseRequiredHandler: ((license?: LicenseStatus) => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function setLicenseRequiredHandler(handler: ((license?: LicenseStatus) => void) | null): void {
  licenseRequiredHandler = handler;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem('sanad_device_id');
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem('sanad_device_id', generated);
    return generated;
  } catch {
    return '';
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const deviceId = typeof window !== 'undefined' ? getOrCreateDeviceId() : '';
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(deviceId ? { 'X-Sanad-Device-Id': deviceId } : {}),
      ...(options?.headers ?? {})
    }
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !url.startsWith('/api/auth/login')) {
      unauthorizedHandler?.();
    }
    if (response.status === 402 || payload.code === 'LICENSE_REQUIRED') {
      licenseRequiredHandler?.(payload.license as LicenseStatus | undefined);
    }
    throw new ApiError(
      payload.error || 'تعذر تنفيذ الطلب على الخادم',
      response.status,
      payload.fieldErrors
    );
  }
  return payload as T;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      searchParams.set(key, value);
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  auth: {
    me(): Promise<AuthState> {
      return request<AuthState>('/api/auth/me');
    },
    login(data: LoginInput): Promise<{ authenticated: boolean; user: DemoUser; token?: string }> {
      return request('/api/auth/login', { method: 'POST', body: JSON.stringify(data) });
    },
    logout(): Promise<{ ok: boolean }> {
      return request('/api/auth/logout', { method: 'POST' });
    },
    changePassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean; message: string }> {
      return request('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      });
    }
  },

  branding: {
    get(): Promise<OfficeBranding> {
      return request<OfficeBranding>('/api/branding');
    },
    update(data: OfficeBrandingInput): Promise<OfficeBranding> {
      return request<OfficeBranding>('/api/settings/branding', {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    updateTheme(themeId: AppThemeId): Promise<OfficeBranding> {
      return request<OfficeBranding>('/api/settings/theme', {
        method: 'PUT',
        body: JSON.stringify({ themeId })
      });
    }
  },

  reports: {
    clientReport(clientId: string): Promise<ClientFullReportData> {
      return request<ClientFullReportData>(`/api/clients/${encodeURIComponent(clientId)}/report`);
    },
    overview(): Promise<OfficeOverviewReportData> {
      return request<OfficeOverviewReportData>('/api/reports/overview');
    }
  },

  license: {
    status(): Promise<LicenseStatus> {
      return request<LicenseStatus>('/api/license/status');
    },
    activate(serialKey: string): Promise<LicenseStatus> {
      return request<LicenseStatus>('/api/license/activate', {
        method: 'POST',
        body: JSON.stringify({ serialKey })
      });
    },
    checkOnline(): Promise<{ synced: boolean; license: LicenseStatus; message?: string }> {
      return request('/api/license/check-online', { method: 'POST' });
    },
    setup(data: FirstTimeSetupInput): Promise<{ ok: boolean; branding: OfficeBranding; user: DemoUser; token?: string }> {
      return request('/api/setup', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    },
    revoke(): Promise<LicenseStatus> {
      return request<LicenseStatus>('/api/license/revoke', { method: 'POST' });
    }
  },

  system: {
    accessInfo(): Promise<SystemAccessInfo> {
      return request<SystemAccessInfo>('/api/system/access-info');
    }
  },

  sessions: {
    list(): Promise<{
      items: ActiveSessionInfo[];
      limits: LicenseLimits;
      usage: { activeUsers: number; activeDesktopSessions: number; activeMobileSessions: number };
    }> {
      return request('/api/sessions');
    },
    revoke(sessionId: string): Promise<{ ok: boolean; message: string }> {
      return request(`/api/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
    }
  },

  mobileAccess: {
    status(): Promise<AdminMobileAccessStatus> {
      return request<AdminMobileAccessStatus>('/api/admin/mobile-access/status');
    },
    startTunnel(): Promise<AdminMobileAccessStatus> {
      return request<AdminMobileAccessStatus>('/api/admin/mobile-access/tunnel/start', { method: 'POST' });
    },
    stopTunnel(): Promise<AdminMobileAccessStatus> {
      return request<AdminMobileAccessStatus>('/api/admin/mobile-access/tunnel/stop', { method: 'POST' });
    },
    setPolicy(mobileAccessEnabled: boolean): Promise<{ ok: boolean; mobileAccessEnabled: boolean }> {
      return request('/api/admin/mobile-access/policy', {
        method: 'PUT',
        body: JSON.stringify({ mobileAccessEnabled })
      });
    },
    setUserAllowed(userId: string, allowMobileAccess: boolean): Promise<DemoUser> {
      return request<DemoUser>(`/api/admin/mobile-access/users/${encodeURIComponent(userId)}`, {
        method: 'PUT',
        body: JSON.stringify({ allowMobileAccess })
      });
    }
  },

  terms: {
    list(): Promise<LookupTermsMap> {
      return request<LookupTermsMap>('/api/terms');
    }
  },

  maintenance: {
    dbHealth(): Promise<DbHealthReport> {
      return request<DbHealthReport>('/api/maintenance/db-health');
    },
    restore(base64Data: string): Promise<{ ok: boolean; message: string; health: DbHealthReport }> {
      return request('/api/maintenance/restore', {
        method: 'POST',
        body: JSON.stringify({ base64Data })
      });
    },
    restoreSavedBackup(filename: string): Promise<{ ok: boolean; message: string; health: DbHealthReport }> {
      return request(`/api/maintenance/backups/${encodeURIComponent(filename)}/restore`, {
        method: 'POST'
      });
    },
    factoryReset(resetTerms = false): Promise<{
      ok: boolean;
      message: string;
      branding: OfficeBranding;
      license: LicenseStatus;
      health: DbHealthReport;
    }> {
      return request('/api/maintenance/factory-reset', {
        method: 'POST',
        body: JSON.stringify({ resetTerms })
      });
    },
    createTerm(data: LookupTermInput): Promise<LookupTerm> {
      return request<LookupTerm>('/api/maintenance/terms', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    },
    updateTerm(
      id: string,
      data: { label: string; appealDays?: number | null; sortOrder?: number }
    ): Promise<LookupTerm> {
      return request<LookupTerm>(`/api/maintenance/terms/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    deleteTerm(id: string): Promise<void> {
      return request(`/api/maintenance/terms/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    resetTerms(): Promise<LookupTermsMap> {
      return request<LookupTermsMap>('/api/maintenance/terms/reset', { method: 'POST' });
    },
    toggleUserActive(id: string, isActive: boolean): Promise<DemoUser> {
      return request<DemoUser>(`/api/maintenance/users/${encodeURIComponent(id)}/toggle-active`, {
        method: 'POST',
        body: JSON.stringify({ isActive })
      });
    }
  },

  getDashboard(): Promise<DashboardSummary> {
    return request<DashboardSummary>('/api/dashboard');
  },

  globalSearch(query: string): Promise<GlobalSearchResults> {
    return request<GlobalSearchResults>(`/api/search${buildQuery({ q: query })}`);
  },

  clearDemoData(): Promise<{ ok: boolean; message: string }> {
    return request('/api/system/clear-demo', { method: 'POST' });
  },

  async downloadBackup(): Promise<string> {
    const deviceId = typeof window !== 'undefined' ? getOrCreateDeviceId() : '';
    const response = await fetch('/api/system/backup', {
      method: 'GET',
      credentials: 'same-origin',
      headers: deviceId ? { 'X-Sanad-Device-Id': deviceId } : undefined
    });
    if (!response.ok) {
      if (response.status === 401) {
        unauthorizedHandler?.();
      }
      const payload = await response.json().catch(() => ({}));
      if (response.status === 402 || payload.code === 'LICENSE_REQUIRED') {
        licenseRequiredHandler?.(payload.license as LicenseStatus | undefined);
      }
      throw new ApiError(payload.error || 'تعذر تحميل النسخة الاحتياطية', response.status);
    }
    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const fallbackStamp = new Date().toISOString().slice(0, 10);
    const filename = match?.[1] || `law_office_backup_${fallbackStamp}.sqlite`;

    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
    return filename;
  },

  backups: {
    list(): Promise<{ directory: string; items: BackupFileEntry[] }> {
      return request<{ directory: string; items: BackupFileEntry[] }>('/api/system/backups');
    },
    createNow(): Promise<{
      ok: boolean;
      message: string;
      created: BackupFileEntry;
      items: BackupFileEntry[];
    }> {
      return request('/api/system/backups', { method: 'POST' });
    },
    async downloadSaved(filename: string): Promise<string> {
      const deviceId = typeof window !== 'undefined' ? getOrCreateDeviceId() : '';
      const response = await fetch(`/api/system/backups/${encodeURIComponent(filename)}`, {
        method: 'GET',
        credentials: 'same-origin',
        headers: deviceId ? { 'X-Sanad-Device-Id': deviceId } : undefined
      });
      if (!response.ok) {
        if (response.status === 401) {
          unauthorizedHandler?.();
        }
        const payload = await response.json().catch(() => ({}));
        if (response.status === 402 || payload.code === 'LICENSE_REQUIRED') {
          licenseRequiredHandler?.(payload.license as LicenseStatus | undefined);
        }
        throw new ApiError(payload.error || 'تعذر تحميل ملف النسخة الاحتياطية', response.status);
      }
      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
      return filename;
    }
  },

  resetDemoData(): Promise<{ ok: boolean; message: string }> {
    return request('/api/demo/reset', { method: 'POST' });
  },

  clients: {
    list(search?: string): Promise<Client[]> {
      return request<Client[]>(`/api/clients${buildQuery({ search })}`);
    },
    create(data: ClientInput): Promise<Client> {
      return request<Client>('/api/clients', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: ClientInput): Promise<Client> {
      return request<Client>(`/api/clients/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/clients/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  cases: {
    list(filters?: {
      search?: string;
      paperFileNumber?: string;
      caseNumber?: string;
      court?: string;
      circuit?: string;
      archiveLocation?: string;
      status?: string;
      caseType?: string;
      litigationDegree?: string;
      clientId?: string;
      lawyer?: string;
    }): Promise<LegalCase[]> {
      return request<LegalCase[]>(`/api/cases${buildQuery(filters ?? {})}`);
    },
    nextPaperNumber(): Promise<{ nextNumber: string }> {
      return request<{ nextNumber: string }>('/api/cases/next-paper-number');
    },
    getDetail(id: string): Promise<CaseDetailData> {
      return request<CaseDetailData>(`/api/cases/${encodeURIComponent(id)}`);
    },
    create(data: CaseInput & { assignedLawyerId?: string | null }): Promise<LegalCase> {
      return request<LegalCase>('/api/cases', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: CaseInput & { assignedLawyerId?: string | null }): Promise<LegalCase> {
      return request<LegalCase>(`/api/cases/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/cases/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    addTimeline(
      caseId: string,
      entry: { title: string; description?: string; authorName?: string; eventType?: string }
    ): Promise<CaseTimelineEntry> {
      return request<CaseTimelineEntry>(`/api/cases/${encodeURIComponent(caseId)}/timeline`, {
        method: 'POST',
        body: JSON.stringify(entry)
      });
    }
  },

  hearings: {
    list(filters?: { caseId?: string; search?: string; timeFilter?: string }): Promise<Hearing[]> {
      return request<Hearing[]>(`/api/hearings${buildQuery(filters ?? {})}`);
    },
    create(data: HearingInput): Promise<Hearing> {
      return request<Hearing>('/api/hearings', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: HearingInput): Promise<Hearing> {
      return request<Hearing>(`/api/hearings/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/hearings/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  tasks: {
    list(filters?: {
      caseId?: string;
      status?: string;
      priority?: string;
      assignee?: string;
      search?: string;
    }): Promise<TaskItem[]> {
      return request<TaskItem[]>(`/api/tasks${buildQuery(filters ?? {})}`);
    },
    create(data: TaskInput & { assigneeId?: string | null }): Promise<TaskItem> {
      return request<TaskItem>('/api/tasks', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: TaskInput & { assigneeId?: string | null }): Promise<TaskItem> {
      return request<TaskItem>(`/api/tasks/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  archive: {
    getHierarchy(): Promise<ArchiveHierarchy> {
      return request<ArchiveHierarchy>('/api/archive/hierarchy');
    },
    createCabinet(data: CabinetInput): Promise<ArchiveCabinet> {
      return request<ArchiveCabinet>('/api/archive/cabinets', { method: 'POST', body: JSON.stringify(data) });
    },
    updateCabinet(id: string, data: CabinetInput): Promise<ArchiveCabinet> {
      return request<ArchiveCabinet>(`/api/archive/cabinets/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    deleteCabinet(id: string): Promise<void> {
      return request(`/api/archive/cabinets/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    createDrawer(data: DrawerInput): Promise<ArchiveDrawer> {
      return request<ArchiveDrawer>('/api/archive/drawers', { method: 'POST', body: JSON.stringify(data) });
    },
    updateDrawer(id: string, data: DrawerInput): Promise<ArchiveDrawer> {
      return request<ArchiveDrawer>(`/api/archive/drawers/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    deleteDrawer(id: string): Promise<void> {
      return request(`/api/archive/drawers/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    createFolder(data: FolderInput): Promise<ArchiveFolder> {
      return request<ArchiveFolder>('/api/archive/folders', { method: 'POST', body: JSON.stringify(data) });
    },
    updateFolder(id: string, data: FolderInput): Promise<ArchiveFolder> {
      return request<ArchiveFolder>(`/api/archive/folders/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    deleteFolder(id: string): Promise<void> {
      return request(`/api/archive/folders/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  documents: {
    list(filters?: {
      search?: string;
      caseId?: string;
      clientId?: string;
      docCategory?: string;
      folderId?: string;
      drawerId?: string;
      dateFrom?: string;
      dateTo?: string;
    }): Promise<ArchiveDocument[]> {
      return request<ArchiveDocument[]>(`/api/documents${buildQuery(filters ?? {})}`);
    },
    create(data: DocumentInput & { fileSizeBytes?: number; demoSummary?: string }): Promise<ArchiveDocument> {
      return request<ArchiveDocument>('/api/documents', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: DocumentInput & { fileSizeBytes?: number; demoSummary?: string }): Promise<ArchiveDocument> {
      return request<ArchiveDocument>(`/api/documents/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  poa: {
    list(filters?: {
      search?: string;
      paperFileNumber?: string;
      poaNumber?: string;
      poaType?: string;
      notaryOffice?: string;
      status?: string;
      clientId?: string;
      archiveLocation?: string;
    }): Promise<PowerOfAttorney[]> {
      return request<PowerOfAttorney[]>(`/api/poa${buildQuery(filters ?? {})}`);
    },
    nextPaperNumber(): Promise<{ nextNumber: string }> {
      return request<{ nextNumber: string }>('/api/poa/next-paper-number');
    },
    create(data: PoaInput): Promise<PowerOfAttorney> {
      return request<PowerOfAttorney>('/api/poa', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: PoaInput): Promise<PowerOfAttorney> {
      return request<PowerOfAttorney>(`/api/poa/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/poa/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  adminWorks: {
    list(filters?: {
      search?: string;
      paperFileNumber?: string;
      workType?: string;
      authority?: string;
      status?: string;
      assignedTo?: string;
      archiveLocation?: string;
    }): Promise<AdminWork[]> {
      return request<AdminWork[]>(`/api/admin-works${buildQuery(filters ?? {})}`);
    },
    nextPaperNumber(): Promise<{ nextNumber: string }> {
      return request<{ nextNumber: string }>('/api/admin-works/next-paper-number');
    },
    create(data: AdminWorkInput): Promise<AdminWork> {
      return request<AdminWork>('/api/admin-works', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: AdminWorkInput): Promise<AdminWork> {
      return request<AdminWork>(`/api/admin-works/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/admin-works/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  accounts: {
    list(filters?: {
      search?: string;
      entryType?: string;
      clientId?: string;
      caseId?: string;
      dateFrom?: string;
      dateTo?: string;
    }): Promise<AccountsListResponse> {
      return request<AccountsListResponse>(`/api/accounts${buildQuery(filters ?? {})}`);
    },
    create(data: AccountEntryInput): Promise<AccountEntry> {
      return request<AccountEntry>('/api/accounts', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: AccountEntryInput): Promise<AccountEntry> {
      return request<AccountEntry>(`/api/accounts/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  },

  users: {
    list(): Promise<DemoUser[]> {
      return request<DemoUser[]>('/api/users');
    },
    create(data: DemoUserInput & { isActive?: boolean }): Promise<DemoUser> {
      return request<DemoUser>('/api/users', { method: 'POST', body: JSON.stringify(data) });
    },
    update(id: string, data: DemoUserInput & { isActive?: boolean }): Promise<DemoUser> {
      return request<DemoUser>(`/api/users/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    },
    delete(id: string): Promise<void> {
      return request(`/api/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  }
};
