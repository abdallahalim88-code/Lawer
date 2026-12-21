import type { DatabaseSync } from 'node:sqlite';
import {
  resolveUserPermissions,
  type ActiveSessionInfo,
  type DemoUser,
  type UserPermissions,
  type UserRole
} from '../../../shared/types.ts';

export function detectDeviceInfo(userAgent?: string): { deviceType: 'desktop' | 'mobile'; deviceLabel: string } {
  const ua = (userAgent || '').trim();
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  const deviceType: 'desktop' | 'mobile' = isMobile ? 'mobile' : 'desktop';

  let os = '';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  const parts = [os, browser].filter(Boolean);
  const deviceLabel =
    parts.length > 0 ? parts.join(' • ') : deviceType === 'mobile' ? 'هاتف محمول' : 'جهاز كمبيوتر';
  return { deviceType, deviceLabel };
}
import {
  validateDemoUserInput,
  validateLoginInput,
  type DemoUserInput
} from '../../../shared/validation.ts';
import { generateSessionToken, hashPassword, verifyPassword } from '../db/auth.ts';
import { AppError, generateId, todayIsoDate } from './helpers.ts';

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  specialty: string;
  is_active: number;
  allow_mobile_access?: number;
  is_hidden?: number;
  permissions_json?: string;
  created_at: string;
}

function parsePermissionsJson(role: UserRole, raw?: string): UserPermissions {
  if (!raw || !raw.trim()) {
    return resolveUserPermissions(role, null);
  }
  try {
    return resolveUserPermissions(role, JSON.parse(raw) as Partial<UserPermissions>);
  } catch {
    return resolveUserPermissions(role, null);
  }
}

function mapUserRow(row: UserRow): DemoUser {
  return {
    id: row.id,
    username: row.username ?? '',
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    specialty: row.specialty,
    isActive: row.is_active === 1,
    allowMobileAccess: (row.allow_mobile_access ?? 1) === 1,
    isHidden: row.is_hidden === 1,
    permissions: parsePermissionsJson(row.role, row.permissions_json),
    createdAt: row.created_at
  };
}

export class UsersRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(includeHidden = false): DemoUser[] {
    const sql = includeHidden
      ? 'SELECT * FROM users ORDER BY created_at ASC, full_name ASC'
      : 'SELECT * FROM users WHERE COALESCE(is_hidden, 0) = 0 ORDER BY created_at ASC, full_name ASC';
    const rows = this.db.prepare(sql).all() as unknown as UserRow[];

    return rows.map(mapUserRow);
  }

  getById(id: string, includeHidden = false): DemoUser | null {
    const sql = includeHidden
      ? 'SELECT * FROM users WHERE id = ?'
      : 'SELECT * FROM users WHERE id = ? AND COALESCE(is_hidden, 0) = 0';
    const row = this.db.prepare(sql).get(id) as unknown as UserRow | undefined;
    return row ? mapUserRow(row) : null;
  }

  pruneExpiredSessions(): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  }

  authenticate(
    username: string,
    password: string,
    deviceOptions?: {
      deviceType?: 'desktop' | 'mobile';
      deviceId?: string;
      deviceLabel?: string;
      maxDesktopDevices?: number | null;
      maxMobileDevices?: number | null;
    }
  ): { token: string; user: DemoUser } {
    const validation = validateLoginInput({ username, password });
    if (!validation.valid) {
      throw new AppError('يرجى إدخال اسم المستخدم وكلمة المرور', 400, validation.errors);
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE lower(username) = lower(?)')
      .get(username.trim()) as unknown as UserRow | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new AppError('اسم المستخدم أو كلمة المرور غير صحيحة', 401);
    }

    if (row.is_active !== 1) {
      throw new AppError('هذا الحساب موقوف حاليًا. يرجى مراجعة مدير المكتب.', 403);
    }

    this.pruneExpiredSessions();

    const deviceType: 'desktop' | 'mobile' = deviceOptions?.deviceType === 'mobile' ? 'mobile' : 'desktop';
    const rawDeviceId = (deviceOptions?.deviceId || '').trim();
    const deviceId = rawDeviceId || `dev_${deviceType}_${row.id}_${generateId('d').slice(-6)}`;
    const deviceLabel =
      (deviceOptions?.deviceLabel || '').trim() || (deviceType === 'mobile' ? 'هاتف محمول' : 'جهاز كمبيوتر');

    // Enforce mobile access policy & per-device-type subscription limits (maintenance accounts are always exempt)
    if (row.role !== 'maintenance') {
      if (deviceType === 'mobile') {
        if (!this.isMobileAccessEnabled()) {
          throw new AppError(
            'تم إيقاف التشغيل على الموبايل حاليًا من قِبل مدير المكتب. يرجى مراجعة إدارة المكتب لتفعيله.',
            403
          );
        }
        if ((row.allow_mobile_access ?? 1) !== 1) {
          throw new AppError(
            'تم إيقاف صلاحية الدخول من الموبايل لهذا الحساب من قِبل مدير المكتب.',
            403
          );
        }
      }

      const cap =
        deviceType === 'mobile' ? deviceOptions?.maxMobileDevices : deviceOptions?.maxDesktopDevices;

      if (typeof cap === 'number' && Number.isFinite(cap)) {
        if (cap === 0) {
          throw new AppError(
            deviceType === 'mobile'
              ? 'الدخول من الموبايل غير مفعّل ضمن باقة هذا المكتب. يرجى التواصل مع المطور لتفعيل أجهزة الموبايل.'
              : 'الدخول من أجهزة الكمبيوتر غير مفعّل ضمن باقة هذا المكتب.',
            403
          );
        }

        const existingSameDevice = rawDeviceId
          ? (this.db
              .prepare(
                `SELECT s.token
                 FROM sessions s
                 JOIN users u ON u.id = s.user_id
                 WHERE s.device_id = ? AND s.device_type = ? AND u.role != 'maintenance'
                 LIMIT 1`
              )
              .get(rawDeviceId, deviceType) as { token?: string } | undefined)
          : undefined;

        if (!existingSameDevice) {
          const activeCountRow = this.db
            .prepare(
              `SELECT COUNT(DISTINCT COALESCE(NULLIF(s.device_id, ''), s.token)) AS count
               FROM sessions s
               JOIN users u ON u.id = s.user_id
               WHERE s.device_type = ? AND s.expires_at > ? AND u.role != 'maintenance'`
            )
            .get(deviceType, new Date().toISOString()) as { count: number };

          if (activeCountRow.count >= cap) {
            throw new AppError(
              deviceType === 'mobile'
                ? `تم الوصول للحد الأقصى لأجهزة الموبايل المسموح بها (${cap}). قم بإنهاء جلسة جهاز قديم من الإعدادات أو تواصل مع المطور لزيادة العدد.`
                : `تم الوصول للحد الأقصى لأجهزة الكمبيوتر المسموح بها (${cap}). قم بإنهاء جلسة جهاز قديم من الإعدادات أو تواصل مع المطور لزيادة العدد.`,
              403
            );
          }
        }
      }

      // Replace old session on the exact same browser/device to avoid ghost slots when switching users
      if (rawDeviceId) {
        this.db
          .prepare(
            `DELETE FROM sessions
             WHERE device_id = ? AND device_type = ?
               AND user_id IN (SELECT id FROM users WHERE role != 'maintenance')`
          )
          .run(rawDeviceId, deviceType);
      }
    }

    const token = generateSessionToken();
    const sessionId = generateId('sid');
    const now = new Date();
    const nowIso = now.toISOString();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    this.db
      .prepare(
        `INSERT INTO sessions (token, session_id, user_id, device_type, device_id, device_label, created_at, last_seen_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(token, sessionId, row.id, deviceType, deviceId, deviceLabel, nowIso, nowIso, expires.toISOString());

    return { token, user: mapUserRow(row) };
  }

  getUserBySessionToken(token: string): DemoUser | null {
    if (!token || !token.trim()) {
      return null;
    }

    const sessionRow = this.db
      .prepare(
        `SELECT u.*, s.expires_at, s.last_seen_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token.trim()) as (UserRow & { expires_at: string; last_seen_at?: string }) | undefined;

    if (!sessionRow) {
      return null;
    }

    if (Date.parse(sessionRow.expires_at) <= Date.now()) {
      this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token.trim());
      return null;
    }

    if (sessionRow.is_active !== 1) {
      return null;
    }

    const nowMs = Date.now();
    const lastMs = sessionRow.last_seen_at ? Date.parse(sessionRow.last_seen_at) : 0;
    if (!lastMs || Number.isNaN(lastMs) || nowMs - lastMs > 60 * 1000) {
      try {
        this.db
          .prepare('UPDATE sessions SET last_seen_at = ? WHERE token = ?')
          .run(new Date(nowMs).toISOString(), token.trim());
      } catch {
        // ignore read-only touch errors
      }
    }

    return mapUserRow(sessionRow);
  }

  listActiveSessions(currentToken?: string): ActiveSessionInfo[] {
    this.pruneExpiredSessions();
    const rows = this.db
      .prepare(
        `SELECT s.token, s.session_id, s.user_id, s.device_type, s.device_id, s.device_label,
                s.created_at, s.last_seen_at, s.expires_at,
                u.username, u.full_name, u.role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE COALESCE(u.is_hidden, 0) = 0
         ORDER BY s.last_seen_at DESC, s.created_at DESC`
      )
      .all() as Array<{
      token: string;
      session_id: string;
      user_id: string;
      device_type: string;
      device_id: string;
      device_label: string;
      created_at: string;
      last_seen_at: string;
      expires_at: string;
      username: string;
      full_name: string;
      role: UserRole;
    }>;

    return rows.map((r) => ({
      id: r.session_id || r.token.slice(0, 10),
      userId: r.user_id,
      username: r.username,
      fullName: r.full_name,
      role: r.role,
      deviceType: r.device_type === 'mobile' ? 'mobile' : 'desktop',
      deviceId: r.device_id || '',
      deviceLabel: r.device_label || (r.device_type === 'mobile' ? 'هاتف محمول' : 'جهاز كمبيوتر'),
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at || r.created_at,
      expiresAt: r.expires_at,
      isCurrent: Boolean(currentToken && r.token === currentToken.trim())
    }));
  }

  revokeSessionById(sessionId: string): void {
    const clean = (sessionId || '').trim();
    if (!clean) {
      throw new AppError('معرّف الجلسة غير صالح', 400);
    }
    const row = this.db
      .prepare('SELECT token FROM sessions WHERE session_id = ?')
      .get(clean) as { token?: string } | undefined;
    if (!row) {
      throw new AppError('الجلسة غير موجودة أو منتهية بالفعل', 404);
    }
    this.db.prepare('DELETE FROM sessions WHERE session_id = ?').run(clean);
  }

  getUsageCounts(): { activeUsers: number; activeDesktopSessions: number; activeMobileSessions: number } {
    this.pruneExpiredSessions();
    const nowIso = new Date().toISOString();
    const activeUsers = (
      this.db
        .prepare("SELECT COUNT(*) AS count FROM users WHERE COALESCE(is_hidden, 0) = 0 AND is_active = 1 AND role != 'maintenance'")
        .get() as { count: number }
    ).count;
    const activeDesktopSessions = (
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT COALESCE(NULLIF(s.device_id, ''), s.token)) AS count
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.device_type = 'desktop' AND s.expires_at > ? AND u.role != 'maintenance'`
        )
        .get(nowIso) as { count: number }
    ).count;
    const activeMobileSessions = (
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT COALESCE(NULLIF(s.device_id, ''), s.token)) AS count
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.device_type = 'mobile' AND s.expires_at > ? AND u.role != 'maintenance'`
        )
        .get(nowIso) as { count: number }
    ).count;
    return { activeUsers, activeDesktopSessions, activeMobileSessions };
  }

  deleteSession(token: string): void {
    if (!token) return;
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token.trim());
  }

  changePassword(userId: string, currentPassword: string, newPassword: string, keepSessionToken?: string): void {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow | undefined;
    if (!row) {
      throw new AppError('المستخدم غير موجود', 404);
    }
    if (!verifyPassword(currentPassword, row.password_hash)) {
      throw new AppError('كلمة المرور الحالية غير صحيحة', 400, { currentPassword: 'كلمة المرور الحالية غير صحيحة' });
    }
    if (!newPassword || newPassword.length < 6) {
      throw new AppError('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل', 400, {
        newPassword: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'
      });
    }

    const newHash = hashPassword(newPassword);
    this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, userId);
    if (keepSessionToken) {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, keepSessionToken.trim());
    } else {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    }
  }

  create(input: DemoUserInput & { isActive?: boolean }): DemoUser {
    if ((input.role as string) === 'maintenance') {
      throw new AppError('لا يمكن إنشاء حساب صيانة عبر إدارة المستخدمين', 403);
    }

    const validation = validateDemoUserInput(input, { requireCredentials: true, requirePassword: true });
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات المستخدم المدخلة', 400, validation.errors);
    }

    const username = input.username!.trim();
    const dupUsername = this.db
      .prepare('SELECT id FROM users WHERE lower(username) = lower(?)')
      .get(username);
    if (dupUsername) {
      throw new AppError('اسم المستخدم مستخدم مسبقًا', 409, { username: 'اسم المستخدم مسجل بالفعل' });
    }

    const dup = this.db.prepare('SELECT id FROM users WHERE email = ?').get(input.email.trim());
    if (dup) {
      throw new AppError('البريد الإلكتروني مستخدم مسبقًا', 409, { email: 'البريد مستخدم لمستخدم آخر' });
    }

    const id = generateId('usr');
    const createdAt = todayIsoDate();
    const passwordHash = hashPassword(input.password!);
    const resolvedPermissions = resolveUserPermissions(input.role, input.permissions);

    this.db
      .prepare(
        `INSERT INTO users (id, username, password_hash, full_name, email, phone, role, specialty, is_active, permissions_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        username,
        passwordHash,
        input.fullName.trim(),
        input.email.trim(),
        input.phone?.trim() ?? '',
        input.role,
        input.specialty?.trim() ?? '',
        input.isActive === false ? 0 : 1,
        JSON.stringify(resolvedPermissions),
        createdAt
      );

    return this.getById(id)!;
  }

  update(
    id: string,
    input: DemoUserInput & { isActive?: boolean },
    options?: { byMaintenance?: boolean }
  ): DemoUser {
    const existingRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow | undefined;
    if (!existingRow || existingRow.is_hidden === 1 || existingRow.role === 'maintenance') {
      throw new AppError('المستخدم غير موجود', 404);
    }
    if ((input.role as string) === 'maintenance') {
      throw new AppError('لا يمكن تعيين صلاحية الصيانة عبر إدارة المستخدمين', 403);
    }
    const existing = mapUserRow(existingRow);

    const validation = validateDemoUserInput(input, { requireCredentials: Boolean(input.username !== undefined) });
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات المستخدم المدخلة', 400, validation.errors);
    }

    const nextUsername = input.username?.trim() || existing.username;
    if (nextUsername) {
      const dupUsername = this.db
        .prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?')
        .get(nextUsername, id);
      if (dupUsername) {
        throw new AppError('اسم المستخدم مستخدم لمستخدم آخر', 409, { username: 'اسم المستخدم مسجل بالفعل' });
      }
    }

    const dup = this.db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(input.email.trim(), id);
    if (dup) {
      throw new AppError('البريد الإلكتروني مستخدم لمستخدم آخر', 409, { email: 'البريد مستخدم لمستخدم آخر' });
    }

    if (!options?.byMaintenance && existing.role === 'admin' && (input.role !== 'admin' || input.isActive === false)) {
      const activeAdmins = (
        this.db
          .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?")
          .get(id) as { count: number }
      ).count;
      if (activeAdmins === 0) {
        throw new AppError('يجب الإبقاء على مدير نشط واحد على الأقل في النظام.', 409);
      }
    }

    const nextPasswordHash =
      input.password && input.password.length > 0 ? hashPassword(input.password) : existingRow.password_hash;
    const nextPermissions =
      input.permissions !== undefined
        ? resolveUserPermissions(input.role, input.permissions)
        : resolveUserPermissions(input.role, existing.permissions);
    const nextIsActive = input.isActive === false ? 0 : 1;

    this.db
      .prepare(
        `UPDATE users
         SET username = ?, password_hash = ?, full_name = ?, email = ?, phone = ?, role = ?, specialty = ?, is_active = ?, permissions_json = ?
         WHERE id = ?`
      )
      .run(
        nextUsername,
        nextPasswordHash,
        input.fullName.trim(),
        input.email.trim(),
        input.phone?.trim() ?? '',
        input.role,
        input.specialty?.trim() ?? '',
        nextIsActive,
        JSON.stringify(nextPermissions),
        id
      );

    if (nextIsActive === 0) {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    } else if (input.password && input.password.length > 0) {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    }

    return this.getById(id)!;
  }

  isMobileAccessEnabled(): boolean {
    try {
      const row = this.db
        .prepare('SELECT mobile_access_enabled FROM office_settings LIMIT 1')
        .get() as { mobile_access_enabled?: number } | undefined;
      if (!row) return true;
      return (row.mobile_access_enabled ?? 1) === 1;
    } catch {
      return true;
    }
  }

  setMobileAccessEnabled(enabled: boolean): boolean {
    const val = enabled ? 1 : 0;
    this.db.prepare('UPDATE office_settings SET mobile_access_enabled = ?, updated_at = ?').run(val, new Date().toISOString());
    if (!enabled) {
      this.db
        .prepare(
          `DELETE FROM sessions
           WHERE device_type = 'mobile'
             AND user_id IN (SELECT id FROM users WHERE role != 'maintenance')`
        )
        .run();
    }
    return enabled;
  }

  setMobileAccessForUser(id: string, allowed: boolean): DemoUser {
    const existingRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow | undefined;
    if (!existingRow || existingRow.is_hidden === 1 || existingRow.role === 'maintenance') {
      throw new AppError('المستخدم غير موجود', 404);
    }
    const val = allowed ? 1 : 0;
    this.db.prepare('UPDATE users SET allow_mobile_access = ? WHERE id = ?').run(val, id);
    if (!allowed) {
      this.db
        .prepare("DELETE FROM sessions WHERE user_id = ? AND device_type = 'mobile'")
        .run(id);
    }
    const updated = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
    return mapUserRow(updated);
  }

  setActiveStatus(id: string, isActive: boolean, options?: { byMaintenance?: boolean }): DemoUser {
    const existingRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow | undefined;
    if (!existingRow || existingRow.is_hidden === 1 || existingRow.role === 'maintenance') {
      throw new AppError('المستخدم غير موجود', 404);
    }

    if (!isActive && !options?.byMaintenance && existingRow.role === 'admin') {
      const activeAdmins = (
        this.db
          .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?")
          .get(id) as { count: number }
      ).count;
      if (activeAdmins === 0) {
        throw new AppError('يجب الإبقاء على مدير نشط واحد على الأقل في النظام.', 409);
      }
    }

    this.db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
    if (!isActive) {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    }
    return this.getById(id)!;
  }

  delete(id: string, options?: { byMaintenance?: boolean }): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('المستخدم غير موجود', 404);
    }

    if (!options?.byMaintenance && existing.role === 'admin') {
      const otherAdmins = (
        this.db
          .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?")
          .get(id) as { count: number }
      ).count;
      if (otherAdmins === 0) {
        throw new AppError('لا يمكن حذف آخر مدير نشط في الإعدادات.', 409);
      }
    }

    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
  }
}
