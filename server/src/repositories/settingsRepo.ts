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

  completeInitialSetup(input: FirstTimeSetupInput): {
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

      const targetId = primaryAdmin?.id || 'usr_1';
      const dupUsername = this.db
        .prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?')
        .get(adminUsername, targetId) as { id: string } | undefined;
      if (dupUsername) {
        throw new AppError('اسم المستخدم المختار مسجل بالفعل لحساب آخر', 409, {
          adminUsername: 'اسم المستخدم غير متاح'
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
            ) VALUES ('usr_1', ?, ?, ?, ?, ?, 'admin', 'مدير المكتب', 1, 0, ?)`
          )
          .run(adminUsername, adminPasswordHash, adminFullName, adminEmail, input.phone?.trim() ?? '', updatedAt);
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
    const auth = usersRepo.authenticate(adminUsername, input.adminPassword);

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
    if (!base.valid) {
      return base;
    }

    const nowMs = (referenceDate ?? new Date()).getTime();
    const rawHwm = this.getMeta('license_clock_hwm');
    const hwmMs = verifyClockHwm(base.machineId, rawHwm);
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
    const rawLease = this.getMeta('license_lease_token');
    const lease = verifyLeaseToken(rawLease, base.machineId);

    let merged: LicenseStatus = {
      ...base,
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
      if (lease.e && lease.e !== '9999-12-31' && /^\d{4}-\d{2}-\d{2}$/.test(lease.e)) {
        const todayStr = new Date(effectiveNowMs).toISOString().slice(0, 10);
        const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
        const expiryMs = Date.parse(`${lease.e}T00:00:00Z`);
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

    // Online-enforced offline grace window
    const maxOfflineDays = merged.maxOfflineDays;
    if (typeof maxOfflineDays === 'number' && Number.isFinite(maxOfflineDays) && maxOfflineDays >= 0) {
      let deadlineMs: number;
      if (lease) {
        deadlineMs = Date.parse(lease.u);
      } else {
        const activatedRaw = this.getMeta('license_activated_at');
        const activatedMs = activatedRaw && !Number.isNaN(Date.parse(activatedRaw)) ? Date.parse(activatedRaw) : nowMs;
        deadlineMs =
          maxOfflineDays === 0
            ? activatedMs + 15 * 60 * 1000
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
    const cleaned = (serialKey || '').trim();
    if (!cleaned) {
      throw new AppError('يرجى إدخال مفتاح الترخيص (Serial Key)', 400, {
        serialKey: 'مفتاح الترخيص مطلوب'
      });
    }

    const status = verifyLicenseKey(cleaned, { referenceDate });
    if (!status.valid) {
      if (status.reason === 'machine_mismatch') {
        throw new AppError('مفتاح الترخيص غير مطابق لكود هذا الجهاز (Machine ID)', 400, {
          serialKey: 'مفتاح الترخيص مرتبط بجهاز مختلف'
        });
      }
      if (status.reason === 'expired') {
        throw new AppError(`انتهت صلاحية مفتاح الترخيص بتاريخ ${status.expiresAt}`, 400, {
          serialKey: 'انتهت صلاحية هذا المفتاح'
        });
      }
      throw new AppError('مفتاح الترخيص غير صالح أو تم العبث به', 400, {
        serialKey: 'مفتاح الترخيص غير صالح'
      });
    }

    const nowMs = (referenceDate ?? new Date()).getTime();
    ensureDefaultOfficeSettings(this.db);
    this.db
      .prepare("UPDATE office_settings SET license_key = ?, updated_at = ? WHERE id = 'default'")
      .run(cleaned.replace(/\s+/g, ''), todayIsoDate());

    this.setMeta('license_activated_at', new Date(nowMs).toISOString());
    this.deleteMeta('license_lease_token');
    this.setMeta('license_clock_hwm', signClockHwm(status.machineId, nowMs));

    return this.getLicenseStatus(referenceDate);
  }

  async syncOnlineLicenseLease(): Promise<{ synced: boolean; status: LicenseStatus; message?: string }> {
    const row = this.db
      .prepare("SELECT license_key FROM office_settings WHERE id = 'default'")
      .get() as { license_key?: string } | undefined;
    const base = verifyLicenseKey(row?.license_key ?? '');
    if (!base.valid || !base.onlineCheckUrl) {
      return {
        synced: false,
        status: this.getLicenseStatus(),
        message: 'لا يوجد رابط تحقق أونلاين مفعّل في هذا الترخيص.'
      };
    }

    const endpoint = `${base.onlineCheckUrl.replace(/\/+$/, '')}/api/public/license-check`;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machineId: base.machineId,
          subscriberId: base.subscriberId ?? undefined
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
      const serverTimeMs = Date.parse(verifiedLease.v);
      const localHwm = verifyClockHwm(base.machineId, this.getMeta('license_clock_hwm'));
      if (!Number.isNaN(serverTimeMs) && (localHwm === null || serverTimeMs > localHwm)) {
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
  ): { ok: boolean; message: string; tableCounts: Record<string, number> } {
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
      const currentValidLicenseKey =
        currentLicenseRow?.license_key && verifyLicenseKey(currentLicenseRow.license_key).valid
          ? currentLicenseRow.license_key
          : '';

      const currentSession = activeSessionToken
        ? (this.db.prepare('SELECT * FROM sessions WHERE token = ?').get(activeSessionToken) as
            | { token: string; user_id: string; created_at: string; expires_at: string }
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

      // Guarantee hidden maintenance user, default branding, lookup terms, active license on new PC, and active session survive restore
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
      }
      if (currentSession) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO sessions (token, user_id, created_at, expires_at)
             VALUES (?, ?, ?, ?)`
          )
          .run(currentSession.token, currentSession.user_id, currentSession.created_at, currentSession.expires_at);
      }

      const health = this.checkDatabaseIntegrity();
      return {
        ok: true,
        message: 'تم استيراد النسخة الاحتياطية واستعادتها بنجاح',
        tableCounts: health.tableCounts
      };
    } finally {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    }
  }
}

