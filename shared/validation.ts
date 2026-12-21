import {
  APP_THEMES,
  APPEAL_DEFAULT_DAYS,
  LOOKUP_TERM_CATEGORIES,
  type AccountEntryType,
  type AdminWorkStatus,
  type AppThemeId,
  type CaseStatus,
  type LookupTermCategory,
  type PoaStatus,
  type TaskPriority,
  type TaskStatus,
  type UserPermissions,
  type UserRole,
  type ValidationResult
} from './types.ts';

function isEmpty(value: unknown): boolean {
  return typeof value !== 'string' || value.trim().length === 0;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[\s\-+()]/g, '');
  return /^\d{7,15}$/.test(digits);
}

function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateStr.trim())) {
    return false;
  }
  const timestamp = Date.parse(dateStr);
  return !Number.isNaN(timestamp);
}

export interface ClientInput {
  name: string;
  fileNumber: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
  createdAt?: string;
}

export function validateClientInput(input: ClientInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.name)) {
    errors.name = 'اسم العميل مطلوب';
  }
  if (isEmpty(input.fileNumber)) {
    errors.fileNumber = 'رقم الملف مطلوب';
  }
  if (isEmpty(input.phone)) {
    errors.phone = 'رقم الهاتف مطلوب';
  } else if (!isValidPhone(input.phone)) {
    errors.phone = 'صيغة رقم الهاتف غير صالحة (7 إلى 15 رقمًا)';
  }
  if (input.email && !isEmpty(input.email) && !isValidEmail(input.email)) {
    errors.email = 'صيغة البريد الإلكتروني غير صالحة';
  }
  if (input.createdAt && !isEmpty(input.createdAt) && !isValidIsoDate(input.createdAt)) {
    errors.createdAt = 'تاريخ الإنشاء غير صالح';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface CaseInput {
  paperFileNumber?: string;
  caseNumber: string;
  title: string;
  clientId: string;
  caseType: string;
  litigationDegree?: string;
  court: string;
  circuit?: string;
  opponent: string;
  assignedLawyerName: string;
  status: CaseStatus;
  openedAt: string;
  nextHearingDate?: string;
  judgmentDate?: string;
  appealDeadline?: string;
  physicalArchiveLocation?: string;
  notes?: string;
}

export function validateCaseInput(input: CaseInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.caseNumber)) {
    errors.caseNumber = 'رقم القضية مطلوب';
  }
  if (isEmpty(input.title)) {
    errors.title = 'عنوان القضية مطلوب';
  }
  if (isEmpty(input.clientId)) {
    errors.clientId = 'يجب اختيار العميل المرتبط بالقضية';
  }
  if (isEmpty(input.caseType)) {
    errors.caseType = 'نوع القضية مطلوب';
  }
  if (isEmpty(input.court)) {
    errors.court = 'اسم المحكمة مطلوب';
  }
  if (isEmpty(input.opponent)) {
    errors.opponent = 'اسم الخصم مطلوب';
  }
  if (isEmpty(input.assignedLawyerName)) {
    errors.assignedLawyerName = 'المحامي المسؤول مطلوب';
  }
  if (!['open', 'pending', 'closed'].includes(input.status)) {
    errors.status = 'حالة القضية غير صالحة';
  }
  if (isEmpty(input.openedAt) || !isValidIsoDate(input.openedAt)) {
    errors.openedAt = 'تاريخ فتح القضية مطلوب وبصيغة صحيحة';
  }
  if (input.nextHearingDate && !isEmpty(input.nextHearingDate) && !isValidIsoDate(input.nextHearingDate)) {
    errors.nextHearingDate = 'تاريخ الموعد القادم غير صالح';
  }
  if (input.judgmentDate && !isEmpty(input.judgmentDate) && !isValidIsoDate(input.judgmentDate)) {
    errors.judgmentDate = 'تاريخ صدور الحكم غير صالح';
  }
  if (input.appealDeadline && !isEmpty(input.appealDeadline) && !isValidIsoDate(input.appealDeadline)) {
    errors.appealDeadline = 'تاريخ ميعاد الطعن غير صالح';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function computeDefaultAppealDeadline(
  litigationDegree: string,
  judgmentDate: string,
  appealDaysByDegree?: Record<string, number>
): string {
  if (!judgmentDate || !isValidIsoDate(judgmentDate)) {
    return '';
  }
  const days = appealDaysByDegree?.[litigationDegree] ?? APPEAL_DEFAULT_DAYS[litigationDegree] ?? 40;
  if (days <= 0) {
    return '';
  }
  const base = new Date(`${judgmentDate.slice(0, 10)}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export interface AppealAlertInfo {
  daysRemaining: number;
  urgency: 'expired' | 'critical' | 'warning' | 'normal';
  label: string;
}

export function evaluateAppealDeadline(
  appealDeadline: string,
  referenceDate: Date = new Date()
): AppealAlertInfo | null {
  if (!appealDeadline || !isValidIsoDate(appealDeadline)) {
    return null;
  }
  const todayStr = referenceDate.toISOString().slice(0, 10);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const deadlineMs = Date.parse(`${appealDeadline.slice(0, 10)}T00:00:00Z`);
  const daysRemaining = Math.round((deadlineMs - todayMs) / 86400000);

  if (daysRemaining < 0) {
    return {
      daysRemaining,
      urgency: 'expired',
      label: `انتهى ميعاد الطعن منذ ${Math.abs(daysRemaining)} يوم`
    };
  }
  if (daysRemaining === 0) {
    return {
      daysRemaining: 0,
      urgency: 'critical',
      label: 'اليوم آخر موعد للطعن!'
    };
  }
  if (daysRemaining <= 7) {
    return {
      daysRemaining,
      urgency: 'critical',
      label: `تنبيه عاجل: باقي ${daysRemaining} يوم للطعن`
    };
  }
  if (daysRemaining <= 15) {
    return {
      daysRemaining,
      urgency: 'warning',
      label: `تنبيه: باقي ${daysRemaining} يوم للطعن`
    };
  }
  return {
    daysRemaining,
    urgency: 'normal',
    label: `ميعاد الطعن: ${appealDeadline.slice(0, 10)} (متبقي ${daysRemaining} يوم)`
  };
}

export interface OfficeBrandingInput {
  officeName: string;
  counselorName: string;
  subtitle?: string;
  logoDataUrl?: string;
  address?: string;
  phone?: string;
  themeId?: AppThemeId;
}

export function validateOfficeBrandingInput(input: OfficeBrandingInput): ValidationResult {
  const errors: Record<string, string> = {};
  if (isEmpty(input.officeName)) {
    errors.officeName = 'اسم المكتب مطلوب';
  }
  if (isEmpty(input.counselorName)) {
    errors.counselorName = 'اسم المستشار مطلوب';
  }
  if (input.logoDataUrl && !isEmpty(input.logoDataUrl)) {
    const trimmed = input.logoDataUrl.trim();
    if (!trimmed.startsWith('data:image/')) {
      errors.logoDataUrl = 'صيغة صورة الشعار غير صالحة';
    } else if (trimmed.length > 900_000) {
      errors.logoDataUrl = 'حجم صورة الشعار كبير جدًا (الحد الأقصى ~650 ك.ب)';
    }
  }
  if (input.themeId !== undefined && input.themeId !== null) {
    const allowedThemes = APP_THEMES.map((t) => t.id);
    if (!allowedThemes.includes(input.themeId)) {
      errors.themeId = 'الثيم المختار غير صالح';
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export interface FirstTimeSetupInput extends OfficeBrandingInput {
  adminFullName?: string;
  adminUsername: string;
  adminPassword: string;
  adminEmail?: string;
}

export function validateFirstTimeSetupInput(input: FirstTimeSetupInput): ValidationResult {
  const brandingCheck = validateOfficeBrandingInput({
    officeName: input.officeName,
    counselorName: input.counselorName || input.adminFullName || input.officeName,
    subtitle: input.subtitle,
    logoDataUrl: input.logoDataUrl,
    address: input.address,
    phone: input.phone
  });
  const errors: Record<string, string> = { ...brandingCheck.errors };

  if (isEmpty(input.adminUsername) || !/^[a-zA-Z0-9._-]{3,40}$/.test(input.adminUsername.trim())) {
    errors.adminUsername = 'اسم المستخدم مطلوب (3 أحرف إنجليزية أو أرقام على الأقل)';
  }
  if (isEmpty(input.adminPassword) || input.adminPassword.length < 6) {
    errors.adminPassword = 'كلمة المرور مطلوبة (6 أحرف على الأقل)';
  }
  if (input.adminEmail && !isEmpty(input.adminEmail) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.adminEmail.trim())) {
    errors.adminEmail = 'صيغة البريد الإلكتروني غير صالحة';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface HearingInput {
  caseId: string;
  court: string;
  sessionDateTime: string;
  outcome?: string;
  nextSessionDate?: string;
  notes?: string;
}

export function validateHearingInput(input: HearingInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.caseId)) {
    errors.caseId = 'يجب تحديد القضية المرتبطة بالجلسة';
  }
  if (isEmpty(input.court)) {
    errors.court = 'اسم المحكمة مطلوب';
  }
  if (isEmpty(input.sessionDateTime) || !isValidIsoDate(input.sessionDateTime)) {
    errors.sessionDateTime = 'تاريخ ووقت الجلسة مطلوب وبصيغة صحيحة';
  }
  if (input.nextSessionDate && !isEmpty(input.nextSessionDate) && !isValidIsoDate(input.nextSessionDate)) {
    errors.nextSessionDate = 'تاريخ الجلسة القادمة غير صالح';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface TaskInput {
  title: string;
  assigneeName: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  caseId?: string | null;
  notes?: string;
}

export function validateTaskInput(input: TaskInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.title)) {
    errors.title = 'عنوان المهمة مطلوب';
  }
  if (isEmpty(input.assigneeName)) {
    errors.assigneeName = 'اسم المسؤول عن المهمة مطلوب';
  }
  if (isEmpty(input.dueDate) || !isValidIsoDate(input.dueDate)) {
    errors.dueDate = 'تاريخ الاستحقاق مطلوب وبصيغة صحيحة';
  }
  if (!['high', 'medium', 'low'].includes(input.priority)) {
    errors.priority = 'مستوى الأولوية غير صالح';
  }
  if (!['todo', 'in_progress', 'done'].includes(input.status)) {
    errors.status = 'حالة المهمة غير صالحة';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface DocumentInput {
  title: string;
  fileName: string;
  fileType: string;
  docCategory: string;
  caseId?: string | null;
  clientId?: string | null;
  folderId?: string | null;
  drawerId?: string | null;
  addedAt?: string;
  uploadedBy?: string;
}

export function validateDocumentInput(input: DocumentInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.title)) {
    errors.title = 'عنوان المستند مطلوب';
  }
  if (isEmpty(input.fileName)) {
    errors.fileName = 'اسم الملف مطلوب';
  }
  if (isEmpty(input.fileType)) {
    errors.fileType = 'نوع الملف مطلوب';
  }
  if (isEmpty(input.docCategory)) {
    errors.docCategory = 'تصنيف المستند مطلوب';
  }
  if (input.addedAt && !isEmpty(input.addedAt) && !isValidIsoDate(input.addedAt)) {
    errors.addedAt = 'تاريخ الإضافة غير صالح';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface CabinetInput {
  code: string;
  name: string;
  location: string;
  description?: string;
}

export function validateCabinetInput(input: CabinetInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.code)) {
    errors.code = 'رمز الخزانة مطلوب';
  }
  if (isEmpty(input.name)) {
    errors.name = 'اسم الخزانة مطلوب';
  }
  if (isEmpty(input.location)) {
    errors.location = 'موقع الخزانة مطلوب';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface DrawerInput {
  cabinetId: string;
  code: string;
  name: string;
  capacity?: number;
  description?: string;
}

export function validateDrawerInput(input: DrawerInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.cabinetId)) {
    errors.cabinetId = 'يجب اختيار الخزانة الأب';
  }
  if (isEmpty(input.code)) {
    errors.code = 'رمز الدرج مطلوب';
  }
  if (isEmpty(input.name)) {
    errors.name = 'اسم الدرج مطلوب';
  }
  if (input.capacity !== undefined && (Number.isNaN(input.capacity) || input.capacity < 1)) {
    errors.capacity = 'السعة يجب أن تكون رقمًا أكبر من صفر';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface FolderInput {
  drawerId: string;
  folderCode: string;
  title: string;
  clientId?: string | null;
  caseId?: string | null;
  notes?: string;
}

export function validateFolderInput(input: FolderInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.drawerId)) {
    errors.drawerId = 'يجب اختيار الدرج';
  }
  if (isEmpty(input.folderCode)) {
    errors.folderCode = 'رقم الملف الأرشيفي مطلوب';
  }
  if (isEmpty(input.title)) {
    errors.title = 'عنوان الملف مطلوب';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface DemoUserInput {
  username?: string;
  password?: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  specialty?: string;
  permissions?: Partial<UserPermissions>;
}

export function validateDemoUserInput(
  input: DemoUserInput,
  options?: { requireCredentials?: boolean; requirePassword?: boolean }
): ValidationResult {
  const errors: Record<string, string> = {};

  if (options?.requireCredentials) {
    if (isEmpty(input.username) || (input.username?.trim().length ?? 0) < 3) {
      errors.username = 'اسم المستخدم مطلوب (3 أحرف على الأقل)';
    } else if (/\s/.test(input.username!.trim())) {
      errors.username = 'اسم المستخدم لا يجب أن يحتوي على مسافات';
    }
  } else if (input.username && !isEmpty(input.username) && /\s/.test(input.username.trim())) {
    errors.username = 'اسم المستخدم لا يجب أن يحتوي على مسافات';
  }

  if (options?.requirePassword) {
    if (isEmpty(input.password) || (input.password?.length ?? 0) < 6) {
      errors.password = 'كلمة المرور مطلوبة (6 أحرف على الأقل)';
    }
  } else if (input.password && input.password.length > 0 && input.password.length < 6) {
    errors.password = 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
  }

  if (isEmpty(input.fullName)) {
    errors.fullName = 'الاسم الكامل للمستخدم مطلوب';
  }
  if (isEmpty(input.email) || !isValidEmail(input.email)) {
    errors.email = 'البريد الإلكتروني مطلوب وبصيغة صحيحة';
  }
  if (input.phone && !isEmpty(input.phone) && !isValidPhone(input.phone)) {
    errors.phone = 'صيغة رقم الهاتف غير صالحة';
  }
  if (!['admin', 'lawyer', 'archivist'].includes(input.role)) {
    errors.role = 'الدور الوظيفي غير صالح';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface LoginInput {
  username: string;
  password: string;
}

export function validateLoginInput(input: LoginInput): ValidationResult {
  const errors: Record<string, string> = {};
  if (isEmpty(input.username)) {
    errors.username = 'اسم المستخدم مطلوب';
  }
  if (isEmpty(input.password)) {
    errors.password = 'كلمة المرور مطلوبة';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export interface PoaInput {
  paperFileNumber?: string;
  poaNumber: string;
  poaType: string;
  clientId?: string | null;
  clientName?: string;
  attorneyName: string;
  notaryOffice: string;
  issueDate: string;
  expiryDate?: string;
  status: PoaStatus;
  caseId?: string | null;
  physicalArchiveLocation?: string;
  electronicDocRef?: string;
  notes?: string;
}

export function validatePoaInput(input: PoaInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.poaNumber)) {
    errors.poaNumber = 'رقم التوكيل مطلوب';
  }
  if (isEmpty(input.poaType)) {
    errors.poaType = 'نوع التوكيل مطلوب';
  }
  if (isEmpty(input.clientId) && isEmpty(input.clientName)) {
    errors.clientName = 'اسم الموكل أو العميل مطلوب';
  }
  if (isEmpty(input.attorneyName)) {
    errors.attorneyName = 'اسم المحامي الوكيل مطلوب';
  }
  if (isEmpty(input.notaryOffice)) {
    errors.notaryOffice = 'مكتب التوثيق / الشهر العقاري مطلوب';
  }
  if (isEmpty(input.issueDate) || !isValidIsoDate(input.issueDate)) {
    errors.issueDate = 'تاريخ تحرير التوكيل مطلوب وبصيغة صحيحة';
  }
  if (input.expiryDate && !isEmpty(input.expiryDate) && !isValidIsoDate(input.expiryDate)) {
    errors.expiryDate = 'تاريخ الانتهاء غير صالح';
  }
  if (!['active', 'expired', 'revoked'].includes(input.status)) {
    errors.status = 'حالة التوكيل غير صالحة';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface AdminWorkInput {
  paperFileNumber?: string;
  workNumber: string;
  title: string;
  workType: string;
  authority: string;
  assignedTo: string;
  clientId?: string | null;
  caseId?: string | null;
  workDate: string;
  dueDate?: string;
  status: AdminWorkStatus;
  physicalArchiveLocation?: string;
  electronicDocRef?: string;
  notes?: string;
}

export function validateAdminWorkInput(input: AdminWorkInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.workNumber)) {
    errors.workNumber = 'رقم العمل الإداري مطلوب';
  }
  if (isEmpty(input.title)) {
    errors.title = 'موضوع العمل الإداري مطلوب';
  }
  if (isEmpty(input.workType)) {
    errors.workType = 'نوع العمل الإداري مطلوب';
  }
  if (isEmpty(input.authority)) {
    errors.authority = 'الجهة المعنية مطلوبة';
  }
  if (isEmpty(input.assignedTo)) {
    errors.assignedTo = 'المكلف بالتنفيذ مطلوب';
  }
  if (isEmpty(input.workDate) || !isValidIsoDate(input.workDate)) {
    errors.workDate = 'تاريخ العمل الإداري مطلوب وبصيغة صحيحة';
  }
  if (input.dueDate && !isEmpty(input.dueDate) && !isValidIsoDate(input.dueDate)) {
    errors.dueDate = 'تاريخ الإنجاز المستهدف غير صالح';
  }
  if (!['pending', 'in_progress', 'completed'].includes(input.status)) {
    errors.status = 'حالة العمل الإداري غير صالحة';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export interface AccountEntryInput {
  entryNumber: string;
  entryType: AccountEntryType;
  title: string;
  amount: number;
  entryDate: string;
  paymentMethod?: string;
  clientId?: string | null;
  caseId?: string | null;
  notes?: string;
}

export function validateAccountEntryInput(input: AccountEntryInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (isEmpty(input.entryNumber)) {
    errors.entryNumber = 'رقم القيد / السند مطلوب';
  }
  if (!['fee_agreement', 'payment_received', 'case_expense', 'office_expense'].includes(input.entryType)) {
    errors.entryType = 'نوع القيد المالي غير صالح';
  }
  if (isEmpty(input.title)) {
    errors.title = 'البيان أو الوصف مطلوب';
  }
  if (typeof input.amount !== 'number' || Number.isNaN(input.amount) || input.amount <= 0) {
    errors.amount = 'المبلغ يجب أن يكون رقمًا أكبر من صفر';
  }
  if (isEmpty(input.entryDate) || !isValidIsoDate(input.entryDate)) {
    errors.entryDate = 'تاريخ القيد مطلوب وبصيغة صحيحة';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function isTaskOverdue(status: TaskStatus, dueDate: string, referenceDate: Date = new Date()): boolean {
  if (status === 'done' || !dueDate) {
    return false;
  }
  const todayStr = referenceDate.toISOString().slice(0, 10);
  return dueDate.slice(0, 10) < todayStr;
}

export interface LookupTermInput {
  category: string;
  label: string;
  appealDays?: number | null;
  sortOrder?: number;
}

export function validateLookupTermInput(input: LookupTermInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!LOOKUP_TERM_CATEGORIES.includes(input.category as LookupTermCategory)) {
    errors.category = 'تصنيف المصطلح غير صالح';
  }
  if (isEmpty(input.label)) {
    errors.label = 'نص المصطلح مطلوب';
  } else if (input.label.trim().length > 120) {
    errors.label = 'نص المصطلح يجب ألا يتجاوز 120 حرفًا';
  }
  if (
    input.category === 'litigation_degrees' &&
    input.appealDays !== undefined &&
    input.appealDays !== null &&
    (typeof input.appealDays !== 'number' || !Number.isInteger(input.appealDays) || input.appealDays < 0 || input.appealDays > 3650)
  ) {
    errors.appealDays = 'عدد أيام الطعن يجب أن يكون رقمًا صحيحًا بين 0 و 3650';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
