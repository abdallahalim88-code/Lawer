import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { getMachineId } from '../server/src/db/license.ts';
import { createVendorDatabase, VendorError, VendorRepository } from './db.ts';
import { VENDOR_ICON_192_PNG, VENDOR_ICON_512_PNG } from './icons.ts';
import {
  activateLocalClientDatabase,
  inspectSerialKey,
  readSystemCoreDefaults,
  writeSystemCoreDefaults
} from './systemCore.ts';
import { renderVendorStudioHtml } from './ui.ts';

const VENDOR_COOKIE = 'sanad_vendor_session';

export interface VendorApiResponse {
  statusCode: number;
  data: unknown;
  html?: string;
  cookies?: string[];
}

export interface VendorRequestContext {
  sessionToken?: string;
  isHttps?: boolean;
  port?: number;
  clientIp?: string;
}

export interface VendorRouterOptions {
  projectRoot?: string | null;
  baseDir?: string | null;
  tunnelUrlFile?: string;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new VendorError('معرّف غير صالح في الرابط', 400);
  }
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

function parseSessionCookie(req: http.IncomingMessage): string {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === VENDOR_COOKIE) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return '';
      }
    }
  }
  const auth = req.headers.authorization ?? '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function buildCookie(token: string, isHttps?: boolean, maxAge = 7 * 24 * 60 * 60): string {
  const parts = [`${VENDOR_COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buf.length;
    if (bytes > 2 * 1024 * 1024) throw new VendorError('حجم الطلب كبير جداً', 413);
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new VendorError('صيغة JSON غير صالحة', 400);
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof VendorError) throw err;
    throw new VendorError('تعذر قراءة بيانات JSON', 400);
  }
}

export function createVendorRouter(db: DatabaseSync, options: VendorRouterOptions = {}) {
  const repo = new VendorRepository(db);
  const projectRoot = options.projectRoot ?? null;
  const baseDir = options.baseDir ?? projectRoot ?? process.cwd();
  const tunnelUrlFile = options.tunnelUrlFile ?? '';

  const loginFailures = new Map<string, { count: number; resetAt: number }>();
  const LOGIN_WINDOW_MS = 5 * 60 * 1000;
  const LOGIN_MAX_FAILURES = 20;

  function checkLoginRateLimit(ip: string): void {
    const key = ip || 'local';
    const now = Date.now();
    const entry = loginFailures.get(key);
    if (!entry || entry.resetAt <= now) return;
    if (entry.count >= LOGIN_MAX_FAILURES) {
      throw new VendorError('تم تجاوز عدد محاولات الدخول المسموح بها. يرجى الانتظار 5 دقائق.', 429);
    }
  }

  function recordLoginFailure(ip: string): void {
    const key = ip || 'local';
    const now = Date.now();
    const entry = loginFailures.get(key);
    if (!entry || entry.resetAt <= now) {
      loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }

  const buildState = {
    running: false,
    lastExitCode: null as number | null,
    logs: '',
    startedAt: null as string | null,
    finishedAt: null as string | null
  };

  function readTunnelUrl(): string {
    if (!tunnelUrlFile || !fs.existsSync(tunnelUrlFile)) return '';
    try {
      return fs.readFileSync(tunnelUrlFile, 'utf8').trim();
    } catch {
      return '';
    }
  }

  return function dispatch(
    method: string,
    rawUrl: string,
    body: Record<string, unknown> = {},
    context: VendorRequestContext = {}
  ): VendorApiResponse {
    let url: URL;
    try {
      url = new URL(rawUrl, 'http://127.0.0.1');
    } catch {
      return { statusCode: 400, data: { error: 'رابط الطلب غير صالح' } };
    }
    const pathname = url.pathname;

    try {
      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        return { statusCode: 200, data: null, html: renderVendorStudioHtml() };
      }

      if (method === 'GET' && pathname === '/api/vendor/health') {
        return { statusCode: 200, data: { ok: true, service: 'sanad-vendor-studio' } };
      }

      // Public client heartbeat endpoint (called by client servers — signed lease prevents spoofing)
      if (method === 'POST' && pathname === '/api/public/license-check') {
        const res = repo.recordCheckinAndBuildLease({
          machineId: String(body.machineId ?? ''),
          subscriberId: typeof body.subscriberId === 'string' ? body.subscriberId : undefined,
          ip: context.clientIp,
          officeName: typeof body.officeName === 'string' ? body.officeName : undefined,
          activeUsers: typeof body.activeUsers === 'number' ? body.activeUsers : null,
          activeDesktopDevices: typeof body.activeDesktopDevices === 'number' ? body.activeDesktopDevices : null,
          activeMobileDevices: typeof body.activeMobileDevices === 'number' ? body.activeMobileDevices : null
        });
        return { statusCode: 200, data: res };
      }

      if (method === 'POST' && pathname === '/api/vendor/auth/login') {
        const ip = context.clientIp || 'local';
        checkLoginRateLimit(ip);
        try {
          const result = repo.authenticate(String(body.username ?? ''), String(body.password ?? ''));
          loginFailures.delete(ip);
          return {
            statusCode: 200,
            data: { authenticated: true, user: result.user, token: result.token },
            cookies: [buildCookie(result.token, context.isHttps)]
          };
        } catch (err) {
          if (err instanceof VendorError && err.statusCode === 401) {
            recordLoginFailure(ip);
          }
          throw err;
        }
      }

      if (method === 'GET' && pathname === '/api/vendor/auth/me') {
        const user = context.sessionToken ? repo.getUserByToken(context.sessionToken) : null;
        return { statusCode: 200, data: { authenticated: Boolean(user), user } };
      }

      if (method === 'POST' && pathname === '/api/vendor/auth/logout') {
        if (context.sessionToken) repo.deleteSession(context.sessionToken);
        return {
          statusCode: 200,
          data: { ok: true },
          cookies: [buildCookie('', context.isHttps, 0)]
        };
      }

      // Authenticated Owner Routes
      const currentUser = context.sessionToken ? repo.getUserByToken(context.sessionToken) : null;
      if (!currentUser) {
        return { statusCode: 401, data: { error: 'يرجى تسجيل الدخول إلى لوحة المطور' } };
      }

      if (method === 'POST' && pathname === '/api/vendor/auth/change-password') {
        repo.changePassword(currentUser.id, String(body.currentPassword ?? ''), String(body.newPassword ?? ''));
        return { statusCode: 200, data: { ok: true, message: 'تم تحديث كلمة المرور' } };
      }

      if (method === 'GET' && pathname === '/api/vendor/overview') {
        const port = context.port ?? (Number(process.env.VENDOR_PORT || '3099') || 3099);
        return {
          statusCode: 200,
          data: {
            stats: repo.getStats(),
            localMachineId: getMachineId(),
            lanUrl: `http://${getLocalLanIp()}:${port}`,
            tunnelUrl: readTunnelUrl(),
            canEditCore: Boolean(projectRoot && fs.existsSync(path.join(projectRoot, 'shared', 'system-defaults.ts')))
          }
        };
      }

      // Subscribers CRM
      if (pathname === '/api/vendor/subscribers') {
        if (method === 'GET') {
          return {
            statusCode: 200,
            data: repo.listSubscribers({
              search: url.searchParams.get('search') ?? undefined,
              status: url.searchParams.get('status') ?? undefined,
              plan: url.searchParams.get('plan') ?? undefined
            })
          };
        }
        if (method === 'POST') {
          return { statusCode: 201, data: repo.createSubscriber(body as never) };
        }
      }

      const subStatusMatch = pathname.match(/^\/api\/vendor\/subscribers\/([^/]+)\/status$/);
      if (subStatusMatch && method === 'POST') {
        const id = safeDecode(subStatusMatch[1]);
        return { statusCode: 200, data: repo.setSubscriberStatus(id, String(body.status ?? '') as never) };
      }

      const subMatch = pathname.match(/^\/api\/vendor\/subscribers\/([^/]+)$/);
      if (subMatch) {
        const id = safeDecode(subMatch[1]);
        if (method === 'GET') {
          const item = repo.getSubscriber(id);
          if (!item) throw new VendorError('المشترك غير موجود', 404);
          return { statusCode: 200, data: item };
        }
        if (method === 'PUT') {
          return { statusCode: 200, data: repo.updateSubscriber(id, body as never) };
        }
        if (method === 'DELETE') {
          repo.deleteSubscriber(id);
          return { statusCode: 200, data: { ok: true } };
        }
      }

      // License Generation, History, Verification, Local Activation
      if (method === 'GET' && pathname === '/api/vendor/licenses') {
        return {
          statusCode: 200,
          data: repo.listLicenses(url.searchParams.get('subscriberId') ?? undefined)
        };
      }

      if (method === 'POST' && pathname === '/api/vendor/licenses/generate') {
        const input = { ...(body as Record<string, unknown>) };
        const rawCheckUrl = typeof input.onlineCheckUrl === 'string' ? input.onlineCheckUrl.trim() : '';
        if (!rawCheckUrl) {
          const activeTunnel = readTunnelUrl();
          if (activeTunnel) {
            input.onlineCheckUrl = activeTunnel;
          }
        }
        const res = repo.issueLicense(input as never);
        return { statusCode: 201, data: res };
      }

      if (method === 'POST' && pathname === '/api/vendor/licenses/verify') {
        return { statusCode: 200, data: inspectSerialKey(String(body.serialKey ?? '')) };
      }

      if (method === 'POST' && pathname === '/api/vendor/licenses/activate-local') {
        try {
          const activated = activateLocalClientDatabase(projectRoot, String(body.serialKey ?? ''), baseDir);
          return { statusCode: 200, data: { ok: true, ...activated } };
        } catch (err) {
          throw new VendorError(err instanceof Error ? err.message : 'تعذر التفعيل المحلي', 400);
        }
      }

      // System Core Defaults Editor
      if (pathname === '/api/vendor/system-core') {
        if (!projectRoot) {
          throw new VendorError('تعديل أساس النظام متاح فقط عند تشغيل اللوحة بجوار ملفات المصدر', 400);
        }
        if (method === 'GET') {
          try {
            return { statusCode: 200, data: readSystemCoreDefaults(projectRoot) };
          } catch (err) {
            throw new VendorError(err instanceof Error ? err.message : 'تعذر قراءة أساس النظام', 400);
          }
        }
        if (method === 'PUT') {
          try {
            return { statusCode: 200, data: writeSystemCoreDefaults(projectRoot, body as never) };
          } catch (err) {
            throw new VendorError(err instanceof Error ? err.message : 'تعذر حفظ تعديلات أساس النظام', 400);
          }
        }
      }

      // 1-Click Client Package Builder
      if (method === 'GET' && pathname === '/api/vendor/build-client/status') {
        return { statusCode: 200, data: buildState };
      }

      if (method === 'POST' && pathname === '/api/vendor/build-client') {
        if (!projectRoot) {
          throw new VendorError('بناء نسخة العميل متاح فقط عند تشغيل اللوحة من مجلد المشروع', 400);
        }
        if (buildState.running) {
          throw new VendorError('توجد عملية بناء قيد التنفيذ حالياً، يرجى الانتظار', 409);
        }
        const pkgScript = path.join(projectRoot, 'scripts', 'package-exe.mjs');
        if (!fs.existsSync(pkgScript)) {
          throw new VendorError('لم يتم العثور على سكربت البناء scripts/package-exe.mjs', 404);
        }

        buildState.running = true;
        buildState.lastExitCode = null;
        buildState.logs = '';
        buildState.startedAt = new Date().toISOString();
        buildState.finishedAt = null;

        const child = spawn(process.execPath, [pkgScript], {
          cwd: projectRoot,
          windowsHide: true
        });
        child.stdout.on('data', (d) => {
          buildState.logs = (buildState.logs + d.toString('utf8')).slice(-16000);
        });
        child.stderr.on('data', (d) => {
          buildState.logs = (buildState.logs + d.toString('utf8')).slice(-16000);
        });
        child.on('close', (code) => {
          buildState.running = false;
          buildState.lastExitCode = code ?? 1;
          buildState.finishedAt = new Date().toISOString();
        });
        child.on('error', (err) => {
          buildState.running = false;
          buildState.lastExitCode = 1;
          buildState.logs += `\n[ERR] ${err.message}\n`;
          buildState.finishedAt = new Date().toISOString();
        });

        return { statusCode: 202, data: { ok: true, message: 'بدأ بناء وتحديث نسخة العميل' } };
      }

      return { statusCode: 404, data: { error: 'المسار غير موجود' } };
    } catch (err) {
      if (err instanceof VendorError) {
        return { statusCode: err.statusCode, data: { error: err.message } };
      }
      return { statusCode: 500, data: { error: err instanceof Error ? err.message : 'خطأ داخلي في لوحة المطور' } };
    }
  };
}

export function createVendorServer(
  db: DatabaseSync,
  options: VendorRouterOptions & { port?: number } = {}
): http.Server {
  const repo = new VendorRepository(db);
  const dispatch = createVendorRouter(db, options);
  return http.createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');

      // Public PWA assets (manifest, service worker, icons) so Vendor Studio installs as a Mobile App
      if (method === 'GET' && reqUrl.pathname === '/manifest.webmanifest') {
        const manifest = {
          name: 'لوحة المطور — سند سيستم',
          short_name: 'مطور سند',
          description: 'لوحة التحكم الخاصة بمالك ومطور برنامج سند سيستم',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait-primary',
          dir: 'rtl',
          lang: 'ar',
          theme_color: '#08101c',
          background_color: '#08101c',
          icons: [
            { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
          ]
        };
        res.writeHead(200, {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'no-cache'
        });
        res.end(JSON.stringify(manifest));
        return;
      }

      if (method === 'GET' && reqUrl.pathname === '/sw.js') {
        const sw = `
const CACHE_NAME = 'sanad-vendor-v1';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(['/manifest.webmanifest', '/icon-192.png'])).catch(() => undefined));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin || u.pathname.startsWith('/api')) return;
  e.respondWith(
    fetch(req).then((r) => {
      if (r && r.status === 200 && r.type === 'basic') {
        const cl = r.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, cl)).catch(() => undefined);
      }
      return r;
    }).catch(() => caches.match(req).then((m) => m || caches.match('/')))
  );
});
`;
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-cache'
        });
        res.end(sw);
        return;
      }

      if (method === 'GET' && reqUrl.pathname === '/icon.svg') {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
          <rect width="128" height="128" rx="28" fill="#09111f"/>
          <path d="M64 12L104 27V58C104 85 88 103 64 114C40 103 24 85 24 58V27L64 12Z" fill="#101827" stroke="#F1D58A" stroke-width="5"/>
          <path d="M64 27V96M40 36H88M32 46L46 74H38C34 66 32 56 32 46ZM96 46L82 74H90C94 66 96 56 96 46Z" fill="none" stroke="#F1D58A" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="64" cy="30" r="5" fill="#F1D58A"/>
          <path d="M40 74H52M76 74H88" stroke="#F1D58A" stroke-width="5" stroke-linecap="round"/>
        </svg>`;
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
        res.end(svg);
        return;
      }

      if (method === 'GET' && reqUrl.pathname === '/icon-192.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
        res.end(VENDOR_ICON_192_PNG);
        return;
      }

      if (method === 'GET' && reqUrl.pathname === '/icon-512.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
        res.end(VENDOR_ICON_512_PNG);
        return;
      }

      if (method === 'OPTIONS' && reqUrl.pathname === '/api/public/license-check') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        });
        res.end();
        return;
      }

      const body = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await readBody(req) : {};
      const sessionToken = parseSessionCookie(req);
      const isHttps = req.headers['x-forwarded-proto'] === 'https';
      const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
      const clientIp = forwarded || req.socket.remoteAddress || '';

      if (method === 'GET' && reqUrl.pathname === '/api/vendor/qr') {
        const user = sessionToken ? repo.getUserByToken(sessionToken) : null;
        if (!user) {
          res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ error: 'يرجى تسجيل الدخول أولاً' }));
          return;
        }
        const port = options.port ?? (Number(process.env.VENDOR_PORT || '3099') || 3099);
        const lanUrl = `http://${getLocalLanIp()}:${port}`;
        let tunnelUrl = '';
        if (options.tunnelUrlFile && fs.existsSync(options.tunnelUrlFile)) {
          try {
            tunnelUrl = fs.readFileSync(options.tunnelUrlFile, 'utf8').trim();
          } catch {
            tunnelUrl = '';
          }
        }
        const lanQr = await QRCode.toDataURL(lanUrl, { width: 220, margin: 1 });
        const tunnelQr = tunnelUrl ? await QRCode.toDataURL(tunnelUrl, { width: 220, margin: 1 }) : '';
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ lanUrl, lanQr, tunnelUrl, tunnelQr }));
        return;
      }

      const result = dispatch(method, req.url ?? '/', body, {
        sessionToken,
        isHttps,
        port: options.port,
        clientIp
      });

      const headers: http.OutgoingHttpHeaders = { 'Cache-Control': 'no-store' };
      if (reqUrl.pathname === '/api/public/license-check') {
        headers['Access-Control-Allow-Origin'] = '*';
      }
      if (result.cookies && result.cookies.length > 0) {
        headers['Set-Cookie'] = result.cookies;
      }
      if (result.html !== undefined) {
        headers['Content-Type'] = 'text/html; charset=utf-8';
        res.writeHead(result.statusCode, headers);
        res.end(result.html);
        return;
      }
      headers['Content-Type'] = 'application/json; charset=utf-8';
      res.writeHead(result.statusCode, headers);
      res.end(JSON.stringify(result.data));
    } catch (err) {
      const statusCode = err instanceof VendorError ? err.statusCode : 500;
      res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'خطأ داخلي' }));
    }
  });
}

function detectProjectRoot(): string | null {
  const envRoot = process.env.SANAD_PROJECT_ROOT?.trim();
  if (envRoot && fs.existsSync(path.join(envRoot, 'shared', 'system-defaults.ts'))) {
    return envRoot;
  }
  const candidates = [
    process.cwd(),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'shared', 'system-defaults.ts'))) {
      return c;
    }
  }
  return null;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const port = Number(process.env.VENDOR_PORT || process.env.PORT || '3099') || 3099;
  const host = process.env.VENDOR_HOST || '0.0.0.0';
  const projectRoot = detectProjectRoot();
  const dbPath =
    process.env.SANAD_VENDOR_DB_PATH?.trim() ||
    path.join(projectRoot || process.cwd(), 'data', 'vendor-studio.sqlite');
  const tunnelUrlFile =
    process.env.VENDOR_TUNNEL_URL_FILE?.trim() || path.join(path.dirname(dbPath), '.tunnel-url');

  const db = createVendorDatabase(dbPath);
  const baseDir = path.dirname(path.dirname(path.resolve(dbPath)));
  const server = createVendorServer(db, { projectRoot, baseDir, tunnelUrlFile, port });
  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`[Sanad Vendor Studio] Server error: ${err.message}`);
    try {
      db.close();
    } catch {
      // ignore close error
    }
    process.exit(1);
  });
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceTimer = setTimeout(() => process.exit(0), 5000);
    forceTimer.unref?.();
    server.close(() => {
      try {
        db.close();
      } catch {
        // ignore
      }
      process.exit(0);
    });
    server.closeAllConnections?.();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.listen(port, host, () => {
    console.log(`Sanad Vendor Studio listening at http://127.0.0.1:${port} (LAN: http://${getLocalLanIp()}:${port})`);
  });
}
