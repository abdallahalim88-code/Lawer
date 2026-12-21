import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  hasUserPermission,
  isTrialPlan,
  TRIAL_PLAN_LIMITS,
  UPGRADE_CONTACT,
  type DemoUser,
  type LicenseStatus,
  type UserPermissionKey
} from '../../shared/types.ts';
import { clearBusinessDataAndResetCounters, factoryResetForDistribution, seedDemoData } from './db/seed.ts';
import { AccountsRepository } from './repositories/accountsRepo.ts';
import { AdminWorksRepository } from './repositories/adminWorksRepo.ts';
import { ArchiveRepository } from './repositories/archiveRepo.ts';
import { BackupManager } from './repositories/backupManager.ts';
import { CasesRepository } from './repositories/casesRepo.ts';
import { ClientsRepository } from './repositories/clientsRepo.ts';
import { DashboardRepository } from './repositories/dashboardRepo.ts';
import { HearingsRepository } from './repositories/hearingsRepo.ts';
import { AppError } from './repositories/helpers.ts';
import { PoaRepository } from './repositories/poaRepo.ts';
import { SettingsRepository } from './repositories/settingsRepo.ts';
import { TasksRepository } from './repositories/tasksRepo.ts';
import { TermsRepository } from './repositories/termsRepo.ts';
import { UsersRepository, detectDeviceInfo } from './repositories/usersRepo.ts';
import { TunnelManager } from './services/tunnelManager.ts';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

const SESSION_COOKIE_NAME = 'law_office_session';

type TrialResourceKey = 'cases' | 'clients' | 'poas' | 'adminWorks' | 'users';

const TRIAL_QUOTA_SPECS: Record<
  TrialResourceKey,
  { query: string; limit: number; unitLabel: string }
> = {
  cases: {
    query: 'SELECT COUNT(*) AS count FROM cases',
    limit: TRIAL_PLAN_LIMITS.cases,
    unitLabel: `${TRIAL_PLAN_LIMITS.cases} قضايا`
  },
  clients: {
    query: 'SELECT COUNT(*) AS count FROM clients',
    limit: TRIAL_PLAN_LIMITS.clients,
    unitLabel: `${TRIAL_PLAN_LIMITS.clients} عملاء`
  },
  poas: {
    query: 'SELECT COUNT(*) AS count FROM powers_of_attorney',
    limit: TRIAL_PLAN_LIMITS.poas,
    unitLabel: `${TRIAL_PLAN_LIMITS.poas} توكيلات`
  },
  adminWorks: {
    query: 'SELECT COUNT(*) AS count FROM admin_works',
    limit: TRIAL_PLAN_LIMITS.adminWorks,
    unitLabel: `${TRIAL_PLAN_LIMITS.adminWorks} أعمال إدارية`
  },
  users: {
    query: "SELECT COUNT(*) AS count FROM users WHERE COALESCE(is_hidden, 0) = 0 AND is_active = 1 AND role != 'maintenance'",
    limit: TRIAL_PLAN_LIMITS.users,
    unitLabel: 'مستخدم واحد فقط'
  }
};

function requirePermission(
  user: DemoUser,
  permission: UserPermissionKey,
  actionLabel: string
): void {
  if (!hasUserPermission(user, permission)) {
    throw new AppError(
      `ليس لديك صلاحية "${actionLabel}". يرجى مراجعة مدير المكتب لمنحك هذه الصلاحية.`,
      403
    );
  }
}

function hasSearchFilters(url: URL, ignoredParams: string[] = []): boolean {
  for (const [key, value] of url.searchParams.entries()) {
    if (ignoredParams.includes(key)) continue;
    if (value && value !== 'all') return true;
  }
  return false;
}

function enforceTrialQuota(
  db: DatabaseSync,
  licenseStatus: LicenseStatus,
  resource: TrialResourceKey
): void {
  if (!isTrialPlan(licenseStatus.plan)) {
    return;
  }
  const spec = TRIAL_QUOTA_SPECS[resource];
  const currentCount = (db.prepare(spec.query).get() as { count: number }).count;
  if (currentCount >= spec.limit) {
    throw new AppError(
      `تم الوصول إلى الحد الأقصى في النسخة التجريبية (TRIAL): بحد أقصى ${spec.unitLabel}. للترقية إلى باقة PRO المفتوحة بلا حدود، يرجى التواصل مع المطور (${UPGRADE_CONTACT.name} - ${UPGRADE_CONTACT.phone}).`,
      403
    );
  }
}

export interface ApiResponsePayload {
  statusCode: number;
  data: unknown;
  cookies?: string[];
  binary?: {
    buffer: Buffer;
    contentType: string;
    filename: string;
  };
}

export interface RequestContext {
  sessionToken?: string;
  isHttps?: boolean;
  userAgent?: string;
  deviceId?: string;
}

function getLocalLanIp(): string {
  const nics = os.networkInterfaces();
  for (const entries of Object.values(nics)) {
    for (const item of entries ?? []) {
      if (item.family === 'IPv4' && !item.internal && !item.address.startsWith('169.254.')) {
        return item.address;
      }
    }
  }
  return '127.0.0.1';
}

function enforceMaxUsersQuota(
  db: DatabaseSync,
  licenseStatus: LicenseStatus,
  excludeUserId?: string
): void {
  const maxUsers = licenseStatus.maxUsers;
  if (typeof maxUsers !== 'number' || !Number.isFinite(maxUsers) || maxUsers <= 0) {
    return;
  }
  const count = excludeUserId
    ? (
        db
          .prepare(
            "SELECT COUNT(*) AS count FROM users WHERE COALESCE(is_hidden, 0) = 0 AND is_active = 1 AND role != 'maintenance' AND id != ?"
          )
          .get(excludeUserId) as { count: number }
      ).count
    : (
        db
          .prepare(
            "SELECT COUNT(*) AS count FROM users WHERE COALESCE(is_hidden, 0) = 0 AND is_active = 1 AND role != 'maintenance'"
          )
          .get() as { count: number }
      ).count;

  if (count >= maxUsers) {
    throw new AppError(
      `تم الوصول للحد الأقصى للمستخدمين النشطين ضمن اشتراك هذا المكتب (${maxUsers} مستخدم). يرجى التواصل مع المطور (${UPGRADE_CONTACT.name} - ${UPGRADE_CONTACT.phone}) لزيادة عدد المستخدمين.`,
      403
    );
  }
}

function parseSessionTokenFromHeaders(req: http.IncomingMessage): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (typeof cookieHeader === 'string') {
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const key = part.slice(0, idx).trim();
        if (key === SESSION_COOKIE_NAME) {
          const rawVal = part.slice(idx + 1).trim();
          try {
            return decodeURIComponent(rawVal);
          } catch {
            return rawVal;
          }
        }
      }
    }
  }
  return '';
}

function buildSessionCookie(token: string, isHttps?: boolean, maxAgeSeconds = 7 * 24 * 60 * 60): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown, cookies?: string[]): void {
  const headers: http.OutgoingHttpHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
  if (cookies && cookies.length > 0) {
    headers['Set-Cookie'] = cookies;
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(data));
}

function sendBinary(
  res: http.ServerResponse,
  statusCode: number,
  binary: NonNullable<ApiResponsePayload['binary']>,
  cookies?: string[]
): void {
  const headers: http.OutgoingHttpHeaders = {
    'Content-Type': binary.contentType,
    'Content-Disposition': `attachment; filename="${binary.filename}"`,
    'Content-Length': binary.buffer.length,
    'Cache-Control': 'no-store'
  };
  if (cookies && cookies.length > 0) {
    headers['Set-Cookie'] = cookies;
  }
  res.writeHead(statusCode, headers);
  res.end(binary.buffer);
}

async function readJsonBody(req: http.IncomingMessage, maxBytes = 1024 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new AppError('حجم البيانات المرسلة يتجاوز الحد المسموح', 413);
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new AppError('صيغة JSON غير صالحة', 400);
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('تعذر قراءة بيانات الطلب (JSON غير صالح)', 400);
  }
}

function tryServeStatic(res: http.ServerResponse, staticDir: string, pathname: string): boolean {
  const resolvedDir = path.resolve(staticDir);
  if (!fs.existsSync(resolvedDir)) {
    return false;
  }

  const requestedPath = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, '');
  let fullPath = path.resolve(resolvedDir, safePath.replace(/^[/\\]+/, ''));

  const isInside = fullPath === resolvedDir || fullPath.startsWith(`${resolvedDir}${path.sep}`);
  if (!isInside || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    fullPath = path.join(resolvedDir, 'index.html');
  }

  if (!fs.existsSync(fullPath)) {
    return false;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const baseName = path.basename(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const cacheControl =
    ext === '.html' || ext === '.webmanifest' || baseName === 'sw.js'
      ? 'no-cache'
      : fullPath.includes(`${path.sep}assets${path.sep}`)
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600';
  res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': cacheControl });
  const stream = fs.createReadStream(fullPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'تعذر قراءة الملف المطلوب' });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
  return true;
}

const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILURES = 20;
const loginFailures = new Map<string, number[]>();

function isLoginRateLimited(key: string): boolean {
  const now = Date.now();
  const list = (loginFailures.get(key) ?? []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  if (list.length === 0) {
    loginFailures.delete(key);
    return false;
  }
  loginFailures.set(key, list);
  return list.length >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const list = (loginFailures.get(key) ?? []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  list.push(now);
  loginFailures.set(key, list);
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

export function createApiRouter(
  db: DatabaseSync,
  options?: { backupDir?: string; port?: number; tunnelUrlFile?: string; tunnelManager?: TunnelManager }
) {
  const clientsRepo = new ClientsRepository(db);
  const casesRepo = new CasesRepository(db);
  const hearingsRepo = new HearingsRepository(db);
  const tasksRepo = new TasksRepository(db);
  const archiveRepo = new ArchiveRepository(db);
  const usersRepo = new UsersRepository(db);
  const dashboardRepo = new DashboardRepository(db);
  const poaRepo = new PoaRepository(db);
  const adminWorksRepo = new AdminWorksRepository(db);
  const accountsRepo = new AccountsRepository(db);
  const settingsRepo = new SettingsRepository(db);
  const termsRepo = new TermsRepository(db);
  const backupManager = new BackupManager(
    db,
    options?.backupDir || path.join(os.tmpdir(), 'sanad-office-backups')
  );

  function readTunnelUrl(): string {
    if (options?.tunnelManager) {
      const managed = options.tunnelManager.getActiveUrl();
      if (managed) return managed;
    }
    const file = options?.tunnelUrlFile?.trim();
    if (!file || !fs.existsSync(file)) return '';
    try {
      return fs.readFileSync(file, 'utf8').trim();
    } catch {
      return '';
    }
  }

  return function dispatch(
    method: string,
    rawUrl: string,
    body: Record<string, unknown> = {},
    context: RequestContext = {}
  ): ApiResponsePayload {
    const url = new URL(rawUrl, 'http://127.0.0.1');
    const pathname = url.pathname;

    try {
      // Health check (Public)
      if (method === 'GET' && pathname === '/api/health') {
        return { statusCode: 200, data: { ok: true, mode: 'production-ready' } };
      }

      // Public White-Label Branding & License Endpoints
      if (method === 'GET' && pathname === '/api/branding') {
        return { statusCode: 200, data: settingsRepo.getBranding() };
      }

      if (method === 'GET' && pathname === '/api/license/status') {
        return { statusCode: 200, data: settingsRepo.getLicenseStatus() };
      }

      if (method === 'POST' && pathname === '/api/license/activate') {
        const serialKey = typeof body.serialKey === 'string' ? body.serialKey : '';
        return { statusCode: 200, data: settingsRepo.activateLicense(serialKey) };
      }

      if (method === 'POST' && pathname === '/api/setup') {
        const lic = settingsRepo.getLicenseStatus();
        if (!lic.valid) {
          return {
            statusCode: 402,
            data: {
              error: 'يجب تفعيل النظام بمفتاح الترخيص قبل إعداد بيانات المكتب.',
              code: 'LICENSE_REQUIRED',
              license: lic
            }
          };
        }
        const detected = detectDeviceInfo(context.userAgent);
        const bodyDeviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
        const result = settingsRepo.completeInitialSetup(body as never, {
          deviceType: detected.deviceType,
          deviceLabel: detected.deviceLabel,
          deviceId: context.deviceId?.trim() || bodyDeviceId || undefined,
          maxDesktopDevices: lic.maxDesktopDevices ?? null,
          maxMobileDevices: lic.maxMobileDevices ?? null
        });
        return {
          statusCode: 200,
          data: { ok: true, branding: result.branding, user: result.user, token: result.token },
          cookies: [buildSessionCookie(result.token, context.isHttps)]
        };
      }

      // Authentication Routes (Public)
      if (method === 'POST' && pathname === '/api/auth/login') {
        const username = typeof body.username === 'string' ? body.username : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const rateKey = username.trim().toLowerCase() || '__empty__';
        if (isLoginRateLimited(rateKey)) {
          throw new AppError('تم تجاوز عدد محاولات الدخول الخاطئة. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.', 429);
        }
        const lic = settingsRepo.getLicenseStatus();
        const detected = detectDeviceInfo(context.userAgent);
        const bodyDeviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
        try {
          const result = usersRepo.authenticate(username, password, {
            deviceType: detected.deviceType,
            deviceLabel: detected.deviceLabel,
            deviceId: context.deviceId?.trim() || bodyDeviceId || undefined,
            maxDesktopDevices: lic.valid ? (lic.maxDesktopDevices ?? null) : null,
            maxMobileDevices: lic.valid ? (lic.maxMobileDevices ?? null) : null
          });
          clearLoginFailures(rateKey);
          return {
            statusCode: 200,
            data: { authenticated: true, user: result.user, token: result.token },
            cookies: [buildSessionCookie(result.token, context.isHttps)]
          };
        } catch (err) {
          if (err instanceof AppError && err.statusCode === 401) {
            recordLoginFailure(rateKey);
          }
          throw err;
        }
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const user = context.sessionToken ? usersRepo.getUserBySessionToken(context.sessionToken) : null;
        return {
          statusCode: 200,
          data: { authenticated: Boolean(user), user }
        };
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        if (context.sessionToken) {
          usersRepo.deleteSession(context.sessionToken);
        }
        return {
          statusCode: 200,
          data: { ok: true },
          cookies: [buildSessionCookie('', context.isHttps, 0)]
        };
      }

      // Enforce mandatory authentication for all protected routes
      const currentUser = context.sessionToken ? usersRepo.getUserBySessionToken(context.sessionToken) : null;
      if (!currentUser) {
        return {
          statusCode: 401,
          data: { error: 'يرجى تسجيل الدخول للوصول إلى النظام', code: 'UNAUTHORIZED' }
        };
      }

      // Enforce Commercial Hardware License (Maintenance admin can always enter to inspect/renew/restore)
      const licenseStatus = settingsRepo.getLicenseStatus();
      if (!licenseStatus.valid && currentUser.role !== 'maintenance') {
        return {
          statusCode: 402,
          data: {
            error: 'النظام غير مفعل أو انتهت صلاحية الترخيص. يرجى إدخال مفتاح التفعيل المرتبط بكود الجهاز.',
            code: 'LICENSE_REQUIRED',
            license: licenseStatus
          }
        };
      }

      // White-Label Office Branding Settings (Admin or Maintenance)
      if (method === 'PUT' && pathname === '/api/settings/branding') {
        if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
          throw new AppError('تعديل إعدادات هوية المكتب مخصص لمدير المكتب أو مهندس الصيانة فقط', 403);
        }
        return { statusCode: 200, data: settingsRepo.updateBranding(body as never) };
      }

      if (method === 'PUT' && pathname === '/api/settings/theme') {
        if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
          throw new AppError('تغيير ثيم المكتب الافتراضي مخصص لمدير المكتب أو مهندس الصيانة فقط', 403);
        }
        return { statusCode: 200, data: settingsRepo.updateTheme(String(body.themeId ?? '')) };
      }

      // Hidden Maintenance Console Endpoints (Maintenance Admin Only)
      if (method === 'POST' && pathname === '/api/license/revoke') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('هذه العملية مخصصة لحساب الصيانة فقط', 403);
        }
        return { statusCode: 200, data: settingsRepo.revokeLicense() };
      }

      if (method === 'GET' && pathname === '/api/maintenance/db-health') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('فحص سلامة قاعدة البيانات مخصص لحساب الصيانة فقط', 403);
        }
        return { statusCode: 200, data: settingsRepo.checkDatabaseIntegrity() };
      }

      if (method === 'POST' && pathname === '/api/maintenance/restore') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('استيراد النسخة الاحتياطية مخصص لحساب الصيانة فقط', 403);
        }
        const base64Data = typeof body.base64Data === 'string' ? body.base64Data : '';
        return { statusCode: 200, data: settingsRepo.restoreDatabaseFromBase64(base64Data, context.sessionToken) };
      }

      if (method === 'POST' && pathname === '/api/maintenance/factory-reset') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('تصفير النظام للتسليم مخصص لحساب الصيانة فقط', 403);
        }
        factoryResetForDistribution(db, { resetTerms: Boolean(body.resetTerms) });
        return {
          statusCode: 200,
          data: {
            ok: true,
            message: 'تم تصفير النظام بالكامل (صفر بيانات) وتجهيزه للتسليم لعميل جديد بنجاح',
            branding: settingsRepo.getBranding(),
            license: settingsRepo.getLicenseStatus(),
            health: settingsRepo.checkDatabaseIntegrity()
          }
        };
      }

      // Dynamic Lookup Terms (Read for any authenticated user; Write for Maintenance Engineer only)
      if (method === 'GET' && pathname === '/api/terms') {
        return { statusCode: 200, data: termsRepo.getAll() };
      }

      if (method === 'POST' && pathname === '/api/maintenance/terms') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('إدارة المصطلحات والقوائم مخصصة لحساب مهندس البرمجة والصيانة فقط', 403);
        }
        return { statusCode: 201, data: termsRepo.create(body as never) };
      }

      if (method === 'POST' && pathname === '/api/maintenance/terms/reset') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('إدارة المصطلحات والقوائم مخصصة لحساب مهندس البرمجة والصيانة فقط', 403);
        }
        return { statusCode: 200, data: termsRepo.resetDefaults() };
      }

      const termMatch = pathname.match(/^\/api\/maintenance\/terms\/([^/]+)$/);
      if (termMatch) {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('إدارة المصطلحات والقوائم مخصصة لحساب مهندس البرمجة والصيانة فقط', 403);
        }
        const termId = decodeURIComponent(termMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: termsRepo.update(termId, body as never) };
        }
        if (method === 'DELETE') {
          termsRepo.delete(termId);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      if (method === 'POST' && pathname === '/api/auth/change-password') {
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        usersRepo.changePassword(currentUser.id, currentPassword, newPassword, context.sessionToken);
        return { statusCode: 200, data: { ok: true, message: 'تم تحديث كلمة المرور بنجاح' } };
      }

      // Database Backup Download (Admin or Maintenance)
      if (method === 'GET' && pathname === '/api/system/backup') {
        if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
          throw new AppError('تحميل النسخة الاحتياطية مخصص لمدير المكتب أو مهندس الصيانة فقط', 403);
        }
        const tempFile = path.join(os.tmpdir(), `law_office_backup_${crypto.randomUUID()}.sqlite`);
        try {
          db.prepare('VACUUM INTO ?').run(tempFile);
          const buffer = fs.readFileSync(tempFile);
          const stamp = new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
          return {
            statusCode: 200,
            data: null,
            binary: {
              buffer,
              contentType: 'application/x-sqlite3',
              filename: `law_office_backup_${stamp}.sqlite`
            }
          };
        } finally {
          if (fs.existsSync(tempFile)) {
            fs.unlinkSync(tempFile);
          }
        }
      }

      // Auto-Backups List, Instant Snapshot, Download, and Restore
      if (pathname === '/api/system/backups') {
        if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
          throw new AppError('إدارة النسخ الاحتياطية مخصصة لمدير المكتب أو مهندس الصيانة فقط', 403);
        }
        if (method === 'GET') {
          return {
            statusCode: 200,
            data: {
              directory: backupManager.getDirectory(),
              items: backupManager.listBackups()
            }
          };
        }
        if (method === 'POST') {
          const created = backupManager.createBackup('manual');
          return {
            statusCode: 201,
            data: {
              ok: true,
              message: `تم حفظ نسخة احتياطية فورية (${created.filename}) بنجاح`,
              created,
              items: backupManager.listBackups()
            }
          };
        }
      }

      const savedBackupDownloadMatch = pathname.match(/^\/api\/system\/backups\/([^/]+)$/);
      if (savedBackupDownloadMatch && method === 'GET') {
        if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
          throw new AppError('تحميل النسخة الاحتياطية مخصص لمدير المكتب أو مهندس الصيانة فقط', 403);
        }
        const filename = decodeURIComponent(savedBackupDownloadMatch[1]);
        const buffer = backupManager.readBackupFile(filename);
        return {
          statusCode: 200,
          data: null,
          binary: {
            buffer,
            contentType: 'application/x-sqlite3',
            filename
          }
        };
      }

      const savedBackupRestoreMatch = pathname.match(/^\/api\/maintenance\/backups\/([^/]+)\/restore$/);
      if (savedBackupRestoreMatch && method === 'POST') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('استعادة النسخة الاحتياطية مخصصة لحساب الصيانة فقط', 403);
        }
        const filename = decodeURIComponent(savedBackupRestoreMatch[1]);
        const buffer = backupManager.readBackupFile(filename);
        const res = settingsRepo.restoreDatabaseFromBase64(buffer.toString('base64'), context.sessionToken);
        return {
          statusCode: 200,
          data: {
            ok: res.ok,
            message: res.message,
            health: settingsRepo.checkDatabaseIntegrity()
          }
        };
      }

      // System Clear Demo Data & Reset Counters (Maintenance Engineer ONLY)
      if (method === 'POST' && pathname === '/api/system/clear-demo') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('تفريغ البيانات وتصفير العداد مخصص لحساب مهندس الصيانة فقط', 403);
        }
        clearBusinessDataAndResetCounters(db);
        return {
          statusCode: 200,
          data: { ok: true, message: 'تم تفريغ البيانات وتصفير العداد ليبدأ التسلسل من (1) بنجاح' }
        };
      }

      if (method === 'POST' && pathname === '/api/demo/reset') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('إعادة تعيين البيانات مخصصة لحساب مهندس الصيانة فقط', 403);
        }
        seedDemoData(db, true);
        return { statusCode: 200, data: { ok: true, message: 'تمت إعادة تعيين البيانات التجريبية بنجاح' } };
      }

      // Dashboard & Global Search
      if (method === 'GET' && pathname === '/api/dashboard') {
        return { statusCode: 200, data: dashboardRepo.getSummary() };
      }

      if (method === 'GET' && pathname === '/api/search') {
        requirePermission(currentUser, 'canSearch', 'البحث');
        const q = url.searchParams.get('q') ?? '';
        return { statusCode: 200, data: dashboardRepo.globalSearch(q) };
      }

      // Clients
      if (pathname === '/api/clients') {
        if (method === 'GET') {
          if (hasSearchFilters(url)) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          return { statusCode: 200, data: clientsRepo.list(url.searchParams.get('search') ?? undefined) };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          enforceTrialQuota(db, licenseStatus, 'clients');
          return { statusCode: 201, data: clientsRepo.create(body as never) };
        }
      }

      // Office Overview Report (All Clients & All Cases)
      if (method === 'GET' && pathname === '/api/reports/overview') {
        requirePermission(currentUser, 'canPrint', 'الطباعة والتقارير');
        const allClients = clientsRepo.list();
        const allCases = casesRepo.list();
        const allPoas = poaRepo.list();
        const allAdminWorks = adminWorksRepo.list();
        const accountsData = accountsRepo.listWithSummary();
        const allDocuments = archiveRepo.listDocuments();

        const poaCountByClient = new Map<string, number>();
        for (const p of allPoas) {
          if (p.clientId) {
            poaCountByClient.set(p.clientId, (poaCountByClient.get(p.clientId) ?? 0) + 1);
          }
        }

        const feesByClient = new Map<string, { agreed: number; collected: number }>();
        for (const entry of accountsData.entries) {
          if (!entry.clientId) continue;
          const cur = feesByClient.get(entry.clientId) ?? { agreed: 0, collected: 0 };
          if (entry.entryType === 'fee_agreement') cur.agreed += entry.amount;
          if (entry.entryType === 'payment_received') cur.collected += entry.amount;
          feesByClient.set(entry.clientId, cur);
        }

        const clientRows = allClients.map((client) => {
          const fees = feesByClient.get(client.id) ?? { agreed: 0, collected: 0 };
          return {
            ...client,
            poasCount: poaCountByClient.get(client.id) ?? 0,
            totalFeesAgreed: fees.agreed,
            totalCollected: fees.collected,
            remainingFees: Math.max(0, fees.agreed - fees.collected)
          };
        });

        return {
          statusCode: 200,
          data: {
            generatedAt: new Date().toISOString(),
            stats: {
              totalClients: allClients.length,
              totalCases: allCases.length,
              openCases: allCases.filter((c) => c.status === 'open').length,
              pendingCases: allCases.filter((c) => c.status === 'pending').length,
              closedCases: allCases.filter((c) => c.status === 'closed').length,
              totalPoas: allPoas.length,
              totalAdminWorks: allAdminWorks.length,
              totalDocuments: allDocuments.length,
              totalFeesAgreed: accountsData.summary.totalFeesAgreed,
              totalCollected: accountsData.summary.totalCollected,
              remainingFees: accountsData.summary.remainingFees
            },
            clients: clientRows,
            cases: allCases
          }
        };
      }

      // Single Client Full Report
      const clientReportMatch = pathname.match(/^\/api\/clients\/([^/]+)\/report$/);
      if (clientReportMatch && method === 'GET') {
        requirePermission(currentUser, 'canPrint', 'الطباعة والتقارير');
        const id = decodeURIComponent(clientReportMatch[1]);
        const client = clientsRepo.getById(id);
        if (!client) throw new AppError('العميل غير موجود', 404);
        const clientCases = casesRepo.list({ clientId: id });
        const caseIds = new Set(clientCases.map((c) => c.id));
        const clientHearings = hearingsRepo.list({}).filter((h) => caseIds.has(h.caseId));
        const clientPoas = poaRepo.list({ clientId: id });
        const clientAdminWorks = adminWorksRepo
          .list({})
          .filter((w) => w.clientId === id || (w.caseId ? caseIds.has(w.caseId) : false));
        const clientAccounts = accountsRepo.listWithSummary({ clientId: id });
        const clientDocuments = archiveRepo.listDocuments({ clientId: id });
        return {
          statusCode: 200,
          data: {
            client,
            cases: clientCases,
            hearings: clientHearings,
            poas: clientPoas,
            adminWorks: clientAdminWorks,
            accountEntries: clientAccounts.entries,
            accountsSummary: clientAccounts.summary,
            documents: clientDocuments,
            generatedAt: new Date().toISOString()
          }
        };
      }

      const clientMatch = pathname.match(/^\/api\/clients\/([^/]+)$/);
      if (clientMatch) {
        const id = decodeURIComponent(clientMatch[1]);
        if (method === 'GET') {
          const client = clientsRepo.getById(id);
          if (!client) throw new AppError('العميل غير موجود', 404);
          return { statusCode: 200, data: client };
        }
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: clientsRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          clientsRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Cases
      if (method === 'GET' && pathname === '/api/cases/next-paper-number') {
        return { statusCode: 200, data: { nextNumber: casesRepo.getNextPaperNumber() } };
      }

      if (pathname === '/api/cases') {
        if (method === 'GET') {
          if (hasSearchFilters(url, ['clientId'])) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          return {
            statusCode: 200,
            data: casesRepo.list({
              search: url.searchParams.get('search') ?? undefined,
              paperFileNumber: url.searchParams.get('paperFileNumber') ?? undefined,
              caseNumber: url.searchParams.get('caseNumber') ?? undefined,
              court: url.searchParams.get('court') ?? undefined,
              circuit: url.searchParams.get('circuit') ?? undefined,
              archiveLocation: url.searchParams.get('archiveLocation') ?? undefined,
              status: url.searchParams.get('status') ?? undefined,
              caseType: url.searchParams.get('caseType') ?? undefined,
              litigationDegree: url.searchParams.get('litigationDegree') ?? undefined,
              clientId: url.searchParams.get('clientId') ?? undefined,
              lawyer: url.searchParams.get('lawyer') ?? undefined
            })
          };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          enforceTrialQuota(db, licenseStatus, 'cases');
          return { statusCode: 201, data: casesRepo.create(body as never) };
        }
      }

      const caseTimelineMatch = pathname.match(/^\/api\/cases\/([^/]+)\/timeline$/);
      if (caseTimelineMatch && method === 'POST') {
        requirePermission(currentUser, 'canAdd', 'الإضافة');
        const id = decodeURIComponent(caseTimelineMatch[1]);
        return { statusCode: 201, data: casesRepo.addTimelineEntry(id, body as never) };
      }

      const caseMatch = pathname.match(/^\/api\/cases\/([^/]+)$/);
      if (caseMatch) {
        const id = decodeURIComponent(caseMatch[1]);
        if (method === 'GET') {
          const detail = casesRepo.getDetail(id);
          if (!detail) throw new AppError('القضية غير موجودة', 404);
          return { statusCode: 200, data: detail };
        }
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: casesRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          casesRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Hearings
      if (pathname === '/api/hearings') {
        if (method === 'GET') {
          if (hasSearchFilters(url, ['caseId'])) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          const timeFilter = (url.searchParams.get('timeFilter') ?? 'all') as 'all' | 'upcoming' | 'past';
          return {
            statusCode: 200,
            data: hearingsRepo.list({
              caseId: url.searchParams.get('caseId') ?? undefined,
              search: url.searchParams.get('search') ?? undefined,
              timeFilter
            })
          };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          return { statusCode: 201, data: hearingsRepo.create(body as never) };
        }
      }

      const hearingMatch = pathname.match(/^\/api\/hearings\/([^/]+)$/);
      if (hearingMatch) {
        const id = decodeURIComponent(hearingMatch[1]);
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: hearingsRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          hearingsRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Tasks
      if (pathname === '/api/tasks') {
        if (method === 'GET') {
          if (hasSearchFilters(url, ['caseId'])) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          return {
            statusCode: 200,
            data: tasksRepo.list({
              caseId: url.searchParams.get('caseId') ?? undefined,
              status: url.searchParams.get('status') ?? undefined,
              priority: url.searchParams.get('priority') ?? undefined,
              assignee: url.searchParams.get('assignee') ?? undefined,
              search: url.searchParams.get('search') ?? undefined
            })
          };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          return { statusCode: 201, data: tasksRepo.create(body as never) };
        }
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskMatch) {
        const id = decodeURIComponent(taskMatch[1]);
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: tasksRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          tasksRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Archive Hierarchy (Cabinets, Drawers, Folders)
      if (method === 'GET' && pathname === '/api/archive/hierarchy') {
        return { statusCode: 200, data: archiveRepo.getHierarchy() };
      }

      if (pathname === '/api/archive/cabinets' && method === 'POST') {
        requirePermission(currentUser, 'canAdd', 'الإضافة');
        return { statusCode: 201, data: archiveRepo.createCabinet(body as never) };
      }
      const cabinetMatch = pathname.match(/^\/api\/archive\/cabinets\/([^/]+)$/);
      if (cabinetMatch) {
        const id = decodeURIComponent(cabinetMatch[1]);
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: archiveRepo.updateCabinet(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          archiveRepo.deleteCabinet(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      if (pathname === '/api/archive/drawers' && method === 'POST') {
        requirePermission(currentUser, 'canAdd', 'الإضافة');
        return { statusCode: 201, data: archiveRepo.createDrawer(body as never) };
      }
      const drawerMatch = pathname.match(/^\/api\/archive\/drawers\/([^/]+)$/);
      if (drawerMatch) {
        const id = decodeURIComponent(drawerMatch[1]);
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: archiveRepo.updateDrawer(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          archiveRepo.deleteDrawer(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      if (pathname === '/api/archive/folders' && method === 'POST') {
        requirePermission(currentUser, 'canAdd', 'الإضافة');
        return { statusCode: 201, data: archiveRepo.createFolder(body as never) };
      }
      const folderMatch = pathname.match(/^\/api\/archive\/folders\/([^/]+)$/);
      if (folderMatch) {
        const id = decodeURIComponent(folderMatch[1]);
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: archiveRepo.updateFolder(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          archiveRepo.deleteFolder(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Documents
      if (pathname === '/api/documents') {
        if (method === 'GET') {
          if (hasSearchFilters(url, ['caseId', 'clientId', 'folderId', 'drawerId'])) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          return {
            statusCode: 200,
            data: archiveRepo.listDocuments({
              search: url.searchParams.get('search') ?? undefined,
              caseId: url.searchParams.get('caseId') ?? undefined,
              clientId: url.searchParams.get('clientId') ?? undefined,
              docCategory: url.searchParams.get('docCategory') ?? undefined,
              folderId: url.searchParams.get('folderId') ?? undefined,
              drawerId: url.searchParams.get('drawerId') ?? undefined,
              dateFrom: url.searchParams.get('dateFrom') ?? undefined,
              dateTo: url.searchParams.get('dateTo') ?? undefined
            })
          };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          return { statusCode: 201, data: archiveRepo.createDocument(body as never) };
        }
      }

      const documentMatch = pathname.match(/^\/api\/documents\/([^/]+)$/);
      if (documentMatch) {
        const id = decodeURIComponent(documentMatch[1]);
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: archiveRepo.updateDocument(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          archiveRepo.deleteDocument(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Powers of Attorney (التوكيلات)
      if (method === 'GET' && pathname === '/api/poa/next-paper-number') {
        return { statusCode: 200, data: { nextNumber: poaRepo.getNextPaperNumber() } };
      }

      if (pathname === '/api/poa') {
        if (method === 'GET') {
          if (hasSearchFilters(url, ['clientId'])) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          return {
            statusCode: 200,
            data: poaRepo.list({
              search: url.searchParams.get('search') ?? undefined,
              paperFileNumber: url.searchParams.get('paperFileNumber') ?? undefined,
              poaNumber: url.searchParams.get('poaNumber') ?? undefined,
              poaType: url.searchParams.get('poaType') ?? undefined,
              notaryOffice: url.searchParams.get('notaryOffice') ?? undefined,
              status: url.searchParams.get('status') ?? undefined,
              clientId: url.searchParams.get('clientId') ?? undefined,
              archiveLocation: url.searchParams.get('archiveLocation') ?? undefined
            })
          };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          enforceTrialQuota(db, licenseStatus, 'poas');
          return { statusCode: 201, data: poaRepo.create(body as never) };
        }
      }

      const poaMatch = pathname.match(/^\/api\/poa\/([^/]+)$/);
      if (poaMatch) {
        const id = decodeURIComponent(poaMatch[1]);
        if (method === 'GET') {
          const poa = poaRepo.getById(id);
          if (!poa) throw new AppError('التوكيل غير موجود', 404);
          return { statusCode: 200, data: poa };
        }
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: poaRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          poaRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Administrative Works (الأعمال الإدارية)
      if (method === 'GET' && pathname === '/api/admin-works/next-paper-number') {
        return { statusCode: 200, data: { nextNumber: adminWorksRepo.getNextPaperNumber() } };
      }

      if (pathname === '/api/admin-works') {
        if (method === 'GET') {
          if (hasSearchFilters(url)) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          return {
            statusCode: 200,
            data: adminWorksRepo.list({
              search: url.searchParams.get('search') ?? undefined,
              paperFileNumber: url.searchParams.get('paperFileNumber') ?? undefined,
              workType: url.searchParams.get('workType') ?? undefined,
              authority: url.searchParams.get('authority') ?? undefined,
              status: url.searchParams.get('status') ?? undefined,
              assignedTo: url.searchParams.get('assignedTo') ?? undefined,
              archiveLocation: url.searchParams.get('archiveLocation') ?? undefined
            })
          };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          enforceTrialQuota(db, licenseStatus, 'adminWorks');
          return { statusCode: 201, data: adminWorksRepo.create(body as never) };
        }
      }

      const adminWorkMatch = pathname.match(/^\/api\/admin-works\/([^/]+)$/);
      if (adminWorkMatch) {
        const id = decodeURIComponent(adminWorkMatch[1]);
        if (method === 'GET') {
          const item = adminWorksRepo.getById(id);
          if (!item) throw new AppError('العمل الإداري غير موجود', 404);
          return { statusCode: 200, data: item };
        }
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: adminWorksRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          adminWorksRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Accounts (الحسابات)
      if (pathname === '/api/accounts') {
        if (method === 'GET') {
          if (hasSearchFilters(url, ['clientId', 'caseId'])) {
            requirePermission(currentUser, 'canSearch', 'البحث');
          }
          return {
            statusCode: 200,
            data: accountsRepo.listWithSummary({
              search: url.searchParams.get('search') ?? undefined,
              entryType: url.searchParams.get('entryType') ?? undefined,
              clientId: url.searchParams.get('clientId') ?? undefined,
              caseId: url.searchParams.get('caseId') ?? undefined,
              dateFrom: url.searchParams.get('dateFrom') ?? undefined,
              dateTo: url.searchParams.get('dateTo') ?? undefined
            })
          };
        }
        if (method === 'POST') {
          requirePermission(currentUser, 'canAdd', 'الإضافة');
          return { statusCode: 201, data: accountsRepo.create(body as never) };
        }
      }

      const accountMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
      if (accountMatch) {
        const id = decodeURIComponent(accountMatch[1]);
        if (method === 'PUT') {
          requirePermission(currentUser, 'canEdit', 'التحرير والتعديل');
          return { statusCode: 200, data: accountsRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          requirePermission(currentUser, 'canDelete', 'الحذف');
          accountsRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // System Access Info & Mobile QR
      if (method === 'GET' && pathname === '/api/system/access-info') {
        const activePort = options?.port || Number(process.env.PORT || 3001) || 3001;
        const lanIp = getLocalLanIp();
        return {
          statusCode: 200,
          data: {
            lanUrl: `http://${lanIp}:${activePort}`,
            localUrl: `http://127.0.0.1:${activePort}`,
            tunnelUrl: readTunnelUrl(),
            activePort,
            limits: {
              maxUsers: licenseStatus.maxUsers ?? null,
              maxDesktopDevices: licenseStatus.maxDesktopDevices ?? null,
              maxMobileDevices: licenseStatus.maxMobileDevices ?? null,
              maxOfflineDays: licenseStatus.maxOfflineDays ?? null
            },
            usage: usersRepo.getUsageCounts()
          }
        };
      }

      // Admin-only Mobile Access & Online Tunnel Control (Client Admin — NOT Maintenance)
      if (method === 'GET' && pathname === '/api/admin/mobile-access/status') {
        if (currentUser.role !== 'admin') {
          throw new AppError('إدارة التشغيل على الموبايل مخصصة لمدير المكتب فقط', 403);
        }
        const activePort = options?.port ?? Number(process.env.PORT || '3001');
        const lanIp = getLocalLanIp();
        const snap = options?.tunnelManager
          ? options.tunnelManager.getStatus()
          : {
              status: readTunnelUrl() ? ('running' as const) : ('stopped' as const),
              tunnelUrl: readTunnelUrl(),
              cloudflaredAvailable: false,
              managedByServer: false,
              error: '',
              startedAt: null
            };
        return {
          statusCode: 200,
          data: {
            ...snap,
            lanUrl: `http://${lanIp}:${activePort}`,
            localUrl: `http://127.0.0.1:${activePort}`,
            mobileAccessEnabled: usersRepo.isMobileAccessEnabled(),
            licenseMobileLimit: licenseStatus.maxMobileDevices ?? null
          }
        };
      }

      if (method === 'POST' && pathname === '/api/admin/mobile-access/tunnel/start') {
        if (currentUser.role !== 'admin') {
          throw new AppError('تشغيل رابط الموبايل الأونلاين مخصص لمدير المكتب فقط', 403);
        }
        if (licenseStatus.maxMobileDevices === 0) {
          throw new AppError('الدخول من الموبايل غير مفعّل ضمن باقة اشتراك هذا المكتب.', 403);
        }
        if (!options?.tunnelManager) {
          throw new AppError('خدمة إدارة النفق الأونلاين غير متاحة في بيئة التشغيل الحالية.', 400);
        }
        const activePort = options?.port ?? Number(process.env.PORT || '3001');
        const lanIp = getLocalLanIp();
        const snap = options.tunnelManager.start();
        return {
          statusCode: 200,
          data: {
            ...snap,
            lanUrl: `http://${lanIp}:${activePort}`,
            localUrl: `http://127.0.0.1:${activePort}`,
            mobileAccessEnabled: usersRepo.isMobileAccessEnabled(),
            licenseMobileLimit: licenseStatus.maxMobileDevices ?? null
          }
        };
      }

      if (method === 'POST' && pathname === '/api/admin/mobile-access/tunnel/stop') {
        if (currentUser.role !== 'admin') {
          throw new AppError('إيقاف رابط الموبايل الأونلاين مخصص لمدير المكتب فقط', 403);
        }
        if (!options?.tunnelManager) {
          throw new AppError('خدمة إدارة النفق الأونلاين غير متاحة في بيئة التشغيل الحالية.', 400);
        }
        const activePort = options?.port ?? Number(process.env.PORT || '3001');
        const lanIp = getLocalLanIp();
        const snap = options.tunnelManager.stop();
        return {
          statusCode: 200,
          data: {
            ...snap,
            lanUrl: `http://${lanIp}:${activePort}`,
            localUrl: `http://127.0.0.1:${activePort}`,
            mobileAccessEnabled: usersRepo.isMobileAccessEnabled(),
            licenseMobileLimit: licenseStatus.maxMobileDevices ?? null
          }
        };
      }

      if (method === 'PUT' && pathname === '/api/admin/mobile-access/policy') {
        if (currentUser.role !== 'admin') {
          throw new AppError('تعديل سياسة التشغيل على الموبايل مخصص لمدير المكتب فقط', 403);
        }
        const enabled = Boolean(body.mobileAccessEnabled);
        usersRepo.setMobileAccessEnabled(enabled);
        return { statusCode: 200, data: { ok: true, mobileAccessEnabled: enabled } };
      }

      const mobileUserMatch = pathname.match(/^\/api\/admin\/mobile-access\/users\/([^/]+)$/);
      if (mobileUserMatch && method === 'PUT') {
        if (currentUser.role !== 'admin') {
          throw new AppError('تحديد صلاحيات الموبايل للمستخدمين مخصص لمدير المكتب فقط', 403);
        }
        const id = decodeURIComponent(mobileUserMatch[1]);
        const updated = usersRepo.setMobileAccessForUser(id, Boolean(body.allowMobileAccess));
        return { statusCode: 200, data: updated };
      }

      // Active Devices & Sessions Management (Admin or Maintenance)
      if (method === 'GET' && pathname === '/api/sessions') {
        if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
          throw new AppError('عرض الأجهزة المتصلة مخصص لمدير المكتب أو مهندس الصيانة فقط', 403);
        }
        return {
          statusCode: 200,
          data: {
            items: usersRepo.listActiveSessions(context.sessionToken),
            limits: {
              maxUsers: licenseStatus.maxUsers ?? null,
              maxDesktopDevices: licenseStatus.maxDesktopDevices ?? null,
              maxMobileDevices: licenseStatus.maxMobileDevices ?? null,
              maxOfflineDays: licenseStatus.maxOfflineDays ?? null
            },
            usage: usersRepo.getUsageCounts()
          }
        };
      }

      const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/);
      if (sessionMatch && method === 'DELETE') {
        if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
          throw new AppError('إنهاء الجلسات مخصص لمدير المكتب أو مهندس الصيانة فقط', 403);
        }
        usersRepo.revokeSessionById(decodeURIComponent(sessionMatch[1]));
        return { statusCode: 200, data: { ok: true, message: 'تم إنهاء جلسة الجهاز بنجاح' } };
      }

      // Maintenance Quick User Activation / Suspension
      const maintToggleUserMatch = pathname.match(/^\/api\/maintenance\/users\/([^/]+)\/toggle-active$/);
      if (maintToggleUserMatch && method === 'POST') {
        if (currentUser.role !== 'maintenance') {
          throw new AppError('تفعيل وإيقاف الحسابات من لوحة الصيانة مخصص لمهندس الصيانة فقط', 403);
        }
        const id = decodeURIComponent(maintToggleUserMatch[1]);
        const updated = usersRepo.setActiveStatus(id, Boolean(body.isActive), { byMaintenance: true });
        return { statusCode: 200, data: updated };
      }

      // Users & Roles (Admin or Maintenance Engineer)
      if (pathname === '/api/users') {
        if (method === 'GET') {
          return { statusCode: 200, data: usersRepo.list() };
        }
        if (method === 'POST') {
          if (currentUser.role !== 'admin' && currentUser.role !== 'maintenance') {
            throw new AppError('إدارة المستخدمين مخصصة لمدير المكتب أو مهندس الصيانة فقط', 403);
          }
          if (currentUser.role !== 'maintenance') {
            if (body.isActive !== false) {
              if (licenseStatus.maxUsers === null || licenseStatus.maxUsers === undefined) {
                enforceTrialQuota(db, licenseStatus, 'users');
              }
              enforceMaxUsersQuota(db, licenseStatus);
            }
          }
          return { statusCode: 201, data: usersRepo.create(body as never) };
        }
      }

      const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
      if (userMatch) {
        const id = decodeURIComponent(userMatch[1]);
        const byMaintenance = currentUser.role === 'maintenance';
        if (method === 'PUT') {
          if (currentUser.role !== 'admin' && !byMaintenance) {
            throw new AppError('إدارة المستخدمين مخصصة لمدير المكتب أو مهندس الصيانة فقط', 403);
          }
          const existingTarget = usersRepo.getById(id);
          if (!byMaintenance && existingTarget && !existingTarget.isActive && body.isActive !== false) {
            enforceMaxUsersQuota(db, licenseStatus, id);
          }
          return { statusCode: 200, data: usersRepo.update(id, body as never, { byMaintenance }) };
        }
        if (method === 'DELETE') {
          if (currentUser.role !== 'admin' && !byMaintenance) {
            throw new AppError('إدارة المستخدمين مخصصة لمدير المكتب أو مهندس الصيانة فقط', 403);
          }
          usersRepo.delete(id, { byMaintenance });
          return { statusCode: 200, data: { ok: true } };
        }
      }

      return { statusCode: 404, data: { error: 'نقطة النهاية غير موجودة' } };
    } catch (err) {
      if (err instanceof AppError) {
        return { statusCode: err.statusCode, data: { error: err.message, fieldErrors: err.fieldErrors } };
      }
      console.error('Unhandled API Error:', err);
      return { statusCode: 500, data: { error: 'حدث خطأ داخلي غير متوقع في الخادم المحلي' } };
    }
  };
}

export function createAppServer(
  db: DatabaseSync,
  options?: { staticDir?: string; backupDir?: string; port?: number; tunnelUrlFile?: string; tunnelManager?: TunnelManager }
): http.Server {
  const settingsRepo = new SettingsRepository(db);
  const dispatch = createApiRouter(db, {
    backupDir: options?.backupDir,
    port: options?.port,
    tunnelUrlFile: options?.tunnelUrlFile,
    tunnelManager: options?.tunnelManager
  });

  return http.createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = url.pathname;
      if (!pathname.startsWith('/api')) {
        if (options?.staticDir && tryServeStatic(res, options.staticDir, pathname)) {
          return;
        }
        sendJson(res, 404, { error: 'المسار غير موجود' });
        return;
      }

      if (method === 'POST' && pathname === '/api/license/check-online') {
        const syncResult = await settingsRepo.syncOnlineLicenseLease();
        sendJson(res, 200, {
          synced: syncResult.synced,
          license: syncResult.status,
          message: syncResult.message
        });
        return;
      }

      const maxBodyBytes =
        pathname === '/api/maintenance/restore'
          ? 45 * 1024 * 1024
          : pathname === '/api/settings/branding' || pathname === '/api/setup'
            ? 3 * 1024 * 1024
            : 1024 * 1024;
      const body = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await readJsonBody(req, maxBodyBytes) : {};
      const sessionToken = parseSessionTokenFromHeaders(req);
      const isHttps = req.headers['x-forwarded-proto'] === 'https';
      const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
      const deviceIdHeader =
        typeof req.headers['x-sanad-device-id'] === 'string' ? req.headers['x-sanad-device-id'] : '';
      const result = dispatch(method, req.url ?? '/', body, {
        sessionToken,
        isHttps,
        userAgent,
        deviceId: deviceIdHeader
      });

      // Trigger best-effort background online check immediately after activation
      if (method === 'POST' && pathname === '/api/license/activate' && result.statusCode === 200) {
        void settingsRepo.syncOnlineLicenseLease().catch(() => undefined);
      }

      if (result.binary) {
        sendBinary(res, result.statusCode, result.binary, result.cookies);
      } else {
        sendJson(res, result.statusCode, result.data, result.cookies);
      }
    } catch (err) {
      if (err instanceof AppError) {
        sendJson(res, err.statusCode, { error: err.message, fieldErrors: err.fieldErrors });
        return;
      }
      console.error('Unhandled HTTP Error:', err);
      sendJson(res, 500, { error: 'حدث خطأ داخلي غير متوقع في الخادم المحلي' });
    }
  });
}
