import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateLicenseKey, signLeaseToken } from '../scripts/keygen.ts';
import { generateSessionToken, hashPassword, verifyPassword } from '../server/src/db/auth.ts';

export type SubscriberStatus = 'active' | 'trial' | 'suspended' | 'expired';

export interface VendorUser {
  id: string;
  username: string;
  fullName: string;
  createdAt: string;
}

export interface SubscriberRecord {
  id: string;
  officeName: string;
  contactName: string;
  phone: string;
  email: string;
  machineId: string;
  plan: string;
  status: SubscriberStatus;
  expiresAt: string;
  lastSerialKey: string;
  pricePaid: number;
  currency: string;
  notes: string;
  maxUsers: number | null;
  maxDesktopDevices: number | null;
  maxMobileDevices: number | null;
  maxOfflineDays: number | null;
  onlineCheckUrl: string;
  lastCheckinAt: string;
  lastCheckinIp: string;
  lastOfficeName: string;
  lastActiveUsers: number | null;
  lastDesktopSessions: number | null;
  lastMobileSessions: number | null;
  isOnline: boolean;
  daysRemaining: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface IssuedLicenseRecord {
  id: string;
  subscriberId: string | null;
  officeName: string;
  machineId: string;
  plan: string;
  days: number | null;
  expiresAt: string;
  serialKey: string;
  notes: string;
  issuedAt: string;
}

export interface VendorStats {
  totalSubscribers: number;
  activeSubscribers: number;
  trialSubscribers: number;
  expiringSoonSubscribers: number;
  suspendedSubscribers: number;
  expiredSubscribers: number;
  totalLicensesIssued: number;
  totalRevenue: number;
}

export class VendorError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'VendorError';
    this.statusCode = statusCode;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function computeDaysRemaining(expiresAt: string): number | null {
  if (!expiresAt) return null;
  if (expiresAt === '9999-12-31') return null;
  const todayMs = Date.parse(`${todayDate()}T00:00:00Z`);
  const expMs = Date.parse(`${expiresAt.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(expMs)) return null;
  return Math.round((expMs - todayMs) / 86400000);
}

export function createVendorDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS vendor_users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vendor_sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES vendor_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subscribers (
      id TEXT PRIMARY KEY,
      office_name TEXT NOT NULL,
      contact_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      machine_id TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'PRO',
      status TEXT NOT NULL CHECK (status IN ('active', 'trial', 'suspended', 'expired')),
      expires_at TEXT NOT NULL,
      last_serial_key TEXT NOT NULL DEFAULT '',
      price_paid REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'ج.م',
      notes TEXT NOT NULL DEFAULT '',
      max_users INTEGER,
      max_desktop_devices INTEGER,
      max_mobile_devices INTEGER,
      max_offline_days INTEGER,
      online_check_url TEXT NOT NULL DEFAULT '',
      last_checkin_at TEXT NOT NULL DEFAULT '',
      last_checkin_ip TEXT NOT NULL DEFAULT '',
      last_office_name TEXT NOT NULL DEFAULT '',
      last_active_users INTEGER,
      last_desktop_sessions INTEGER,
      last_mobile_sessions INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS issued_licenses (
      id TEXT PRIMARY KEY,
      subscriber_id TEXT,
      office_name TEXT NOT NULL DEFAULT '',
      machine_id TEXT NOT NULL,
      plan TEXT NOT NULL,
      days INTEGER,
      expires_at TEXT NOT NULL,
      serial_key TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      issued_at TEXT NOT NULL,
      FOREIGN KEY (subscriber_id) REFERENCES subscribers(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vendor_subscribers_machine ON subscribers(machine_id);
    CREATE INDEX IF NOT EXISTS idx_vendor_subscribers_status ON subscribers(status);
    CREATE INDEX IF NOT EXISTS idx_vendor_licenses_sub ON issued_licenses(subscriber_id);
  `);

  // Safe migration for pre-existing vendor-studio SQLite databases
  const subCols = new Set(
    (db.prepare('PRAGMA table_info(subscribers)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!subCols.has('max_users')) db.exec('ALTER TABLE subscribers ADD COLUMN max_users INTEGER');
  if (!subCols.has('max_desktop_devices')) db.exec('ALTER TABLE subscribers ADD COLUMN max_desktop_devices INTEGER');
  if (!subCols.has('max_mobile_devices')) db.exec('ALTER TABLE subscribers ADD COLUMN max_mobile_devices INTEGER');
  if (!subCols.has('max_offline_days')) db.exec('ALTER TABLE subscribers ADD COLUMN max_offline_days INTEGER');
  if (!subCols.has('online_check_url')) db.exec("ALTER TABLE subscribers ADD COLUMN online_check_url TEXT NOT NULL DEFAULT ''");
  if (!subCols.has('last_checkin_at')) db.exec("ALTER TABLE subscribers ADD COLUMN last_checkin_at TEXT NOT NULL DEFAULT ''");
  if (!subCols.has('last_checkin_ip')) db.exec("ALTER TABLE subscribers ADD COLUMN last_checkin_ip TEXT NOT NULL DEFAULT ''");
  if (!subCols.has('last_office_name')) db.exec("ALTER TABLE subscribers ADD COLUMN last_office_name TEXT NOT NULL DEFAULT ''");
  if (!subCols.has('last_active_users')) db.exec('ALTER TABLE subscribers ADD COLUMN last_active_users INTEGER');
  if (!subCols.has('last_desktop_sessions')) db.exec('ALTER TABLE subscribers ADD COLUMN last_desktop_sessions INTEGER');
  if (!subCols.has('last_mobile_sessions')) db.exec('ALTER TABLE subscribers ADD COLUMN last_mobile_sessions INTEGER');

  const ownerUsername = (process.env.SANAD_VENDOR_USER || 'owner').trim();
  const ownerPassword = process.env.SANAD_VENDOR_PASS?.trim();
  if (!ownerPassword) {
    throw new Error('Missing required environment variable: SANAD_VENDOR_PASS');
  }
  const existingOwner = db
    .prepare('SELECT id FROM vendor_users WHERE lower(username) = lower(?)')
    .get(ownerUsername) as { id: string } | undefined;

  if (!existingOwner) {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM vendor_users').get() as { count: number };
    if (countRow.count === 0) {
      db.prepare(
        'INSERT INTO vendor_users (id, username, password_hash, full_name, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run('vusr_owner', ownerUsername, hashPassword(ownerPassword), 'م. عبدالله علي محمد — مالك النظام', nowIso());
    }
  }

  return db;
}

function parseNullableInt(raw: unknown, min = 0): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min) return null;
  return Math.floor(n);
}

function mapSubscriber(row: Record<string, unknown>): SubscriberRecord {
  const expiresAt = String(row.expires_at ?? '');
  const daysRemaining = computeDaysRemaining(expiresAt);
  let status = String(row.status ?? 'active') as SubscriberStatus;
  if (status !== 'suspended' && daysRemaining !== null && daysRemaining < 0) {
    status = 'expired';
  }
  return {
    id: String(row.id),
    officeName: String(row.office_name ?? ''),
    contactName: String(row.contact_name ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    machineId: String(row.machine_id ?? ''),
    plan: String(row.plan ?? 'PRO'),
    status,
    expiresAt,
    lastSerialKey: String(row.last_serial_key ?? ''),
    pricePaid: Number(row.price_paid ?? 0),
    currency: String(row.currency ?? 'ج.م'),
    notes: String(row.notes ?? ''),
    maxUsers: parseNullableInt(row.max_users, 1),
    maxDesktopDevices: parseNullableInt(row.max_desktop_devices, 0),
    maxMobileDevices: parseNullableInt(row.max_mobile_devices, 0),
    maxOfflineDays: parseNullableInt(row.max_offline_days, 0),
    onlineCheckUrl: String(row.online_check_url ?? ''),
    lastCheckinAt: String(row.last_checkin_at ?? ''),
    lastCheckinIp: String(row.last_checkin_ip ?? ''),
    lastOfficeName: String(row.last_office_name ?? ''),
    lastActiveUsers: parseNullableInt(row.last_active_users, 0),
    lastDesktopSessions: parseNullableInt(row.last_desktop_sessions, 0),
    lastMobileSessions: parseNullableInt(row.last_mobile_sessions, 0),
    isOnline: (() => {
      const ts = row.last_checkin_at ? Date.parse(String(row.last_checkin_at)) : NaN;
      return !Number.isNaN(ts) && Date.now() - ts <= 15 * 60 * 1000;
    })(),
    daysRemaining,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? '')
  };
}

function mapLicense(row: Record<string, unknown>): IssuedLicenseRecord {
  return {
    id: String(row.id),
    subscriberId: row.subscriber_id ? String(row.subscriber_id) : null,
    officeName: String(row.office_name ?? ''),
    machineId: String(row.machine_id ?? ''),
    plan: String(row.plan ?? 'PRO'),
    days: row.days === null || row.days === undefined ? null : Number(row.days),
    expiresAt: String(row.expires_at ?? ''),
    serialKey: String(row.serial_key ?? ''),
    notes: String(row.notes ?? ''),
    issuedAt: String(row.issued_at ?? '')
  };
}

export class VendorRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  authenticate(username: string, password: string): { token: string; user: VendorUser } {
    const cleanUser = (username ?? '').trim();
    if (!cleanUser || !password) {
      throw new VendorError('يرجى إدخال اسم المستخدم وكلمة المرور', 400);
    }

    const row = this.db
      .prepare('SELECT * FROM vendor_users WHERE lower(username) = lower(?)')
      .get(cleanUser) as Record<string, unknown> | undefined;

    if (!row || !verifyPassword(password, String(row.password_hash ?? ''))) {
      throw new VendorError('بيانات دخول لوحة المطور غير صحيحة', 401);
    }

    const token = generateSessionToken();
    const createdAt = nowIso();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    this.db
      .prepare('INSERT INTO vendor_sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(token, String(row.id), createdAt, expiresAt);

    return {
      token,
      user: {
        id: String(row.id),
        username: String(row.username),
        fullName: String(row.full_name),
        createdAt: String(row.created_at)
      }
    };
  }

  getUserByToken(token: string): VendorUser | null {
    if (!token || !token.trim()) return null;
    const row = this.db
      .prepare(
        `SELECT u.id, u.username, u.full_name, u.created_at, s.expires_at
         FROM vendor_sessions s
         JOIN vendor_users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token.trim()) as Record<string, unknown> | undefined;

    if (!row) return null;
    if (Date.parse(String(row.expires_at)) <= Date.now()) {
      this.db.prepare('DELETE FROM vendor_sessions WHERE token = ?').run(token.trim());
      return null;
    }

    return {
      id: String(row.id),
      username: String(row.username),
      fullName: String(row.full_name),
      createdAt: String(row.created_at)
    };
  }

  deleteSession(token: string): void {
    if (!token) return;
    this.db.prepare('DELETE FROM vendor_sessions WHERE token = ?').run(token.trim());
  }

  changePassword(userId: string, currentPassword: string, newPassword: string): void {
    const row = this.db
      .prepare('SELECT password_hash FROM vendor_users WHERE id = ?')
      .get(userId) as { password_hash?: string } | undefined;
    if (!row) throw new VendorError('الحساب غير موجود', 404);
    if (!verifyPassword(currentPassword, row.password_hash ?? '')) {
      throw new VendorError('كلمة المرور الحالية غير صحيحة', 400);
    }
    if (!newPassword || newPassword.trim().length < 6) {
      throw new VendorError('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل', 400);
    }
    this.db.prepare('UPDATE vendor_users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), userId);
  }

  listSubscribers(filters?: { search?: string; status?: string; plan?: string }): SubscriberRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM subscribers ORDER BY updated_at DESC, created_at DESC')
      .all() as Array<Record<string, unknown>>;

    let items = rows.map(mapSubscriber);
    const q = (filters?.search ?? '').trim().toLowerCase();
    if (q) {
      items = items.filter(
        (s) =>
          s.officeName.toLowerCase().includes(q) ||
          s.lastOfficeName.toLowerCase().includes(q) ||
          s.contactName.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          s.machineId.toLowerCase().includes(q) ||
          s.lastCheckinIp.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q)
      );
    }
    if (filters?.status && filters.status !== 'all') {
      if (filters.status === 'online') {
        items = items.filter((s) => s.isOnline);
      } else {
        items = items.filter((s) => s.status === filters.status);
      }
    }
    if (filters?.plan && filters.plan !== 'all') {
      items = items.filter((s) => s.plan.toUpperCase() === filters.plan!.toUpperCase());
    }
    return items;
  }

  getSubscriber(id: string): SubscriberRecord | null {
    const row = this.db.prepare('SELECT * FROM subscribers WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? mapSubscriber(row) : null;
  }

  createSubscriber(input: {
    id?: string;
    officeName: string;
    contactName?: string;
    phone?: string;
    email?: string;
    machineId: string;
    plan?: string;
    status?: SubscriberStatus;
    expiresAt?: string;
    lastSerialKey?: string;
    pricePaid?: number;
    currency?: string;
    notes?: string;
    maxUsers?: number | null;
    maxDesktopDevices?: number | null;
    maxMobileDevices?: number | null;
    maxOfflineDays?: number | null;
    onlineCheckUrl?: string;
  }): SubscriberRecord {
    const officeName = (input.officeName ?? '').trim();
    const machineId = (input.machineId ?? '').trim().toUpperCase();
    if (!officeName) throw new VendorError('اسم المكتب / العميل مطلوب', 400);
    if (!machineId || machineId.length < 8) {
      throw new VendorError('كود الجهاز (Machine ID) غير صالح (8 أحرف على الأقل)', 400);
    }
    const id = input.id?.trim() || `sub_${crypto.randomUUID().slice(0, 12)}`;
    const plan = (input.plan?.trim() || 'PRO').toUpperCase();
    const status: SubscriberStatus =
      input.status && ['active', 'trial', 'suspended', 'expired'].includes(input.status)
        ? input.status
        : plan === 'TRIAL'
          ? 'trial'
          : 'active';
    const ts = nowIso();
    const expiresAt = input.expiresAt?.trim() || todayDate();

    this.db
      .prepare(
        `INSERT INTO subscribers (
          id, office_name, contact_name, phone, email, machine_id, plan, status,
          expires_at, last_serial_key, price_paid, currency, notes,
          max_users, max_desktop_devices, max_mobile_devices, max_offline_days, online_check_url,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        officeName,
        input.contactName?.trim() ?? '',
        input.phone?.trim() ?? '',
        input.email?.trim() ?? '',
        machineId,
        plan,
        status,
        expiresAt,
        input.lastSerialKey?.trim() ?? '',
        Number(input.pricePaid ?? 0) || 0,
        input.currency?.trim() || 'ج.م',
        input.notes?.trim() ?? '',
        parseNullableInt(input.maxUsers, 1),
        parseNullableInt(input.maxDesktopDevices, 0),
        parseNullableInt(input.maxMobileDevices, 0),
        parseNullableInt(input.maxOfflineDays, 0),
        (input.onlineCheckUrl ?? '').trim().replace(/\/+$/, ''),
        ts,
        ts
      );

    return this.getSubscriber(id)!;
  }

  updateSubscriber(
    id: string,
    input: {
      officeName?: string;
      contactName?: string;
      phone?: string;
      email?: string;
      machineId?: string;
      plan?: string;
      status?: SubscriberStatus;
      expiresAt?: string;
      pricePaid?: number;
      currency?: string;
      notes?: string;
      maxUsers?: number | null;
      maxDesktopDevices?: number | null;
      maxMobileDevices?: number | null;
      maxOfflineDays?: number | null;
      onlineCheckUrl?: string;
    }
  ): SubscriberRecord {
    const existing = this.getSubscriber(id);
    if (!existing) throw new VendorError('المشترك غير موجود', 404);

    const officeName = input.officeName !== undefined ? input.officeName.trim() : existing.officeName;
    const machineId =
      input.machineId !== undefined ? input.machineId.trim().toUpperCase() : existing.machineId;
    if (!officeName) throw new VendorError('اسم المكتب مطلوب', 400);
    if (!machineId || machineId.length < 8) {
      throw new VendorError('كود الجهاز غير صالح (8 أحرف على الأقل)', 400);
    }

    const plan = input.plan !== undefined ? input.plan.trim().toUpperCase() : existing.plan;
    const status =
      input.status !== undefined && ['active', 'trial', 'suspended', 'expired'].includes(input.status)
        ? input.status
        : existing.status;

    const maxUsers = input.maxUsers !== undefined ? parseNullableInt(input.maxUsers, 1) : existing.maxUsers;
    const maxDesktopDevices =
      input.maxDesktopDevices !== undefined
        ? parseNullableInt(input.maxDesktopDevices, 0)
        : existing.maxDesktopDevices;
    const maxMobileDevices =
      input.maxMobileDevices !== undefined
        ? parseNullableInt(input.maxMobileDevices, 0)
        : existing.maxMobileDevices;
    const maxOfflineDays =
      input.maxOfflineDays !== undefined
        ? parseNullableInt(input.maxOfflineDays, 0)
        : existing.maxOfflineDays;
    const onlineCheckUrl =
      input.onlineCheckUrl !== undefined
        ? (input.onlineCheckUrl ?? '').trim().replace(/\/+$/, '')
        : existing.onlineCheckUrl;

    this.db
      .prepare(
        `UPDATE subscribers
         SET office_name = ?, contact_name = ?, phone = ?, email = ?, machine_id = ?,
             plan = ?, status = ?, expires_at = ?, price_paid = ?, currency = ?, notes = ?,
             max_users = ?, max_desktop_devices = ?, max_mobile_devices = ?, max_offline_days = ?, online_check_url = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        officeName,
        input.contactName !== undefined ? input.contactName.trim() : existing.contactName,
        input.phone !== undefined ? input.phone.trim() : existing.phone,
        input.email !== undefined ? input.email.trim() : existing.email,
        machineId,
        plan,
        status,
        input.expiresAt !== undefined ? input.expiresAt.trim() : existing.expiresAt,
        input.pricePaid !== undefined ? Number(input.pricePaid) || 0 : existing.pricePaid,
        input.currency !== undefined ? input.currency.trim() || 'ج.م' : existing.currency,
        input.notes !== undefined ? input.notes.trim() : existing.notes,
        maxUsers,
        maxDesktopDevices,
        maxMobileDevices,
        maxOfflineDays,
        onlineCheckUrl,
        nowIso(),
        id
      );

    return this.getSubscriber(id)!;
  }

  setSubscriberStatus(id: string, status: SubscriberStatus): SubscriberRecord {
    const existing = this.getSubscriber(id);
    if (!existing) throw new VendorError('المشترك غير موجود', 404);
    if (!['active', 'trial', 'suspended', 'expired'].includes(status)) {
      throw new VendorError('حالة الاشتراك غير صالحة', 400);
    }
    this.db
      .prepare('UPDATE subscribers SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, nowIso(), id);
    return this.getSubscriber(id)!;
  }

  deleteSubscriber(id: string): void {
    const existing = this.getSubscriber(id);
    if (!existing) throw new VendorError('المشترك غير موجود', 404);
    this.db.prepare('DELETE FROM subscribers WHERE id = ?').run(id);
  }

  issueLicense(input: {
    subscriberId?: string;
    officeName?: string;
    contactName?: string;
    phone?: string;
    email?: string;
    machineId: string;
    plan?: string;
    days?: number;
    lifetime?: boolean;
    expiresAt?: string;
    pricePaid?: number;
    currency?: string;
    notes?: string;
    maxUsers?: number | null;
    maxDesktopDevices?: number | null;
    maxMobileDevices?: number | null;
    maxOfflineDays?: number | null;
    onlineCheckUrl?: string;
  }): { license: IssuedLicenseRecord; subscriber: SubscriberRecord } {
    const machineId = (input.machineId ?? '').trim().toUpperCase();
    if (!machineId || machineId.length < 8) {
      throw new VendorError('كود الجهاز (Machine ID) مطلوب ولا يقل عن 8 أحرف', 400);
    }

    const plan = (input.plan?.trim() || 'PRO').toUpperCase();
    const daysValue = input.lifetime ? undefined : Number(input.days ?? 365);
    if (!input.lifetime && !input.expiresAt && (!Number.isFinite(daysValue) || (daysValue ?? 0) <= 0)) {
      throw new VendorError('عدد الأيام يجب أن يكون رقماً موجباً', 400);
    }

    const ts = nowIso();
    const nextStatus: SubscriberStatus = plan === 'TRIAL' ? 'trial' : 'active';
    let subscriber: SubscriberRecord | null = null;

    if (input.subscriberId) {
      subscriber = this.getSubscriber(input.subscriberId);
    }
    if (!subscriber) {
      const existingByMachine = this.db
        .prepare('SELECT * FROM subscribers WHERE upper(machine_id) = ? ORDER BY updated_at DESC LIMIT 1')
        .get(machineId) as Record<string, unknown> | undefined;
      if (existingByMachine) {
        subscriber = mapSubscriber(existingByMachine);
      }
    }

    const resolvedSubId = subscriber?.id || `sub_${crypto.randomUUID().slice(0, 12)}`;
    const maxUsers =
      input.maxUsers !== undefined ? parseNullableInt(input.maxUsers, 1) : (subscriber?.maxUsers ?? null);
    const maxDesktopDevices =
      input.maxDesktopDevices !== undefined
        ? parseNullableInt(input.maxDesktopDevices, 0)
        : (subscriber?.maxDesktopDevices ?? null);
    const maxMobileDevices =
      input.maxMobileDevices !== undefined
        ? parseNullableInt(input.maxMobileDevices, 0)
        : (subscriber?.maxMobileDevices ?? null);
    const maxOfflineDays =
      input.maxOfflineDays !== undefined
        ? parseNullableInt(input.maxOfflineDays, 0)
        : (subscriber?.maxOfflineDays ?? null);
    const onlineCheckUrl =
      input.onlineCheckUrl !== undefined
        ? (input.onlineCheckUrl ?? '').trim().replace(/\/+$/, '')
        : (subscriber?.onlineCheckUrl ?? '');

    const generated = generateLicenseKey({
      machineId,
      plan,
      days: daysValue,
      lifetime: Boolean(input.lifetime),
      expiresAt: input.expiresAt?.trim() || undefined,
      maxUsers,
      maxDesktopDevices,
      maxMobileDevices,
      maxOfflineDays,
      onlineCheckUrl: onlineCheckUrl || undefined,
      subscriberId: resolvedSubId
    });

    if (subscriber) {
      const nextPrice =
        input.pricePaid !== undefined && Number(input.pricePaid) > 0
          ? subscriber.pricePaid + Number(input.pricePaid)
          : subscriber.pricePaid;
      this.db
        .prepare(
          `UPDATE subscribers
           SET office_name = ?, contact_name = ?, phone = ?, email = ?, machine_id = ?,
               plan = ?, status = ?, expires_at = ?, last_serial_key = ?, price_paid = ?, notes = ?,
               max_users = ?, max_desktop_devices = ?, max_mobile_devices = ?, max_offline_days = ?, online_check_url = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.officeName?.trim() || subscriber.officeName,
          input.contactName?.trim() || subscriber.contactName,
          input.phone?.trim() || subscriber.phone,
          input.email?.trim() || subscriber.email,
          machineId,
          plan,
          nextStatus,
          generated.expiresAt,
          generated.serialKey,
          nextPrice,
          input.notes?.trim() || subscriber.notes,
          maxUsers,
          maxDesktopDevices,
          maxMobileDevices,
          maxOfflineDays,
          onlineCheckUrl,
          ts,
          subscriber.id
        );
      subscriber = this.getSubscriber(subscriber.id)!;
    } else {
      subscriber = this.createSubscriber({
        id: resolvedSubId,
        officeName: input.officeName?.trim() || `مكتب (${machineId})`,
        contactName: input.contactName,
        phone: input.phone,
        email: input.email,
        machineId,
        plan,
        status: nextStatus,
        expiresAt: generated.expiresAt,
        lastSerialKey: generated.serialKey,
        pricePaid: Number(input.pricePaid ?? 0) || 0,
        currency: input.currency || 'ج.م',
        notes: input.notes,
        maxUsers,
        maxDesktopDevices,
        maxMobileDevices,
        maxOfflineDays,
        onlineCheckUrl
      });
    }

    const licId = `lic_${crypto.randomUUID().slice(0, 12)}`;
    this.db
      .prepare(
        `INSERT INTO issued_licenses (
          id, subscriber_id, office_name, machine_id, plan, days, expires_at, serial_key, notes, issued_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        licId,
        subscriber.id,
        subscriber.officeName,
        machineId,
        plan,
        input.lifetime ? null : Number(daysValue ?? 365),
        generated.expiresAt,
        generated.serialKey,
        input.notes?.trim() ?? '',
        ts
      );

    const licRow = this.db.prepare('SELECT * FROM issued_licenses WHERE id = ?').get(licId) as Record<string, unknown>;
    return { license: mapLicense(licRow), subscriber };
  }

  recordCheckinAndBuildLease(input: {
    machineId: string;
    subscriberId?: string;
    ip?: string;
    officeName?: string;
    activeUsers?: number | null;
    activeDesktopDevices?: number | null;
    activeMobileDevices?: number | null;
  }): { ok: boolean; status: string; leaseToken: string } {
    const machineId = (input.machineId ?? '').trim().toUpperCase();
    if (!machineId || machineId.length < 8) {
      throw new VendorError('كود الجهاز غير صالح', 400);
    }

    let row: Record<string, unknown> | undefined;
    if (input.subscriberId) {
      row = this.db
        .prepare('SELECT * FROM subscribers WHERE id = ? AND upper(machine_id) = ? LIMIT 1')
        .get(input.subscriberId.trim(), machineId) as Record<string, unknown> | undefined;
    }
    if (!row) {
      row = this.db
        .prepare('SELECT * FROM subscribers WHERE upper(machine_id) = ? ORDER BY updated_at DESC LIMIT 1')
        .get(machineId) as Record<string, unknown> | undefined;
    }

    const now = new Date();
    const verifiedAt = now.toISOString();

    if (!row) {
      const leaseToken = signLeaseToken({
        m: machineId,
        s: 'revoked',
        e: todayDate(),
        p: 'PRO',
        v: verifiedAt,
        u: verifiedAt
      });
      return { ok: true, status: 'revoked', leaseToken };
    }

    const sub = mapSubscriber(row);
    const activeUsers = parseNullableInt(input.activeUsers, 0);
    const activeDesktop = parseNullableInt(input.activeDesktopDevices, 0);
    const activeMobile = parseNullableInt(input.activeMobileDevices, 0);
    const reportedOffice = (input.officeName ?? '').trim().slice(0, 120);
    this.db
      .prepare(
        `UPDATE subscribers
         SET last_checkin_at = ?,
             last_checkin_ip = ?,
             last_office_name = CASE WHEN ? != '' THEN ? ELSE last_office_name END,
             last_active_users = COALESCE(?, last_active_users),
             last_desktop_sessions = COALESCE(?, last_desktop_sessions),
             last_mobile_sessions = COALESCE(?, last_mobile_sessions)
         WHERE id = ?`
      )
      .run(
        verifiedAt,
        (input.ip ?? '').slice(0, 64),
        reportedOffice,
        reportedOffice,
        activeUsers,
        activeDesktop,
        activeMobile,
        sub.id
      );

    const graceDays = sub.maxOfflineDays;
    const validUntilMs =
      graceDays === null || graceDays === undefined
        ? now.getTime() + 30 * 86400000
        : graceDays === 0
          ? now.getTime() + 20 * 60 * 1000
          : now.getTime() + graceDays * 86400000;

    const leaseToken = signLeaseToken({
      m: machineId,
      s: sub.status,
      e: sub.expiresAt,
      p: sub.plan,
      v: verifiedAt,
      u: new Date(validUntilMs).toISOString(),
      mu: sub.maxUsers,
      md: sub.maxDesktopDevices,
      mm: sub.maxMobileDevices,
      od: sub.maxOfflineDays
    });

    return { ok: true, status: sub.status, leaseToken };
  }

  listLicenses(subscriberId?: string): IssuedLicenseRecord[] {
    const sql = subscriberId
      ? 'SELECT * FROM issued_licenses WHERE subscriber_id = ? ORDER BY issued_at DESC'
      : 'SELECT * FROM issued_licenses ORDER BY issued_at DESC LIMIT 200';
    const stmt = this.db.prepare(sql);
    const rows = (subscriberId ? stmt.all(subscriberId) : stmt.all()) as Array<Record<string, unknown>>;
    return rows.map(mapLicense);
  }

  getStats(): VendorStats {
    const subs = this.listSubscribers();
    const totalLicensesIssued = (
      this.db.prepare('SELECT COUNT(*) AS count FROM issued_licenses').get() as { count: number }
    ).count;

    let activeSubscribers = 0;
    let trialSubscribers = 0;
    let expiringSoonSubscribers = 0;
    let suspendedSubscribers = 0;
    let expiredSubscribers = 0;
    let totalRevenue = 0;

    for (const s of subs) {
      totalRevenue += s.pricePaid;
      if (s.status === 'active') activeSubscribers += 1;
      if (s.status === 'trial') trialSubscribers += 1;
      if (s.status === 'suspended') suspendedSubscribers += 1;
      if (s.status === 'expired') expiredSubscribers += 1;
      if (
        (s.status === 'active' || s.status === 'trial') &&
        s.daysRemaining !== null &&
        s.daysRemaining >= 0 &&
        s.daysRemaining <= 15
      ) {
        expiringSoonSubscribers += 1;
      }
    }

    return {
      totalSubscribers: subs.length,
      activeSubscribers,
      trialSubscribers,
      expiringSoonSubscribers,
      suspendedSubscribers,
      expiredSubscribers,
      totalLicensesIssued,
      totalRevenue
    };
  }
}
