import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SystemCoreDefaults } from '../shared/system-defaults.ts';
import { APP_THEMES } from '../shared/types.ts';
import { verifyLicenseKey } from '../server/src/db/license.ts';

const START_MARKER = '/* SANAD_DEFAULTS_START */';
const END_MARKER = '/* SANAD_DEFAULTS_END */';

const VENDOR_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAge1rw9WZlypGV9amMXfLfMeJHH2bADXAW1NukEuvEWc=
-----END PUBLIC KEY-----`;

export function resolveDefaultsFilePath(projectRoot: string): string {
  return path.join(projectRoot, 'shared', 'system-defaults.ts');
}

export function readSystemCoreDefaults(projectRoot: string): SystemCoreDefaults {
  const filePath = resolveDefaultsFilePath(projectRoot);
  if (!fs.existsSync(filePath)) {
    throw new Error('لم يتم العثور على ملف أساس النظام shared/system-defaults.ts');
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const startIdx = raw.indexOf(START_MARKER);
  const endIdx = raw.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error('صيغة ملف shared/system-defaults.ts غير متوافقة');
  }
  const jsonText = raw.slice(startIdx + START_MARKER.length, endIdx).trim();
  return JSON.parse(jsonText) as SystemCoreDefaults;
}

function cleanStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`قائمة ${label} يجب أن تكون مصفوفة`);
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of value) {
    const str = String(item ?? '').trim();
    if (!str || seen.has(str)) continue;
    seen.add(str);
    cleaned.push(str);
  }
  if (cleaned.length === 0) {
    throw new Error(`يجب الإبقاء على عنصر واحد على الأقل في قائمة ${label}`);
  }
  return cleaned;
}

export function validateSystemCoreDefaults(input: Partial<SystemCoreDefaults>): SystemCoreDefaults {
  const productName = String(input.productName ?? '').trim();
  const productShortTitle = String(input.productShortTitle ?? '').trim();
  const productSubtitle = String(input.productSubtitle ?? '').trim();
  const productVersion = String(input.productVersion ?? '').trim();
  const developerName = String(input.developerName ?? '').trim();
  const developerPhone = String(input.developerPhone ?? '').trim();
  const defaultThemeId = String(input.defaultThemeId ?? '').trim();
  const defaultOfficeName = String(input.defaultOfficeName ?? '').trim();
  const defaultCounselorName = String(input.defaultCounselorName ?? '').trim();
  const defaultOfficeSubtitle = String(input.defaultOfficeSubtitle ?? '').trim();
  const defaultOfficeAddress = String(input.defaultOfficeAddress ?? '').trim();

  if (!productName) throw new Error('اسم النظام الرئيسي مطلوب');
  if (!developerName) throw new Error('اسم المطور مطلوب');
  if (!APP_THEMES.some((t) => t.id === defaultThemeId)) {
    throw new Error('الثيم الافتراضي غير صالح');
  }

  const limits = input.trialLimits ?? { cases: 10, clients: 10, poas: 10, adminWorks: 10, users: 1 };
  const validatePositiveInt = (val: unknown, label: string) => {
    const n = Number(val);
    if (!Number.isInteger(n) || n < 1 || n > 100000) {
      throw new Error(`حد الباقة التجريبية (${label}) يجب أن يكون رقماً صحيحاً موجباً`);
    }
    return n;
  };

  const caseTypes = cleanStringArray(input.caseTypes, 'أنواع القضايا');
  const personalStatusCaseTypes = cleanStringArray(input.personalStatusCaseTypes, 'قضايا الأحوال الشخصية');
  const litigationDegrees = cleanStringArray(input.litigationDegrees, 'درجات التقاضي');
  const poaTypes = cleanStringArray(input.poaTypes, 'أنواع التوكيلات');
  const adminWorkTypes = cleanStringArray(input.adminWorkTypes, 'أنواع الأعمال الإدارية');
  const docCategories = cleanStringArray(input.docCategories, 'تصنيفات المستندات');
  const paymentMethods = cleanStringArray(input.paymentMethods, 'طرق الدفع');

  const rawAppealDays = input.appealDefaultDays && typeof input.appealDefaultDays === 'object' ? input.appealDefaultDays : {};
  const appealDefaultDays: Record<string, number> = {};
  for (const degree of litigationDegrees) {
    const raw = Number((rawAppealDays as Record<string, unknown>)[degree] ?? 40);
    appealDefaultDays[degree] = Number.isFinite(raw) && raw >= 0 && raw <= 3650 ? Math.round(raw) : 40;
  }

  return {
    productName,
    productShortTitle: productShortTitle || productName,
    productSubtitle,
    productVersion: productVersion || 'v1.0 Commercial',
    developerName,
    developerPhone,
    defaultThemeId,
    defaultOfficeName: defaultOfficeName || 'مكتب المحاماة والاستشارات القانونية',
    defaultCounselorName: defaultCounselorName || 'المستشار القانوني للمكتب',
    defaultOfficeSubtitle,
    defaultOfficeAddress,
    trialLimits: {
      cases: validatePositiveInt(limits.cases, 'القضايا'),
      clients: validatePositiveInt(limits.clients, 'العملاء'),
      poas: validatePositiveInt(limits.poas, 'التوكيلات'),
      adminWorks: validatePositiveInt(limits.adminWorks, 'الأعمال الإدارية'),
      users: validatePositiveInt(limits.users, 'المستخدمين')
    },
    caseTypes,
    personalStatusCaseTypes,
    litigationDegrees,
    appealDefaultDays,
    poaTypes,
    adminWorkTypes,
    docCategories,
    paymentMethods
  };
}

export function writeSystemCoreDefaults(
  projectRoot: string,
  nextInput: Partial<SystemCoreDefaults>
): SystemCoreDefaults {
  const validated = validateSystemCoreDefaults(nextInput);
  const filePath = resolveDefaultsFilePath(projectRoot);
  if (!fs.existsSync(filePath)) {
    throw new Error('لم يتم العثور على ملف shared/system-defaults.ts');
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const startIdx = raw.indexOf(START_MARKER);
  const endIdx = raw.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error('صيغة ملف shared/system-defaults.ts غير متوافقة');
  }
  const updated =
    raw.slice(0, startIdx + START_MARKER.length) +
    ' ' +
    JSON.stringify(validated, null, 2) +
    ' ' +
    raw.slice(endIdx);

  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, updated, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return validated;
}

export interface SerialInspectionResult {
  signatureValid: boolean;
  expired: boolean;
  machineId: string | null;
  plan: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  daysRemaining: number | null;
  maxUsers?: number | null;
  maxDesktopDevices?: number | null;
  maxMobileDevices?: number | null;
  maxOfflineDays?: number | null;
  onlineCheckUrl?: string | null;
  subscriberId?: string | null;
  error?: string;
}

export function inspectSerialKey(rawKey: string): SerialInspectionResult {
  const cleaned = (rawKey || '').replace(/\s+/g, '');
  if (!cleaned) {
    return {
      signatureValid: false,
      expired: false,
      machineId: null,
      plan: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      error: 'يرجى إدخال مفتاح السيريال للفحص'
    };
  }
  const parts = cleaned.split('.');
  if (parts.length !== 3 || parts[0] !== 'ELG1') {
    return {
      signatureValid: false,
      expired: false,
      machineId: null,
      plan: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      error: 'تنسيق السيريال غير صحيح (يجب أن يبدأ بـ ELG1.)'
    };
  }

  try {
    const [, payloadB64, sigB64] = parts;
    const publicKey = process.env.LAW_OFFICE_PUBLIC_KEY?.trim() || VENDOR_PUBLIC_KEY_PEM;
    const valid = crypto.verify(null, Buffer.from(payloadB64, 'utf8'), publicKey, Buffer.from(sigB64, 'base64url'));
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      m?: string;
      e?: string;
      p?: string;
      i?: string;
      mu?: number;
      md?: number;
      mm?: number;
      od?: number;
      cu?: string;
      sid?: string;
    };

    const expiresAt = parsed.e ?? null;
    let daysRemaining: number | null = null;
    let expired = false;
    if (expiresAt && expiresAt !== '9999-12-31') {
      const todayMs = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
      const expMs = Date.parse(`${expiresAt}T00:00:00Z`);
      if (!Number.isNaN(expMs)) {
        daysRemaining = Math.round((expMs - todayMs) / 86400000);
        expired = daysRemaining < 0;
      }
    }

    return {
      signatureValid: valid,
      expired,
      machineId: parsed.m ?? null,
      plan: parsed.p ?? 'PRO',
      issuedAt: parsed.i ?? null,
      expiresAt,
      daysRemaining,
      maxUsers: typeof parsed.mu === 'number' ? parsed.mu : null,
      maxDesktopDevices: typeof parsed.md === 'number' ? parsed.md : null,
      maxMobileDevices: typeof parsed.mm === 'number' ? parsed.mm : null,
      maxOfflineDays: typeof parsed.od === 'number' ? parsed.od : null,
      onlineCheckUrl: typeof parsed.cu === 'string' && parsed.cu.trim() ? parsed.cu.trim() : null,
      subscriberId: typeof parsed.sid === 'string' && parsed.sid.trim() ? parsed.sid.trim() : null,
      error: valid ? undefined : 'التوقيع الرقمي للمفتاح غير صالح أو تم التعديل عليه'
    };
  } catch {
    return {
      signatureValid: false,
      expired: false,
      machineId: null,
      plan: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      error: 'تعذر قراءة محتوى مفتاح السيريال'
    };
  }
}

export function activateLocalClientDatabase(
  projectRoot: string | null,
  serialKey: string,
  baseDir?: string | null
): { activatedPath: string; plan: string | null; expiresAt: string | null } {
  const status = verifyLicenseKey(serialKey);
  if (!status.valid) {
    throw new Error(
      status.reason === 'machine_mismatch'
        ? `المفتاح مرتبط بجهاز آخر ولا يطابق كود هذا الجهاز (${status.machineId})`
        : status.reason === 'expired'
          ? `المفتاح منتهي الصلاحية (${status.expiresAt})`
          : 'مفتاح السيريال غير صالح للتفعيل المحلي'
    );
  }

  const candidates: string[] = [];
  if (projectRoot) {
    candidates.push(path.join(projectRoot, 'release', 'SanadSystem-Client', 'data', 'sanad.sqlite'));
    candidates.push(path.join(projectRoot, 'data', 'law-office.sqlite'));
  }
  if (baseDir) {
    candidates.push(path.resolve(baseDir, '..', 'SanadSystem-Client', 'data', 'sanad.sqlite'));
    candidates.push(path.resolve(baseDir, 'SanadSystem-Client', 'data', 'sanad.sqlite'));
  }
  const existingPath = candidates.find((p) => fs.existsSync(p));
  if (!existingPath) {
    throw new Error('لم يتم العثور على قاعدة بيانات عميل محلية لتفعيلها مباشرة');
  }

  const cleanedKey = serialKey.replace(/\s+/g, '');
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const clientDb = new DatabaseSync(existingPath);
  try {
    clientDb.exec('PRAGMA busy_timeout = 3000;');
    clientDb.exec(
      `CREATE TABLE IF NOT EXISTS system_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`
    );

    const updateRes = clientDb
      .prepare("UPDATE office_settings SET license_key = ?, updated_at = ? WHERE id = 'default'")
      .run(cleanedKey, today);
    if ((updateRes.changes ?? 0) === 0) {
      clientDb
        .prepare("INSERT OR REPLACE INTO office_settings (id, license_key, updated_at) VALUES ('default', ?, ?)")
        .run(cleanedKey, today);
    }

    clientDb.prepare("DELETE FROM system_meta WHERE key = 'license_lease_token'").run();
    clientDb
      .prepare(
        "INSERT INTO system_meta (key, value) VALUES ('license_activated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(nowIso);

    const existingHwmRow = clientDb
      .prepare("SELECT value FROM system_meta WHERE key = 'license_clock_hwm'")
      .get() as { value?: string } | undefined;
    const existingHwmMs = existingHwmRow?.value ? Date.parse(existingHwmRow.value) : Number.NaN;
    const nextHwmIso =
      !Number.isNaN(existingHwmMs) && existingHwmMs > Date.parse(nowIso) ? existingHwmRow!.value! : nowIso;
    clientDb
      .prepare(
        "INSERT INTO system_meta (key, value) VALUES ('license_clock_hwm', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(nextHwmIso);
  } finally {
    clientDb.close();
  }

  return {
    activatedPath: existingPath,
    plan: status.plan,
    expiresAt: status.expiresAt
  };
}
