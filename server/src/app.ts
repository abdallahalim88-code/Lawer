import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  isTrialPlan,
  TRIAL_PLAN_LIMITS,
  UPGRADE_CONTACT,
  type LicenseStatus
} from '../../shared/types.ts';
import { clearBusinessDataAndResetCounters, seedDemoData } from './db/seed.ts';
import { AccountsRepository } from './repositories/accountsRepo.ts';
import { AdminWorksRepository } from './repositories/adminWorksRepo.ts';
import { ArchiveRepository } from './repositories/archiveRepo.ts';
import { CasesRepository } from './repositories/casesRepo.ts';
import { ClientsRepository } from './repositories/clientsRepo.ts';
import { DashboardRepository } from './repositories/dashboardRepo.ts';
import { HearingsRepository } from './repositories/hearingsRepo.ts';
import { AppError } from './repositories/helpers.ts';
import { PoaRepository } from './repositories/poaRepo.ts';
import { SettingsRepository } from './repositories/settingsRepo.ts';
import { TasksRepository } from './repositories/tasksRepo.ts';
import { UsersRepository } from './repositories/usersRepo.ts';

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
  '.ico': 'image/x-icon'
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
    query: 'SELECT COUNT(*) AS count FROM users WHERE COALESCE(is_hidden, 0) = 0',
    limit: TRIAL_PLAN_LIMITS.users,
    unitLabel: 'مستخدم واحد فقط'
  }
};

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
          return decodeURIComponent(part.slice(idx + 1).trim());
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
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const cacheControl =
    ext === '.html' ? 'no-cache' : fullPath.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': cacheControl });
  fs.createReadStream(fullPath).pipe(res);
  return true;
}

export function createApiRouter(db: DatabaseSync) {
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
        const result = settingsRepo.completeInitialSetup(body as never);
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
        const result = usersRepo.authenticate(username, password);
        return {
          statusCode: 200,
          data: { authenticated: true, user: result.user, token: result.token },
          cookies: [buildSessionCookie(result.token, context.isHttps)]
        };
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
        return { statusCode: 200, data: settingsRepo.restoreDatabaseFromBase64(base64Data) };
      }

      if (method === 'POST' && pathname === '/api/auth/change-password') {
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        usersRepo.changePassword(currentUser.id, currentPassword, newPassword);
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

      // System Clear Demo Data & Reset Counters (Admin only)
      if (method === 'POST' && pathname === '/api/system/clear-demo') {
        if (currentUser.role !== 'admin') {
          throw new AppError('هذه العملية مخصصة لمدير المكتب فقط', 403);
        }
        clearBusinessDataAndResetCounters(db);
        return {
          statusCode: 200,
          data: { ok: true, message: 'تم تفريغ البيانات التجريبية وتصفير العداد ليبدأ التسلسل من (1) بنجاح' }
        };
      }

      if (method === 'POST' && pathname === '/api/demo/reset') {
        if (currentUser.role !== 'admin') {
          throw new AppError('هذه العملية مخصصة لمدير المكتب فقط', 403);
        }
        seedDemoData(db, true);
        return { statusCode: 200, data: { ok: true, message: 'تمت إعادة تعيين البيانات التجريبية بنجاح' } };
      }

      // Dashboard & Global Search
      if (method === 'GET' && pathname === '/api/dashboard') {
        return { statusCode: 200, data: dashboardRepo.getSummary() };
      }

      if (method === 'GET' && pathname === '/api/search') {
        const q = url.searchParams.get('q') ?? '';
        return { statusCode: 200, data: dashboardRepo.globalSearch(q) };
      }

      // Clients
      if (pathname === '/api/clients') {
        if (method === 'GET') {
          return { statusCode: 200, data: clientsRepo.list(url.searchParams.get('search') ?? undefined) };
        }
        if (method === 'POST') {
          enforceTrialQuota(db, licenseStatus, 'clients');
          return { statusCode: 201, data: clientsRepo.create(body as never) };
        }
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
          return { statusCode: 200, data: clientsRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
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
          enforceTrialQuota(db, licenseStatus, 'cases');
          return { statusCode: 201, data: casesRepo.create(body as never) };
        }
      }

      const caseTimelineMatch = pathname.match(/^\/api\/cases\/([^/]+)\/timeline$/);
      if (caseTimelineMatch && method === 'POST') {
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
          return { statusCode: 200, data: casesRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          casesRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Hearings
      if (pathname === '/api/hearings') {
        if (method === 'GET') {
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
          return { statusCode: 201, data: hearingsRepo.create(body as never) };
        }
      }

      const hearingMatch = pathname.match(/^\/api\/hearings\/([^/]+)$/);
      if (hearingMatch) {
        const id = decodeURIComponent(hearingMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: hearingsRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          hearingsRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Tasks
      if (pathname === '/api/tasks') {
        if (method === 'GET') {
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
          return { statusCode: 201, data: tasksRepo.create(body as never) };
        }
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskMatch) {
        const id = decodeURIComponent(taskMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: tasksRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          tasksRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Archive Hierarchy (Cabinets, Drawers, Folders)
      if (method === 'GET' && pathname === '/api/archive/hierarchy') {
        return { statusCode: 200, data: archiveRepo.getHierarchy() };
      }

      if (pathname === '/api/archive/cabinets' && method === 'POST') {
        return { statusCode: 201, data: archiveRepo.createCabinet(body as never) };
      }
      const cabinetMatch = pathname.match(/^\/api\/archive\/cabinets\/([^/]+)$/);
      if (cabinetMatch) {
        const id = decodeURIComponent(cabinetMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: archiveRepo.updateCabinet(id, body as never) };
        }
        if (method === 'DELETE') {
          archiveRepo.deleteCabinet(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      if (pathname === '/api/archive/drawers' && method === 'POST') {
        return { statusCode: 201, data: archiveRepo.createDrawer(body as never) };
      }
      const drawerMatch = pathname.match(/^\/api\/archive\/drawers\/([^/]+)$/);
      if (drawerMatch) {
        const id = decodeURIComponent(drawerMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: archiveRepo.updateDrawer(id, body as never) };
        }
        if (method === 'DELETE') {
          archiveRepo.deleteDrawer(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      if (pathname === '/api/archive/folders' && method === 'POST') {
        return { statusCode: 201, data: archiveRepo.createFolder(body as never) };
      }
      const folderMatch = pathname.match(/^\/api\/archive\/folders\/([^/]+)$/);
      if (folderMatch) {
        const id = decodeURIComponent(folderMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: archiveRepo.updateFolder(id, body as never) };
        }
        if (method === 'DELETE') {
          archiveRepo.deleteFolder(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Documents
      if (pathname === '/api/documents') {
        if (method === 'GET') {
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
          return { statusCode: 201, data: archiveRepo.createDocument(body as never) };
        }
      }

      const documentMatch = pathname.match(/^\/api\/documents\/([^/]+)$/);
      if (documentMatch) {
        const id = decodeURIComponent(documentMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: archiveRepo.updateDocument(id, body as never) };
        }
        if (method === 'DELETE') {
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
          return { statusCode: 200, data: poaRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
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
          return { statusCode: 200, data: adminWorksRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          adminWorksRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Accounts (الحسابات)
      if (pathname === '/api/accounts') {
        if (method === 'GET') {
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
          return { statusCode: 201, data: accountsRepo.create(body as never) };
        }
      }

      const accountMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
      if (accountMatch) {
        const id = decodeURIComponent(accountMatch[1]);
        if (method === 'PUT') {
          return { statusCode: 200, data: accountsRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          accountsRepo.delete(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // Users & Roles
      if (pathname === '/api/users') {
        if (method === 'GET') {
          return { statusCode: 200, data: usersRepo.list() };
        }
        if (method === 'POST') {
          if (currentUser.role !== 'admin') {
            throw new AppError('إدارة المستخدمين مخصصة لمدير المكتب فقط', 403);
          }
          enforceTrialQuota(db, licenseStatus, 'users');
          return { statusCode: 201, data: usersRepo.create(body as never) };
        }
      }

      const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
      if (userMatch) {
        const id = decodeURIComponent(userMatch[1]);
        if (method === 'PUT') {
          if (currentUser.role !== 'admin') {
            throw new AppError('إدارة المستخدمين مخصصة لمدير المكتب فقط', 403);
          }
          return { statusCode: 200, data: usersRepo.update(id, body as never) };
        }
        if (method === 'DELETE') {
          if (currentUser.role !== 'admin') {
            throw new AppError('إدارة المستخدمين مخصصة لمدير المكتب فقط', 403);
          }
          usersRepo.delete(id);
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

export function createAppServer(db: DatabaseSync, options?: { staticDir?: string }): http.Server {
  const dispatch = createApiRouter(db);

  return http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = url.pathname;

    try {
      if (!pathname.startsWith('/api')) {
        if (options?.staticDir && tryServeStatic(res, options.staticDir, pathname)) {
          return;
        }
        sendJson(res, 404, { error: 'المسار غير موجود' });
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
      const result = dispatch(method, req.url ?? '/', body, { sessionToken, isHttps });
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
