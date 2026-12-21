import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type TunnelStatus = 'stopped' | 'starting' | 'running' | 'error';

export interface TunnelStateSnapshot {
  status: TunnelStatus;
  tunnelUrl: string;
  cloudflaredAvailable: boolean;
  managedByServer: boolean;
  error: string;
  startedAt: string | null;
}

export class TunnelManager {
  private readonly port: number;
  private readonly tunnelUrlFile: string;
  private readonly searchRoots: string[];
  private process: ChildProcess | null = null;
  private status: TunnelStatus = 'stopped';
  private tunnelUrl = '';
  private error = '';
  private startedAt: string | null = null;
  private startingTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: { port: number; tunnelUrlFile?: string; searchRoots?: string[] }) {
    this.port = options.port;
    this.tunnelUrlFile = options.tunnelUrlFile?.trim() || '';
    this.searchRoots = options.searchRoots ?? [];
  }

  private findCloudflared(): string | null {
    const candidates: string[] = [];
    for (const root of this.searchRoots) {
      if (!root) continue;
      candidates.push(path.join(root, 'cloudflared.exe'));
      candidates.push(path.join(root, 'runtime', 'cloudflared.exe'));
      candidates.push(path.join(root, 'release', 'SanadSystem-Client', 'cloudflared.exe'));
    }

    const cwd = process.cwd();
    candidates.push(path.join(cwd, 'cloudflared.exe'));
    candidates.push(path.join(cwd, 'runtime', 'cloudflared.exe'));
    candidates.push(path.join(cwd, 'release', 'SanadSystem-Client', 'cloudflared.exe'));

    const localAppData = process.env.LOCALAPPDATA || '';
    if (localAppData) {
      candidates.push(path.join(localAppData, 'SanadSystem', 'bin', 'cloudflared.exe'));
      candidates.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'));
    }

    const pf = process.env.ProgramFiles || '';
    const pf86 = process.env['ProgramFiles(x86)'] || '';
    if (pf) candidates.push(path.join(pf, 'cloudflared', 'cloudflared.exe'));
    if (pf86) candidates.push(path.join(pf86, 'cloudflared', 'cloudflared.exe'));

    const pathEnv = process.env.PATH || '';
    const exeName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
    for (const dir of pathEnv.split(path.delimiter)) {
      const clean = dir.trim();
      if (clean) candidates.push(path.join(clean, exeName));
    }

    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // ignore inaccessible paths
      }
    }
    return null;
  }

  private readExternalUrl(): string {
    if (!this.tunnelUrlFile) return '';
    try {
      if (!fs.existsSync(this.tunnelUrlFile)) return '';
      return fs.readFileSync(this.tunnelUrlFile, 'utf8').trim();
    } catch {
      return '';
    }
  }

  private writeUrlFile(url: string): void {
    if (!this.tunnelUrlFile) return;
    try {
      fs.mkdirSync(path.dirname(this.tunnelUrlFile), { recursive: true });
      fs.writeFileSync(this.tunnelUrlFile, url, 'utf8');
    } catch {
      // ignore write errors
    }
  }

  private clearUrlFile(): void {
    if (!this.tunnelUrlFile) return;
    try {
      if (fs.existsSync(this.tunnelUrlFile)) {
        fs.unlinkSync(this.tunnelUrlFile);
      }
    } catch {
      // ignore unlink errors
    }
  }

  getActiveUrl(): string {
    if (this.tunnelUrl) return this.tunnelUrl;
    return this.readExternalUrl();
  }

  getStatus(): TunnelStateSnapshot {
    const cloudflaredAvailable = Boolean(this.findCloudflared());
    const managedByServer = Boolean(this.process && !this.process.killed);
    const activeUrl = this.getActiveUrl();

    if (!managedByServer && activeUrl) {
      return {
        status: 'running',
        tunnelUrl: activeUrl,
        cloudflaredAvailable,
        managedByServer: false,
        error: '',
        startedAt: this.startedAt
      };
    }

    return {
      status: this.status,
      tunnelUrl: activeUrl,
      cloudflaredAvailable,
      managedByServer,
      error: this.error,
      startedAt: this.startedAt
    };
  }

  start(): TunnelStateSnapshot {
    if (this.process && !this.process.killed) {
      return this.getStatus();
    }

    const externalUrl = this.readExternalUrl();
    if (externalUrl) {
      return this.getStatus();
    }

    const exe = this.findCloudflared();
    if (!exe) {
      this.status = 'error';
      this.error = 'أداة الاتصال الأونلاين (cloudflared) غير متوفرة داخل مجلد النظام على هذا الجهاز.';
      return this.getStatus();
    }

    this.error = '';
    this.tunnelUrl = '';
    this.status = 'starting';
    this.startedAt = new Date().toISOString();

    if (this.startingTimer) {
      clearTimeout(this.startingTimer);
      this.startingTimer = null;
    }

    try {
      const child = spawn(
        exe,
        ['tunnel', '--url', `http://127.0.0.1:${this.port}`, '--no-autoupdate'],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        }
      );

      this.process = child;

      const handleChunk = (chunk: Buffer | string) => {
        const text = String(chunk ?? '');
        const match = text.match(/https:\/\/(?!api\.)[a-zA-Z0-9-]+\.trycloudflare\.com/);
        if (match && !this.tunnelUrl && this.process === child) {
          this.tunnelUrl = match[0];
          this.status = 'running';
          this.error = '';
          this.writeUrlFile(this.tunnelUrl);
          if (this.startingTimer) {
            clearTimeout(this.startingTimer);
            this.startingTimer = null;
          }
        }
      };

      child.stdout?.on('data', handleChunk);
      child.stderr?.on('data', handleChunk);

      child.on('error', (err) => {
        if (this.process !== child) return;
        this.process = null;
        this.status = 'error';
        this.error = err?.message || 'تعذر تشغيل أداة الاتصال الأونلاين.';
        this.tunnelUrl = '';
        this.startedAt = null;
        this.clearUrlFile();
      });

      child.on('exit', (code) => {
        if (this.process !== child) return;
        this.process = null;
        if (this.startingTimer) {
          clearTimeout(this.startingTimer);
          this.startingTimer = null;
        }
        const hadUrl = Boolean(this.tunnelUrl);
        this.tunnelUrl = '';
        this.startedAt = null;
        this.clearUrlFile();
        if (this.status === 'stopped') return;
        if (!hadUrl && code !== 0) {
          this.status = 'error';
          this.error = 'تعذر إنشاء الرابط الأونلاين. تحقق من اتصال الإنترنت أو إعدادات الجدار الناري.';
        } else {
          this.status = 'stopped';
        }
      });

      this.startingTimer = setTimeout(() => {
        if (this.process === child && this.status === 'starting' && !this.tunnelUrl) {
          this.error = 'استغرق إنشاء الرابط وقتًا أطول من المعتاد. تحقق من اتصال الإنترنت وحاول مرة أخرى.';
        }
      }, 25000);
      this.startingTimer.unref();
    } catch (err) {
      this.process = null;
      this.status = 'error';
      this.error = err instanceof Error ? err.message : 'تعذر بدء خدمة الاتصال الأونلاين.';
      this.startedAt = null;
    }

    return this.getStatus();
  }

  stop(): TunnelStateSnapshot {
    if (this.startingTimer) {
      clearTimeout(this.startingTimer);
      this.startingTimer = null;
    }
    const child = this.process;
    this.process = null;
    this.status = 'stopped';
    this.tunnelUrl = '';
    this.error = '';
    this.startedAt = null;
    this.clearUrlFile();

    if (child && !child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore kill errors
      }
      if (process.platform === 'win32' && child.pid) {
        try {
          child.kill();
        } catch {
          // ignore
        }
      }
    }

    return this.getStatus();
  }
}
