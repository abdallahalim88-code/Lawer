import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  APP_THEMES,
  DEFAULT_OFFICE_BRANDING,
  normalizeThemeId,
  type DbHealthReport,
  type DemoUser,
  type LicenseStatus,
  type OfficeBranding
} from '../../../shared/types.ts';
import {
  validateFirstTimeSetupInput,
  validateOfficeBrandingInput,
  type FirstTimeSetupInput,
  type OfficeBrandingInput
} from '../../../shared/validation.ts';
import { hashPassword } from '../db/auth.ts';
import {
  signClockHwm,
  verifyClockHwm,
  verifyLeaseToken,
  verifyLicenseKey
} from '../db/license.ts';
import { ensureDefaultOfficeSettings, ensureHiddenMaintenanceUser } from '../db/seed.ts';
import { AppError, todayIsoDate } from './helpers.ts';
import { ensureDefaultLookupTerms } from './termsRepo.ts';
import { UsersRepository } from './usersRepo.ts';

interface SettingsRow {
  id: string;
  office_name: string;
  counselor_name: string;
  subtitle: string;
  logo_data_url: string;
  address: string;
  phone: string;
  license_key: string;
  theme_id?: string;
  is_configured?: number;
  updated_at: string;
}

function mapBrandingRow(row: SettingsRow | undefined): OfficeBranding {
  if (!row) return { ...DEFAULT_OFFICE_BRANDING, updatedAt: todayIsoDate() };
  return {
    officeName: row.office_name || DEFAULT_OFFICE_BRANDING.officeName,
    counselorName: row.counselor_name || DEFAULT_OFFICE_BRANDING.counselorName,
    subtitle: row.subtitle ?? DEFAULT_OFFICE_BRANDING.subtitle,
    logoDataUrl: row.logo_data_url ?? '',
    address: row.address ?? '',
    phone: row.phone ?? '',
    themeId: normalizeThemeId(row.theme_id),
    isConfigured: row.is_configured === 1,
    updatedAt: row.updated_at || todayIsoDate()
  };
}

export class SettingsRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  getBranding(): OfficeBranding {
    const row = this.db
      .prepare("SELECT * FROM office_settings WHERE id = 'default'")
      .get() as unknown as SettingsRow | undefined;
    return mapBrandingRow(row);
  }

  updateBranding(input: OfficeBrandingInput): OfficeBranding {
    const validation = validateOfficeBrandingInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات هوية المكتب المدخلة', 400, validation.errors);
    }

    ensureDefaultOfficeSettings(this.db);
    const current = this.getBranding();
    const nextThemeId =
      input.themeId !== undefined && input.themeId !== null
        ? normalizeThemeId(input.themeId)
        : normalizeThemeId(current.themeId);
    const updatedAt = todayIsoDate();

    this.db
      .prepare(
        `UPDATE office_settings
         SET office_name = ?, counselor_name = ?, subtitle = ?, logo_data_url = ?, address = ?, phone = ?, theme_id = ?, is_configured = 1, updated_at = ?
         WHERE id = 'default'`
      )
      .run(
        input.officeName.trim(),
        input.counselorName.trim(),
        input.subtitle?.trim() ?? '',
        input.logoDataUrl?.trim() ?? '',
        input.address?.trim() ?? '',
        input.phone?.trim() ?? '',
        nextThemeId,
        updatedAt
      );

    return this.getBranding();
  }

  updateTheme(themeId: string): OfficeBranding {
    const cleaned = (themeId || '').trim();
    const matched = APP_THEMES.find((t) => t.id === cleaned);
    if (!matched) {
      throw new AppError('الثيم المختار غير صالح', 400, { themeId: 'يرجى اختيار ثيم صالح' });
    }
    ensureDefaultOfficeSettings(this.db);
    this.db
      .prepare("UPDATE office_settings SET theme_id = ?, updated_at = ? WHERE id = 'default'")
      .run(matched.id, todayIsoDate());
    return this.getBranding();
  }

  completeInitialSetup(
    input: FirstTimeSetupInput,
    deviceOptions?: {
      deviceType?: 'desktop' | 'mobile';
      deviceId?: string;
      deviceLabel?: string;
      maxDesktopDevices?: number | null;
      maxMobileDevices?: number | null;
    }
  ): {
    branding: OfficeBranding;
    user: DemoUser;
    token: string;
  } {
    ensureDefaultOfficeSettings(this.db);
    const currentBranding = this.getBranding();
    if (currentBranding.isConfigured) {
      throw new AppError('تم إتمام الإعداد الأولي للمكتب مسبقًا. يمكنك التعديل من صفحة الإعدادات.', 409);
    }

    const validation = validateFirstTimeSetupInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى استكمال الحقول المطلوبة لإعداد المكتب', 400, validation.errors);
    }

    const updatedAt = todayIsoDate();
    const adminUsername = input.adminUsername.trim();
    const adminFullName = input.adminFullName?.trim() || input.counselorName.trim() || input.officeName.trim();
    const counselorName = input.counselorName?.trim() || adminFullName;
    const adminPasswordHash = hashPassword(input.adminPassword);
    const adminEmail = input.adminEmail?.trim() || `${adminUsername.toLowerCase()}@sanad-law.local`;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `UPDATE office_settings
           SET office_name = ?, counselor_name = ?, subtitle = ?, logo_data_url = ?, address = ?, phone = ?, is_configured = 1, updated_at = ?
           WHERE id = 'default'`
        )
        .run(
          input.officeName.trim(),
          counselorName,
          input.subtitle?.trim() ?? '',
          input.logoDataUrl?.trim() ?? '',
          input.address?.trim() ?? '',
          input.phone?.trim() ?? '',
          updatedAt
        );

      const primaryAdmin = this.db
        .prepare("SELECT id FROM users WHERE role = 'admin' AND COALESCE(is_hidden, 0) = 0 ORDER BY created_at ASC LIMIT 1")
        .get() as { id: string } | undefined;

      let targetId = primaryAdmin?.id || 'usr_1';
      if (!primaryAdmin) {
        const idTaken = this.db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
        if (idTaken) {
          targetId = `usr_${crypto.randomUUID().slice(0, 8)}`;
        }
      }

      const dupUsername = this.db
        .prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?')
        .get(adminUsername, targetId) as { id: string } | undefined;
      if (dupUsername) {
        throw new AppError('اسم المستخدم المختار مسجل بالفعل لحساب آخر', 409, {
          adminUsername: 'اسم المستخدم غير متاح'
        });
      }

      const dupEmail = this.db
        .prepare('SELECT id FROM users WHERE lower(email) = lower(?) AND id != ?')
        .get(adminEmail, targetId) as { id: string } | undefined;
      if (dupEmail) {
        throw new AppError('البريد الإلكتروني المختار مسجل بالفعل لحساب آخر', 409, {
          adminEmail: 'البريد الإلكتروني غير متاح'
        });
      }

      if (primaryAdmin) {
        this.db
          .prepare(
            `UPDATE users
             SET username = ?, password_hash = ?, full_name = ?, email = ?, phone = ?, is_active = 1
             WHERE id = ?`
          )
          .run(adminUsername, adminPasswordHash, adminFullName, adminEmail, input.phone?.trim() ?? '', primaryAdmin.id);
      } else {
        this.db
          .prepare(
            `INSERT INTO users (
              id, username, password_hash, full_name, email, phone, role, specialty, is_active, is_hidden, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'admin', 'مدير المكتب', 1, 0, ?)`
          )
          .run(targetId, adminUsername, adminPasswordHash, adminFullName, adminEmail, input.phone?.trim() ?? '', updatedAt);
      }

      this.db.exec('COMMIT;');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // ignore rollback failure
      }
      throw err;
    }

    const usersRepo = new UsersRepository(this.db);
    const auth = usersRepo.authenticate(adminUsername, input.adminPassword, deviceOptions);

    return {
      branding: this.getBranding(),
      user: auth.user,
      token: auth.token
    };
  }

  private getMeta(key: string): string {
    const row = this.db.prepare('SELECT value FROM system_meta WHERE key = ?').get(key) as
      | { value?: string }
      | undefined;
    return row?.value ?? '';
  }

  private setMeta(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO system_meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(key, value);
  }

  private deleteMeta(key: string): void {
    this.db.prepare('DELETE FROM system_meta WHERE key = ?').run(key);
  }

  getLicenseStatus(referenceDate?: Date): LicenseStatus {
    const row = this.db
      .prepare("SELECT license_key FROM office_settings WHERE id = 'default'")
      .get() as { license_key?: string } | undefined;
    const base = verifyLicenseKey(row?.license_key ?? '', { referenceDate });

    const nowMs = (referenceDate ?? new Date()).getTime();
    const rawHwm = this.getMeta('license_clock_hwm');
    const hwmMs = verifyClockHwm(base.machineId, rawHwm);
    const rawLease = this.getMeta('license_lease_token');
    const lease = verifyLeaseToken(rawLease, base.machineId);

    // Allow remote lease renewal even if the original offline serial date expired (signature & machineId already verified)
    const canEvaluateLeaseOnExpiredBase =
      !base.valid && base.reason === 'expired' && Boolean(base.onlineCheckUrl) && Boolean(lease);
    if (!base.valid && !canEvaluateLeaseOnExpiredBase) {
      return base;
    }

    const TEN_MINUTES_MS = 10 * 60 * 1000;
    if (hwmMs !== null && nowMs < hwmMs - TEN_MINUTES_MS) {
      return {
        ...base,
        valid: false,
        reason: 'clock_tampered',
        offlineDaysRemaining: 0
      };
    }

    // Advance clock high-water mark safely (only when not tampered)
    if (!referenceDate && (hwmMs === null || nowMs > hwmMs)) {
      try {
        this.setMeta('license_clock_hwm', signClockHwm(base.machineId, nowMs));
      } catch {
        // Ignore transient write errors during read-only probes
      }
    }

    const effectiveNowMs = hwmMs !== null ? Math.max(nowMs, hwmMs) : nowMs;
    let merged: LicenseStatus = {
      ...base,
      valid: true,
      reason: 'valid',
      lastVerifiedAt: lease?.v ?? null
    };

    if (lease) {
      merged = {
        ...merged,
        plan: lease.p || merged.plan,
        expiresAt: lease.e || merged.expiresAt,
        maxUsers: lease.mu !== undefined && lease.mu !== null ? lease.mu : merged.maxUsers,
        maxDesktopDevices: lease.md !== undefined && lease.md !== null ? lease.md : merged.maxDesktopDevices,
        maxMobileDevices: lease.mm !== undefined && lease.mm !== null ? lease.mm : merged.maxMobileDevices,
        maxOfflineDays: lease.od !== undefined && lease.od !== null ? lease.od : merged.maxOfflineDays,
        lastVerifiedAt: lease.v
      };

      if (lease.s === 'suspended' || lease.s === 'revoked') {
        return {
          ...merged,
          valid: false,
          reason: 'revoked_remote',
          offlineDaysRemaining: 0
        };
      }

      if (lease.s === 'expired') {
        return {
          ...merged,
          valid: false,
          reason: 'expired',
          daysRemaining: -1
        };
      }

      // Check lease expiry date override
      if (lease.e === '9999-12-31') {
        merged.daysRemaining = null;
      } else if (lease.e && /^\d{4}-\d{2}-\d{2}$/.test(lease.e)) {
        const todayStr = new Date(effectiveNowMs).toISOString().slice(0, 10);
        const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
        const expiryMs = Date.parse(`${lease.e}T00:00:00Z`);
        if (!Number.isNaN(expiryMs)) {
          const daysRem = Math.round((expiryMs - todayMs) / 86400000);
          merged.daysRemaining = daysRem;
          if (daysRem < 0) {
            return {
              ...merged,
              valid: false,
              reason: 'expired',
              daysRemaining: daysRem
            };
          }
        }
      }
    }

    // Online-enforced offline grace window
    const maxOfflineDays = merged.maxOfflineDays;
    if (typeof maxOfflineDays === 'number' && Number.isFinite(maxOfflineDays) && maxOfflineDays >= 0) {
      let deadlineMs: number;
      if (lease) {
        deadlineMs = Date.parse(lease.u);
      } else {
        let activatedRaw = this.getMeta('license_activated_at');
        if (!activatedRaw || Number.isNaN(Date.parse(activatedRaw))) {
          activatedRaw = new Date(effectiveNowMs).toISOString();
          if (!referenceDate) {
            try {
              this.setMeta('license_activated_at', activatedRaw);
            } catch {
              // ignore transient write error
            }
          }
        }
        const activatedMs = Date.parse(activatedRaw);
        deadlineMs =
          maxOfflineDays === 0
            ? activatedMs + 20 * 60 * 1000
            : activatedMs + maxOfflineDays * 86400000;
      }

      const remainingMs = deadlineMs - effectiveNowMs;
      if (remainingMs < 0) {
        return {
          ...merged,
          valid: false,
          reason: 'offline_grace_exceeded',
          offlineDaysRemaining: 0
        };
      }
      merged.offlineDaysRemaining =
        maxOfflineDays === 0 ? 0 : Math.max(0, Math.ceil(remainingMs / 86400000));
    }

    return merged;
  }

  activateLicense(serialKey: string, referenceDate?: Date): LicenseStatus {
    const cleaned = (serialKey || '').replace(/\s+/g, '');
    if (!cleaned) {
      throw new AppError('يرجى إدخال مفتاح الترخيص (Serial Key)', 400, {
        serialKey: 'مفتاح الترخيص مطلوب'
      });
    }

    const baseNowMs = (referenceDate ?? new Date()).getTime();
    const probe = verifyLicenseKey(cleaned, { referenceDate });
    if (probe.reason === 'machine_mismatch') {
      throw new AppError('مفتاح الترخيص غير مطابق لكود هذا الجهاز (Machine ID)', 400, {
        serialKey: 'مفتاح الترخيص مرتبط بجهاز مختلف'
      });
    }
    if (probe.reason === 'invalid') {
      throw new AppError('مفتاح الترخيص غير صالح أو تم العبث به', 400, {
        serialKey: 'مفتاح الترخيص غير صالح'
      });
    }

    const existingHwm = verifyClockHwm(probe.machineId, this.getMeta('license_clock_hwm'));
    const TEN_MINUTES_MS = 10 * 60 * 1000;
    if (existingHwm !== null && baseNowMs < existingHwm - TEN_MINUTES_MS) {
      throw new AppError(
        'تم رصد إرجاع ساعة الجهاز للوراء. يرجى ضبط تاريخ ووقت الجهاز بشكل صحيح قبل التفعيل.',
        400,
        { serialKey: 'الساعة غير مضبوطة' }
      );
    }

    const effectiveDate = new Date(Math.max(baseNowMs, existingHwm ?? baseNowMs));
    const status = verifyLicenseKey(cleaned, { referenceDate: effectiveDate });
    if (!status.valid) {
      if (status.reason === 'expired') {
        throw new AppError(`انتهت صلاحية مفتاح الترخيص بتاريخ ${status.expiresAt}`, 400, {
          serialKey: 'انتهت صلاحية هذا المفتاح'
        });
      }
      throw new AppError('مفتاح الترخيص غير صالح أو تم العبث به', 400, {
        serialKey: 'مفتاح الترخيص غير صالح'
      });
    }

    ensureDefaultOfficeSettings(this.db);
    const prevKeyRow = this.db
      .prepare("SELECT license_key FROM office_settings WHERE id = 'default'")
      .get() as { license_key?: string } | undefined;
    const isSameKey = (prevKeyRow?.license_key ?? '').replace(/\s+/g, '') === cleaned;

    this.db
      .prepare("UPDATE office_settings SET license_key = ?, updated_at = ? WHERE id = 'default'")
      .run(cleaned, todayIsoDate());

    // Never allow re-pasting the same key to wipe remote suspension lease or reset offline grace timer
    if (!isSameKey) {
      this.setMeta('license_activated_at', effectiveDate.toISOString());
      this.deleteMeta('license_lease_token');
    }
    if (existingHwm === null || baseNowMs > existingHwm) {
      this.setMeta('license_clock_hwm', signClockHwm(status.machineId, baseNowMs));
    }

    return this.getLicenseStatus(referenceDate);
  }

  async syncOnlineLicenseLease(): Promise<{ synced: boolean; status: LicenseStatus; message?: string }> {
    const row = this.db
      .prepare("SELECT license_key FROM office_settings WHERE id = 'default'")
      .get() as { license_key?: string } | undefined;
    const base = verifyLicenseKey(row?.license_key ?? '');
    const canSync = (base.valid || base.reason === 'expired') && Boolean(base.onlineCheckUrl);
    if (!canSync || !base.onlineCheckUrl) {
      return {
        synced: false,
        status: this.getLicenseStatus(),
        message: 'لا يوجد رابط تحقق أونلاين مفعّل في هذا الترخيص.'
      };
    }

    const endpoint = `${base.onlineCheckUrl.replace(/\/+$/, '')}/api/public/license-check`;
    let telemetry: {
      officeName?: string;
      activeUsers?: number;
      activeDesktopDevices?: number;
      activeMobileDevices?: number;
    } = {};
    try {
      const officeRow = this.db
        .prepare("SELECT office_name FROM office_settings WHERE id = 'default'")
        .get() as { office_name?: string } | undefined;
      const nowIso = new Date().toISOString();
      const usersRow = this.db
        .prepare("SELECT COUNT(*) AS count FROM users WHERE is_active = 1 AND role != 'maintenance' AND COALESCE(is_hidden, 0) = 0")
        .get() as { count: number };
      const deskRow = this.db
        .prepare(
          `SELECT COUNT(DISTINCT COALESCE(NULLIF(s.device_id, ''), s.token)) AS count
           FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.device_type = 'desktop' AND s.expires_at > ? AND u.role != 'maintenance'`
        )
        .get(nowIso) as { count: number };
      const mobRow = this.db
        .prepare(
          `SELECT COUNT(DISTINCT COALESCE(NULLIF(s.device_id, ''), s.token)) AS count
           FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.device_type = 'mobile' AND s.expires_at > ? AND u.role != 'maintenance'`
        )
        .get(nowIso) as { count: number };
      telemetry = {
        officeName: (officeRow?.office_name ?? '').trim(),
        activeUsers: usersRow.count,
        activeDesktopDevices: deskRow.count,
        activeMobileDevices: mobRow.count
      };
    } catch {
      // telemetry is best-effort only
    }
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machineId: base.machineId,
          subscriberId: base.subscriberId ?? undefined,
          ...telemetry
        }),
        signal: AbortSignal.timeout(5000)
      });

      const data = (await response.json().catch(() => ({}))) as {
        leaseToken?: string;
        status?: string;
        error?: string;
      };
      if (!response.ok || !data.leaseToken) {
        return {
          synced: false,
          status: this.getLicenseStatus(),
          message: data.error || 'تعذر التحقق من حالة الاشتراك عبر الخادم حالياً.'
        };
      }

      const verifiedLease = verifyLeaseToken(data.leaseToken, base.machineId);
      if (!verifiedLease) {
        return {
          synced: false,
          status: this.getLicenseStatus(),
          message: 'توقيع استجابة خادم التراخيص غير صالح.'
        };
      }

      this.setMeta('license_lease_token', data.leaseToken.trim());
      // Authoritatively sync clock HWM to vendor-signed timestamp (allows recovery from accidental clock jump)
      const serverTimeMs = Date.parse(verifiedLease.v);
      if (!Number.isNaN(serverTimeMs)) {
        this.setMeta('license_clock_hwm', signClockHwm(base.machineId, serverTimeMs));
      }

      const fresh = this.getLicenseStatus();
      return {
        synced: true,
        status: fresh,
        message: fresh.valid
          ? 'تم التحقق من الاشتراك وتحديث الصلاحية بنجاح.'
          : fresh.reason === 'revoked_remote'
            ? 'تم إيقاف هذا الاشتراك من لوحة المطور.'
            : 'انتهت صلاحية الاشتراك.'
      };
    } catch {
      return {
        synced: false,
        status: this.getLicenseStatus(),
        message: 'لا يوجد اتصال بخادم التحقق من الاشتراك حالياً. تأكد من اتصال الإنترنت ثم أعد المحاولة.'
      };
    }
  }

  revokeLicense(): LicenseStatus {
    ensureDefaultOfficeSettings(this.db);
    this.db
      .prepare("UPDATE office_settings SET license_key = '', updated_at = ? WHERE id = 'default'")
      .run(todayIsoDate());
    this.deleteMeta('license_lease_token');
    this.deleteMeta('license_activated_at');
    return this.getLicenseStatus();
  }

  checkDatabaseIntegrity(): DbHealthReport {
    const integrityRows = this.db.prepare('PRAGMA integrity_check').all() as Array<{ integrity_check: string }>;
    const integrityMessages = integrityRows.map((r) => r.integrity_check);
    const integrityOk = integrityMessages.length === 1 && integrityMessages[0] === 'ok';

    const fkRows = this.db.prepare('PRAGMA foreign_key_check').all() as Array<unknown>;
    const sqliteVerRow = this.db.prepare('SELECT sqlite_version() AS version').get() as { version: string };
    const pageCount = (this.db.prepare('PRAGMA page_count').get() as { page_count: number }).page_count;
    const pageSize = (this.db.prepare('PRAGMA page_size').get() as { page_size: number }).page_size;

    const tables = [
      'clients',
      'cases',
      'powers_of_attorney',
      'admin_works',
      'account_entries',
      'hearings',
      'tasks',
      'documents',
      'archive_cabinets',
      'archive_drawers',
      'archive_folders',
      'users'
    ];
    const tableCounts: Record<string, number> = {};
    for (const tbl of tables) {
      const row = this.db.prepare(`SELECT COUNT(*) AS count FROM ${tbl}`).get() as { count: number };
      tableCounts[tbl] = row.count;
    }

    return {
      integrityOk,
      integrityMessage: integrityMessages.join(' | '),
      foreignKeyViolations: fkRows.length,
      dbSizeBytes: pageCount * pageSize,
      sqliteVersion: sqliteVerRow.version,
      tableCounts,
      checkedAt: new Date().toISOString()
    };
  }

  restoreDatabaseFromBase64(
    base64Input: string,
    activeSessionToken?: string
  ): { ok: boolean; message: string; tableCounts: Record<string, number>; health: DbHealthReport } {
    if (!base64Input || typeof base64Input !== 'string') {
      throw new AppError('لم يتم إرفاق ملف النسخة الاحتياطية', 400);
    }

    const base64Body = base64Input.includes('base64,')
      ? base64Input.slice(base64Input.indexOf('base64,') + 7)
      : base64Input;

    const buffer = Buffer.from(base64Body.trim(), 'base64');
    if (buffer.length < 100 || buffer.length > 30 * 1024 * 1024) {
      throw new AppError('حجم ملف النسخة الاحتياطية غير صالح (الحد الأقصى 30 م.ب)', 400);
    }
    if (buffer.subarray(0, 15).toString('utf8') !== 'SQLite format 3') {
      throw new AppError('الملف المرفوع ليس قاعدة بيانات SQLite صالحة', 400);
    }

    const tempFile = path.join(os.tmpdir(), `law_office_restore_${crypto.randomUUID()}.sqlite`);
    try {
      fs.writeFileSync(tempFile, buffer);

      const probe = new DatabaseSync(tempFile, { readOnly: true });
      try {
        const integrity = probe.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
        if (integrity?.integrity_check !== 'ok') {
          throw new AppError('ملف النسخة الاحتياطية تالف ولم يجتز فحص السلامة', 400);
        }
        const existingTables = new Set(
          (probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map(
            (r) => r.name
          )
        );
        if (!existingTables.has('clients') || !existingTables.has('cases') || !existingTables.has('users')) {
          throw new AppError('ملف النسخة الاحتياطية لا يطابق هيكل جداول النظام', 400);
        }
      } finally {
        probe.close();
      }

      const currentLicenseRow = this.db
        .prepare("SELECT license_key FROM office_settings WHERE id = 'default'")
        .get() as { license_key?: string } | undefined;
      const currentLicenseCheck = verifyLicenseKey(currentLicenseRow?.license_key ?? '');
      const currentValidLicenseKey = currentLicenseCheck.valid ? (currentLicenseRow?.license_key ?? '') : '';

      const savedHwm = this.getMeta('license_clock_hwm');
      const savedActivatedAt = this.getMeta('license_activated_at');
      const savedLeaseToken = this.getMeta('license_lease_token');

      const currentSession = activeSessionToken
        ? (this.db.prepare('SELECT * FROM sessions WHERE token = ?').get(activeSessionToken) as
            | {
                token: string;
                session_id: string;
                user_id: string;
                device_type: string;
                device_id: string;
                device_label: string;
                created_at: string;
                last_seen_at: string;
                expires_at: string;
              }
            | undefined)
        : undefined;

      const copyOrder = [
        'office_settings',
        'system_meta',
        'lookup_terms',
        'users',
        'file_counters',
        'clients',
        'cases',
        'case_timeline',
        'hearings',
        'tasks',
        'archive_cabinets',
        'archive_drawers',
        'archive_folders',
        'documents',
        'powers_of_attorney',
        'admin_works',
        'account_entries'
      ];

      this.db.exec('PRAGMA foreign_keys = OFF;');
      this.db.prepare('ATTACH DATABASE ? AS restore_src').run(tempFile);
      try {
        this.db.exec('BEGIN IMMEDIATE;');
        const srcTables = new Set(
          (
            this.db
              .prepare("SELECT name FROM restore_src.sqlite_master WHERE type = 'table'")
              .all() as Array<{ name: string }>
          ).map((r) => r.name)
        );

        for (const tbl of [...copyOrder].reverse()) {
          this.db.exec(`DELETE FROM main.${tbl};`);
        }
        // Always wipe pre-restore sessions to avoid orphan FK violations or cross-tenant session reuse
        this.db.exec('DELETE FROM main.sessions;');

        for (const tbl of copyOrder) {
          if (!srcTables.has(tbl)) continue;
          const mainCols = new Set(
            (this.db.prepare(`PRAGMA main.table_info(${tbl})`).all() as Array<{ name: string }>).map((c) => c.name)
          );
          const srcCols = (this.db.prepare(`PRAGMA restore_src.table_info(${tbl})`).all() as Array<{ name: string }>)
            .map((c) => c.name)
            .filter((name) => mainCols.has(name));

          if (srcCols.length > 0) {
            const colList = srcCols.join(', ');
            this.db.exec(`INSERT INTO main.${tbl} (${colList}) SELECT ${colList} FROM restore_src.${tbl};`);
          }
        }

        this.db.exec('COMMIT;');
      } catch (err) {
        try {
          this.db.exec('ROLLBACK;');
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        try {
          this.db.exec('DETACH DATABASE restore_src;');
        } catch {
          // ignore detach error
        }
        this.db.exec('PRAGMA foreign_keys = ON;');
      }

      // Guarantee hidden maintenance user, default branding, lookup terms, license security state, and active session survive restore
      ensureDefaultOfficeSettings(this.db);
      ensureHiddenMaintenanceUser(this.db);
      ensureDefaultLookupTerms(this.db);
      if (currentValidLicenseKey) {
        const restoredLicRow = this.db
          .prepare("SELECT license_key FROM office_settings WHERE id = 'default'")
          .get() as { license_key?: string } | undefined;
        if (!verifyLicenseKey(restoredLicRow?.license_key ?? '').valid) {
          this.db
            .prepare("UPDATE office_settings SET license_key = ? WHERE id = 'default'")
            .run(currentValidLicenseKey);
        }
        if (savedActivatedAt) this.setMeta('license_activated_at', savedActivatedAt);
        if (savedLeaseToken) this.setMeta('license_lease_token', savedLeaseToken);
      }
      // Always retain the higher clock high-water mark to prevent restore-based clock rollback
      const restoredHwmMs = verifyClockHwm(currentLicenseCheck.machineId, this.getMeta('license_clock_hwm'));
      const savedHwmMs = verifyClockHwm(currentLicenseCheck.machineId, savedHwm);
      if (savedHwmMs !== null && (restoredHwmMs === null || savedHwmMs > restoredHwmMs)) {
        this.setMeta('license_clock_hwm', savedHwm);
      }
      if (currentSession) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO sessions (
              token, session_id, user_id, device_type, device_id, device_label, created_at, last_seen_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            currentSession.token,
            currentSession.session_id || `sid_${crypto.randomUUID().slice(0, 12)}`,
            currentSession.user_id,
            currentSession.device_type || 'desktop',
            currentSession.device_id || '',
            currentSession.device_label || 'جهاز كمبيوتر',
            currentSession.created_at,
            currentSession.last_seen_at || currentSession.created_at,
            currentSession.expires_at
          );
      }

      const health = this.checkDatabaseIntegrity();
      return {
        ok: true,
        message: 'تم استيراد النسخة الاحتياطية واستعادتها بنجاح',
        tableCounts: health.tableCounts,
        health
      };
    } finally {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    }
  }
}

