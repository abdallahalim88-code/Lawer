import { SYSTEM_DEFAULTS } from './system-defaults.ts';

export type UserRole = 'admin' | 'lawyer' | 'archivist' | 'maintenance';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدير',
  lawyer: 'محامٍ',
  archivist: 'موظف أرشيف',
  maintenance: 'صيانة النظام'
};

export const LITIGATION_DEGREES: readonly string[] = SYSTEM_DEFAULTS.litigationDegrees;

export type LitigationDegree = string;

export const APPEAL_DEFAULT_DAYS: Record<string, number> = {
  ...SYSTEM_DEFAULTS.appealDefaultDays
};

export type CaseStatus = 'open' | 'pending' | 'closed';

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  open: 'مفتوحة',
  pending: 'معلقة',
  closed: 'مغلقة'
};

export const GENERAL_CASE_TYPES: readonly string[] = SYSTEM_DEFAULTS.caseTypes;

export const PERSONAL_STATUS_CASE_TYPES: readonly string[] = SYSTEM_DEFAULTS.personalStatusCaseTypes;

export const CASE_TYPES: readonly string[] = [
  ...GENERAL_CASE_TYPES,
  ...PERSONAL_STATUS_CASE_TYPES
];

export type TaskPriority = 'high' | 'medium' | 'low';

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'عاجلة',
  medium: 'متوسطة',
  low: 'منخفضة'
};

export type TaskStatus = 'todo' | 'in_progress' | 'done';

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'جديدة',
  in_progress: 'قيد التنفيذ',
  done: 'مكتملة'
};

export const DOC_CATEGORIES: readonly string[] = SYSTEM_DEFAULTS.docCategories;

export type TimelineEventType =
  | 'opened'
  | 'note'
  | 'status_change'
  | 'hearing'
  | 'document'
  | 'task';

export interface UserPermissions {
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canSearch: boolean;
  canPrint: boolean;
  canDownload: boolean;
}

export type UserPermissionKey = keyof UserPermissions;

export const USER_PERMISSION_KEYS: readonly UserPermissionKey[] = [
  'canAdd',
  'canEdit',
  'canDelete',
  'canSearch',
  'canPrint',
  'canDownload'
] as const;

export const USER_PERMISSION_LABELS: Record<UserPermissionKey, string> = {
  canAdd: 'إضافة',
  canEdit: 'تحرير وتعديل',
  canDelete: 'حذف',
  canSearch: 'بحث',
  canPrint: 'طباعة',
  canDownload: 'تحميل وتصدير'
};

export const FULL_USER_PERMISSIONS: UserPermissions = {
  canAdd: true,
  canEdit: true,
  canDelete: true,
  canSearch: true,
  canPrint: true,
  canDownload: true
};

export const EMPTY_USER_PERMISSIONS: UserPermissions = {
  canAdd: false,
  canEdit: false,
  canDelete: false,
  canSearch: false,
  canPrint: false,
  canDownload: false
};

export function resolveUserPermissions(
  role: UserRole,
  raw?: Partial<UserPermissions> | null
): UserPermissions {
  if (role === 'admin' || role === 'maintenance') {
    return { ...FULL_USER_PERMISSIONS };
  }
  return {
    canAdd: Boolean(raw?.canAdd),
    canEdit: Boolean(raw?.canEdit),
    canDelete: Boolean(raw?.canDelete),
    canSearch: Boolean(raw?.canSearch),
    canPrint: Boolean(raw?.canPrint),
    canDownload: Boolean(raw?.canDownload)
  };
}

export function hasUserPermission(
  user: Pick<DemoUser, 'role' | 'permissions'> | null | undefined,
  permission: UserPermissionKey
): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'maintenance') return true;
  return Boolean(user.permissions?.[permission]);
}

export interface DemoUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  specialty: string;
  isActive: boolean;
  allowMobileAccess?: boolean;
  isHidden?: boolean;
  permissions?: UserPermissions;
  createdAt: string;
}

export type AppThemeId =
  | 'classic-navy'
  | 'emerald-court'
  | 'burgundy-royal'
  | 'slate-modern'
  | 'obsidian-dark'
  | 'sand-ivory';

export interface AppThemeOption {
  id: AppThemeId;
  name: string;
  description: string;
  previewPrimary: string;
  previewAccent: string;
  previewBg: string;
  isDark?: boolean;
}

export const APP_THEMES: readonly AppThemeOption[] = [
  {
    id: 'classic-navy',
    name: 'الكحلي الملكي والذهبي',
    description: 'الطابع القانوني الكلاسيكي الفاخر',
    previewPrimary: '#11243d',
    previewAccent: '#a88244',
    previewBg: '#f6f5f0'
  },
  {
    id: 'emerald-court',
    name: 'الأخضر القضائي والذهبي',
    description: 'طابع رسمي مستوحى من أروقة القضاء',
    previewPrimary: '#0f3b2e',
    previewAccent: '#c49a3c',
    previewBg: '#f3f7f4'
  },
  {
    id: 'burgundy-royal',
    name: 'العنابي الملكي والنحاسي',
    description: 'تصميم وقور ومميز لمكاتب الاستشارات',
    previewPrimary: '#4a1424',
    previewAccent: '#c59246',
    previewBg: '#faf5f6'
  },
  {
    id: 'slate-modern',
    name: 'الرمادي الدبلوماسي والأزرق',
    description: 'مظهر عصري هادئ وواضح للقراءة الطويلة',
    previewPrimary: '#1e293b',
    previewAccent: '#2563eb',
    previewBg: '#f1f5f9'
  },
  {
    id: 'obsidian-dark',
    name: 'الوضع الليلي الفاخر',
    description: 'مريح للعين في العمل الليلي (طباعة بيضاء تلقائياً)',
    previewPrimary: '#0f172a',
    previewAccent: '#d4a84f',
    previewBg: '#0b1220',
    isDark: true
  },
  {
    id: 'sand-ivory',
    name: 'العاجي الدافئ والبرونزي',
    description: 'ألوان ورقية دافئة مريحة ومشرقة',
    previewPrimary: '#3c2a1e',
    previewAccent: '#b47b38',
    previewBg: '#faf6ef'
  }
] as const;

export function normalizeThemeId(raw?: string | null): AppThemeId {
  const value = (raw ?? '').trim();
  const match = APP_THEMES.find((t) => t.id === value);
  return match ? match.id : 'classic-navy';
}

export const PRODUCT_NAME = SYSTEM_DEFAULTS.productName;
export const PRODUCT_SHORT_TITLE = SYSTEM_DEFAULTS.productShortTitle;
export const PRODUCT_SUBTITLE = SYSTEM_DEFAULTS.productSubtitle;
export const PRODUCT_FULL_TITLE = `${PRODUCT_NAME} - ${PRODUCT_SUBTITLE}`;
export const PRODUCT_VERSION = SYSTEM_DEFAULTS.productVersion;
export const DEVELOPER_CREDIT = `تصميم وبرمجة: ${SYSTEM_DEFAULTS.developerName} | للتواصل والدعم الفني: ${SYSTEM_DEFAULTS.developerPhone}`;

export interface OfficeBranding {
  officeName: string;
  counselorName: string;
  subtitle: string;
  logoDataUrl: string;
  address: string;
  phone: string;
  themeId?: AppThemeId;
  isConfigured?: boolean;
  updatedAt: string;
}

export const DEFAULT_OFFICE_BRANDING: OfficeBranding = {
  officeName: SYSTEM_DEFAULTS.defaultOfficeName,
  counselorName: SYSTEM_DEFAULTS.defaultCounselorName,
  subtitle: SYSTEM_DEFAULTS.defaultOfficeSubtitle,
  logoDataUrl: '',
  address: SYSTEM_DEFAULTS.defaultOfficeAddress,
  phone: '',
  themeId: normalizeThemeId(SYSTEM_DEFAULTS.defaultThemeId),
  isConfigured: false,
  updatedAt: ''
};

export type LicensePlan = 'TRIAL' | 'PRO';

export const TRIAL_PLAN_LIMITS = {
  cases: SYSTEM_DEFAULTS.trialLimits.cases,
  clients: SYSTEM_DEFAULTS.trialLimits.clients,
  poas: SYSTEM_DEFAULTS.trialLimits.poas,
  adminWorks: SYSTEM_DEFAULTS.trialLimits.adminWorks,
  users: SYSTEM_DEFAULTS.trialLimits.users
} as const;

export const UPGRADE_CONTACT = {
  name: SYSTEM_DEFAULTS.developerName,
  phone: SYSTEM_DEFAULTS.developerPhone
} as const;

export function isTrialPlan(plan: string | null | undefined): boolean {
  return (plan ?? '').trim().toUpperCase() === 'TRIAL';
}

export type LicenseReason =
  | 'valid'
  | 'unlicensed'
  | 'expired'
  | 'invalid'
  | 'machine_mismatch'
  | 'clock_tampered'
  | 'offline_grace_exceeded'
  | 'revoked_remote';

export interface LicenseLimits {
  maxUsers: number | null;
  maxDesktopDevices: number | null;
  maxMobileDevices: number | null;
  maxOfflineDays: number | null;
}

export interface LicenseStatus {
  valid: boolean;
  reason: LicenseReason;
  machineId: string;
  expiresAt: string | null;
  plan: string | null;
  daysRemaining: number | null;
  maxUsers?: number | null;
  maxDesktopDevices?: number | null;
  maxMobileDevices?: number | null;
  maxOfflineDays?: number | null;
  onlineCheckUrl?: string | null;
  subscriberId?: string | null;
  lastVerifiedAt?: string | null;
  offlineDaysRemaining?: number | null;
}

export interface ActiveSessionInfo {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  role: UserRole;
  deviceType: 'desktop' | 'mobile';
  deviceId: string;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface SystemAccessInfo {
  lanUrl: string;
  localUrl: string;
  tunnelUrl: string;
  activePort: number;
  limits: LicenseLimits;
  usage: {
    activeUsers: number;
    activeDesktopSessions: number;
    activeMobileSessions: number;
  };
}

export interface AdminMobileAccessStatus {
  status: 'stopped' | 'starting' | 'running' | 'error';
  tunnelUrl: string;
  lanUrl: string;
  localUrl: string;
  cloudflaredAvailable: boolean;
  mobileAccessEnabled: boolean;
  managedByServer: boolean;
  error: string;
  startedAt: string | null;
  licenseMobileLimit: number | null;
}

export interface DbHealthReport {
  integrityOk: boolean;
  integrityMessage: string;
  foreignKeyViolations: number;
  dbSizeBytes: number;
  sqliteVersion: string;
  tableCounts: Record<string, number>;
  checkedAt: string;
}

export interface AuthState {
  authenticated: boolean;
  user: DemoUser | null;
}

export interface Client {
  id: string;
  name: string;
  fileNumber: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: string;
  casesCount?: number;
  documentsCount?: number;
}

export interface LegalCase {
  id: string;
  paperFileNumber: string;
  caseNumber: string;
  title: string;
  clientId: string;
  clientName?: string;
  caseType: string;
  litigationDegree: string;
  court: string;
  circuit: string;
  opponent: string;
  assignedLawyerId: string | null;
  assignedLawyerName: string;
  status: CaseStatus;
  openedAt: string;
  nextHearingDate: string;
  judgmentDate: string;
  appealDeadline: string;
  physicalArchiveLocation: string;
  notes: string;
  updatedAt: string;
  documentsCount?: number;
  electronicFolderCodes?: string;
}

export type PoaStatus = 'active' | 'expired' | 'revoked';

export const POA_STATUS_LABELS: Record<PoaStatus, string> = {
  active: 'ساري',
  expired: 'منتهي',
  revoked: 'ملغي'
};

export const POA_TYPES: readonly string[] = SYSTEM_DEFAULTS.poaTypes;

export interface PowerOfAttorney {
  id: string;
  paperFileNumber: string;
  poaNumber: string;
  poaType: string;
  clientId: string | null;
  clientName: string;
  attorneyName: string;
  notaryOffice: string;
  issueDate: string;
  expiryDate: string;
  status: PoaStatus;
  caseId: string | null;
  caseNumber?: string;
  caseTitle?: string;
  physicalArchiveLocation: string;
  electronicDocRef: string;
  notes: string;
  createdAt: string;
}

export type AdminWorkStatus = 'pending' | 'in_progress' | 'completed';

export const ADMIN_WORK_STATUS_LABELS: Record<AdminWorkStatus, string> = {
  pending: 'قيد الانتظار',
  in_progress: 'جاري التنفيذ',
  completed: 'منجز'
};

export const ADMIN_WORK_TYPES: readonly string[] = SYSTEM_DEFAULTS.adminWorkTypes;

export interface AdminWork {
  id: string;
  paperFileNumber: string;
  workNumber: string;
  title: string;
  workType: string;
  authority: string;
  assignedTo: string;
  clientId: string | null;
  clientName?: string;
  caseId: string | null;
  caseNumber?: string;
  caseTitle?: string;
  workDate: string;
  dueDate: string;
  status: AdminWorkStatus;
  physicalArchiveLocation: string;
  electronicDocRef: string;
  notes: string;
  createdAt: string;
}

export type AccountEntryType =
  | 'fee_agreement'
  | 'payment_received'
  | 'case_expense'
  | 'office_expense';

export const ACCOUNT_ENTRY_TYPE_LABELS: Record<AccountEntryType, string> = {
  fee_agreement: 'أتعاب متفق عليها',
  payment_received: 'دفعة محصلة',
  case_expense: 'مصروفات قضائية',
  office_expense: 'مصروفات إدارية'
};

export const PAYMENT_METHODS: readonly string[] = SYSTEM_DEFAULTS.paymentMethods;

export interface AccountEntry {
  id: string;
  entryNumber: string;
  entryType: AccountEntryType;
  title: string;
  amount: number;
  entryDate: string;
  paymentMethod: string;
  clientId: string | null;
  clientName?: string;
  caseId: string | null;
  caseNumber?: string;
  caseTitle?: string;
  notes: string;
  createdAt: string;
}

export interface AccountsSummary {
  totalFeesAgreed: number;
  totalCollected: number;
  remainingFees: number;
  totalCaseExpenses: number;
  totalOfficeExpenses: number;
  totalExpenses: number;
  netBalance: number;
}

export interface AccountsListResponse {
  summary: AccountsSummary;
  entries: AccountEntry[];
}

export interface CaseTimelineEntry {
  id: string;
  caseId: string;
  eventType: TimelineEventType;
  title: string;
  description: string;
  authorName: string;
  eventDate: string;
}

export interface Hearing {
  id: string;
  caseId: string;
  caseNumber?: string;
  caseTitle?: string;
  court: string;
  sessionDateTime: string;
  outcome: string;
  nextSessionDate: string;
  notes: string;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  assigneeId: string | null;
  assigneeName: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  caseId: string | null;
  caseNumber?: string;
  caseTitle?: string;
  notes: string;
  createdAt: string;
  isOverdue?: boolean;
}

export interface ArchiveCabinet {
  id: string;
  code: string;
  name: string;
  location: string;
  description: string;
  createdAt: string;
  drawersCount?: number;
  foldersCount?: number;
}

export interface ArchiveDrawer {
  id: string;
  cabinetId: string;
  cabinetName?: string;
  cabinetCode?: string;
  code: string;
  name: string;
  capacity: number;
  description: string;
  createdAt: string;
  foldersCount?: number;
  documentsCount?: number;
}

export interface ArchiveFolder {
  id: string;
  drawerId: string;
  drawerName?: string;
  cabinetId?: string;
  cabinetName?: string;
  folderCode: string;
  title: string;
  clientId: string | null;
  clientName?: string;
  caseId: string | null;
  caseNumber?: string;
  caseTitle?: string;
  notes: string;
  createdAt: string;
  documentsCount?: number;
}

export interface ArchiveDocument {
  id: string;
  title: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  docCategory: string;
  caseId: string | null;
  caseNumber?: string;
  caseTitle?: string;
  clientId: string | null;
  clientName?: string;
  folderId: string | null;
  folderTitle?: string;
  folderCode?: string;
  drawerId: string | null;
  drawerName?: string;
  cabinetName?: string;
  addedAt: string;
  uploadedBy: string;
  demoSummary: string;
  isDemoOnly: boolean;
}

export interface CaseDetailData {
  legalCase: LegalCase;
  client: Client | null;
  timeline: CaseTimelineEntry[];
  hearings: Hearing[];
  tasks: TaskItem[];
  documents: ArchiveDocument[];
  folders: ArchiveFolder[];
}

export interface DashboardSummary {
  stats: {
    openCases: number;
    closedCases: number;
    pendingCases: number;
    totalClients: number;
    upcomingHearingsCount: number;
    overdueTasksCount: number;
    totalDocuments: number;
    activePoasCount?: number;
    pendingAdminWorksCount?: number;
  };
  upcomingHearings: Hearing[];
  overdueTasks: TaskItem[];
  recentDocuments: ArchiveDocument[];
  activeCases: LegalCase[];
}

export interface ArchiveHierarchy {
  cabinets: ArchiveCabinet[];
  drawers: ArchiveDrawer[];
  folders: ArchiveFolder[];
}

export interface GlobalSearchResults {
  query: string;
  clients: Client[];
  cases: LegalCase[];
  documents: ArchiveDocument[];
  poas?: PowerOfAttorney[];
  adminWorks?: AdminWork[];
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export type LookupTermCategory =
  | 'case_types'
  | 'litigation_degrees'
  | 'poa_types'
  | 'admin_work_types'
  | 'doc_categories'
  | 'payment_methods';

export const LOOKUP_TERM_CATEGORIES: readonly LookupTermCategory[] = [
  'case_types',
  'litigation_degrees',
  'poa_types',
  'admin_work_types',
  'doc_categories',
  'payment_methods'
] as const;

export const LOOKUP_TERM_CATEGORY_LABELS: Record<LookupTermCategory, string> = {
  case_types: 'أنواع القضايا',
  litigation_degrees: 'درجات التقاضي ومواعيد الطعن',
  poa_types: 'أنواع التوكيلات',
  admin_work_types: 'أنواع الأعمال الإدارية',
  doc_categories: 'تصنيفات المستندات والأرشيف',
  payment_methods: 'طرق الدفع بالحسابات'
};

export interface LookupTerm {
  id: string;
  category: LookupTermCategory;
  label: string;
  appealDays: number | null;
  sortOrder: number;
  isSystem: boolean;
  createdAt: string;
}

export interface LookupTermsMap {
  caseTypes: string[];
  litigationDegrees: string[];
  appealDaysByDegree: Record<string, number>;
  poaTypes: string[];
  adminWorkTypes: string[];
  docCategories: string[];
  paymentMethods: string[];
  items: LookupTerm[];
}

export const DEFAULT_LOOKUP_TERMS: LookupTermsMap = {
  caseTypes: [...CASE_TYPES],
  litigationDegrees: [...LITIGATION_DEGREES],
  appealDaysByDegree: { ...APPEAL_DEFAULT_DAYS },
  poaTypes: [...POA_TYPES],
  adminWorkTypes: [...ADMIN_WORK_TYPES],
  docCategories: [...DOC_CATEGORIES],
  paymentMethods: [...PAYMENT_METHODS],
  items: []
};

export interface BackupFileEntry {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  kind: 'auto' | 'manual';
}

export interface ClientFullReportData {
  client: Client;
  cases: LegalCase[];
  hearings: Hearing[];
  poas: PowerOfAttorney[];
  adminWorks: AdminWork[];
  accountEntries: AccountEntry[];
  accountsSummary: AccountsSummary;
  documents: ArchiveDocument[];
  generatedAt: string;
}

export interface OverviewClientReportRow extends Client {
  poasCount: number;
  totalFeesAgreed: number;
  totalCollected: number;
  remainingFees: number;
}

export interface OfficeOverviewReportData {
  generatedAt: string;
  stats: {
    totalClients: number;
    totalCases: number;
    openCases: number;
    pendingCases: number;
    closedCases: number;
    totalPoas: number;
    totalAdminWorks: number;
    totalDocuments: number;
    totalFeesAgreed: number;
    totalCollected: number;
    remainingFees: number;
  };
  clients: OverviewClientReportRow[];
  cases: LegalCase[];
}
