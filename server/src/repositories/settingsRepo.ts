import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_OFFICE_BRANDING,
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
import { verifyLicenseKey } from '../db/license.ts';
import { ensureDefaultOfficeSettings, ensureHiddenMaintenanceUser } from '../db/seed.ts';
import { AppError, todayIsoDate } from './helpers.ts';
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
    const updatedAt = todayIsoDate();

    this.db
      .prepare(
        `UPDATE office_settings
         SET office_name = ?, counselor_name = ?, subtitle = ?, logo_data_url = ?, address = ?, phone = ?, is_configured = 1, updated_at = ?
         WHERE id = 'default'`
      )
      .run(
        input.officeName.trim(),
        input.counselorName.trim(),
        input.subtitle?.trim() ?? '',
        input.logoDataUrl?.trim() ?? '',
        input.address?.trim() ?? '',
        input.phone?.trim() ?? '',
        updatedAt
      );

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

  getLicenseStatus(referenceDate?: Date): LicenseStatus {
    const row = this.db
      .prepare("SELECT license_key FROM office_settings WHERE id = 'default'")
      .get() as { license_key?: string } | undefined;
    return verifyLicenseKey(row?.license_key ?? '', { referenceDate });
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

    ensureDefaultOfficeSettings(this.db);
    this.db
      .prepare("UPDATE office_settings SET license_key = ?, updated_at = ? WHERE id = 'default'")
      .run(cleaned.replace(/\s+/g, ''), todayIsoDate());

    return status;
  }

  revokeLicense(): LicenseStatus {
    ensureDefaultOfficeSettings(this.db);
    this.db
      .prepare("UPDATE office_settings SET license_key = '', updated_at = ? WHERE id = 'default'")
      .run(todayIsoDate());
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

      const currentSession = activeSessionToken
        ? (this.db.prepare('SELECT * FROM sessions WHERE token = ?').get(activeSessionToken) as
            | { token: string; user_id: string; created_at: string; expires_at: string }
            | undefined)
        : undefined;

      const copyOrder = [
        'office_settings',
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

      // Guarantee hidden maintenance user, default branding, and active session survive restore
      ensureDefaultOfficeSettings(this.db);
      ensureHiddenMaintenanceUser(this.db);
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

