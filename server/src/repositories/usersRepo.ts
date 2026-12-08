import type { DatabaseSync } from 'node:sqlite';
import type { DemoUser, UserRole } from '../../../shared/types.ts';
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
  is_hidden?: number;
  created_at: string;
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
    isHidden: row.is_hidden === 1,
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

  authenticate(username: string, password: string): { token: string; user: DemoUser } {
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

    const token = generateSessionToken();
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    this.db
      .prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(token, row.id, now.toISOString(), expires.toISOString());

    return { token, user: mapUserRow(row) };
  }

  getUserBySessionToken(token: string): DemoUser | null {
    if (!token || !token.trim()) {
      return null;
    }

    const sessionRow = this.db
      .prepare(
        `SELECT u.*, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token.trim()) as (UserRow & { expires_at: string }) | undefined;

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

    return mapUserRow(sessionRow);
  }

  deleteSession(token: string): void {
    if (!token) return;
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token.trim());
  }

  changePassword(userId: string, currentPassword: string, newPassword: string): void {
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

    this.db
      .prepare(
        `INSERT INTO users (id, username, password_hash, full_name, email, phone, role, specialty, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        createdAt
      );

    return this.getById(id)!;
  }

  update(id: string, input: DemoUserInput & { isActive?: boolean }): DemoUser {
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

    if (existing.role === 'admin' && (input.role !== 'admin' || input.isActive === false)) {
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

    this.db
      .prepare(
        `UPDATE users
         SET username = ?, password_hash = ?, full_name = ?, email = ?, phone = ?, role = ?, specialty = ?, is_active = ?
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
        input.isActive === false ? 0 : 1,
        id
      );

    return this.getById(id)!;
  }

  delete(id: string): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('المستخدم غير موجود', 404);
    }

    if (existing.role === 'admin') {
      const otherAdmins = (
        this.db
          .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?")
          .get(id) as { count: number }
      ).count;
      if (otherAdmins === 0) {
        throw new AppError('لا يمكن حذف آخر مدير نشط في الإعدادات.', 409);
      }
    }

    this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
  }
}
