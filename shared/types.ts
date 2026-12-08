export type UserRole = 'admin' | 'lawyer' | 'archivist' | 'maintenance';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدير',
  lawyer: 'محامٍ',
  archivist: 'موظف أرشيف',
  maintenance: 'صيانة النظام'
};

export const LITIGATION_DEGREES = [
  'ابتدائي',
  'استئناف',
  'نقض',
  'إداري'
] as const;

export type LitigationDegree = (typeof LITIGATION_DEGREES)[number];

export const APPEAL_DEFAULT_DAYS: Record<string, number> = {
  ابتدائي: 40,
  استئناف: 60,
  إداري: 60,
  نقض: 0
};

export type CaseStatus = 'open' | 'pending' | 'closed';

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  open: 'مفتوحة',
  pending: 'معلقة',
  closed: 'مغلقة'
};

export const CASE_TYPES = [
  'تجاري',
  'عمالي',
  'عقاري',
  'أحوال شخصية',
  'مدني',
  'إداري',
  'جزائي'
] as const;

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

export const DOC_CATEGORIES = [
  'عقد واتفاقية',
  'وكالة قانونية',
  'لائحة دعوى',
  'مذكرة دفاع',
  'حكم قضائي',
  'محضر جلسة',
  'مستند هوية وإثبات',
  'مراسلة رسمية'
] as const;

export type TimelineEventType =
  | 'opened'
  | 'note'
  | 'status_change'
  | 'hearing'
  | 'document'
  | 'task';

export interface DemoUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  specialty: string;
  isActive: boolean;
  isHidden?: boolean;
  createdAt: string;
}

export const PRODUCT_NAME = 'سند سيستم (Sanad System)';
export const PRODUCT_SHORT_TITLE = 'سند سيستم | Sanad System';
export const PRODUCT_SUBTITLE = 'لإدارة مكاتب المحاماة والأرشفة الإلكترونية';
export const PRODUCT_FULL_TITLE = `${PRODUCT_NAME} - ${PRODUCT_SUBTITLE}`;
export const PRODUCT_VERSION = 'v1.0 Commercial';
export const DEVELOPER_CREDIT = 'تصميم وبرمجة: م. عبدالله علي محمد | للتواصل والدعم الفني: 01030318154';

export interface OfficeBranding {
  officeName: string;
  counselorName: string;
  subtitle: string;
  logoDataUrl: string;
  address: string;
  phone: string;
  isConfigured?: boolean;
  updatedAt: string;
}

export const DEFAULT_OFFICE_BRANDING: OfficeBranding = {
  officeName: 'مكتب المحاماة والاستشارات القانونية',
  counselorName: 'المستشار القانوني للمكتب',
  subtitle: 'للمحاماة والتحكيم والاستشارات القانونية',
  logoDataUrl: '',
  address: 'جمهورية مصر العربية',
  phone: '',
  isConfigured: false,
  updatedAt: ''
};

export type LicensePlan = 'TRIAL' | 'PRO';

export const TRIAL_PLAN_LIMITS = {
  cases: 10,
  clients: 10,
  poas: 10,
  adminWorks: 10,
  users: 1
} as const;

export const UPGRADE_CONTACT = {
  name: 'م. عبدالله علي محمد',
  phone: '01030318154'
} as const;

export function isTrialPlan(plan: string | null | undefined): boolean {
  return (plan ?? '').trim().toUpperCase() === 'TRIAL';
}

export type LicenseReason =
  | 'valid'
  | 'unlicensed'
  | 'expired'
  | 'invalid'
  | 'machine_mismatch';

export interface LicenseStatus {
  valid: boolean;
  reason: LicenseReason;
  machineId: string;
  expiresAt: string | null;
  plan: string | null;
  daysRemaining: number | null;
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

export const POA_TYPES = [
  'توكيل رسمي عام قضايا',
  'توكيل خاص',
  'توكيل تحكيم وتمثيل',
  'توكيل شركات وتأسيس',
  'توكيل إداري وجهات حكومية'
] as const;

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

export const ADMIN_WORK_TYPES = [
  'مأمورية محكمة',
  'شهر عقاري وتوثيق',
  'إعلانات ومحضرين',
  'سجل تجاري وهيئات',
  'ضرائب وتأمينات',
  'تصاريح ومراسلات',
  'شؤون إدارية'
] as const;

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

export const PAYMENT_METHODS = [
  'نقدي',
  'تحويل بنكي',
  'شيك',
  'دفع إلكتروني'
] as const;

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
