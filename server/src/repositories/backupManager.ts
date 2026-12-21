import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { BackupFileEntry } from '../../../shared/types.ts';
import { AppError } from './helpers.ts';

const SAFE_BACKUP_FILENAME_RE = /^sanad_(auto|manual)_[A-Za-z0-9_-]+\.sqlite$/;

export class BackupManager {
  private db: DatabaseSync;
  private backupDir: string;
  private maxAutoBackups: number;

  constructor(db: DatabaseSync, backupDir: string, maxAutoBackups = 14) {
    this.db = db;
    this.backupDir = path.resolve(backupDir);
    this.maxAutoBackups = maxAutoBackups;
  }

  getDirectory(): string {
    return this.backupDir;
  }

  listBackups(): BackupFileEntry[] {
    if (!fs.existsSync(this.backupDir)) {
      return [];
    }

    const entries: BackupFileEntry[] = [];
    for (const name of fs.readdirSync(this.backupDir)) {
      const match = name.match(SAFE_BACKUP_FILENAME_RE);
      if (!match) continue;
      const fullPath = path.join(this.backupDir, name);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        entries.push({
          filename: name,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          kind: match[1] === 'auto' ? 'auto' : 'manual'
        });
      } catch {
        // Skip unreadable entries
      }
    }

    return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.filename.localeCompare(a.filename));
  }

  createBackup(kind: 'auto' | 'manual', referenceDate: Date = new Date()): BackupFileEntry {
    fs.mkdirSync(this.backupDir, { recursive: true });

    let filename: string;
    if (kind === 'auto') {
      const dateStr = referenceDate.toISOString().slice(0, 10);
      filename = `sanad_auto_${dateStr}.sqlite`;
      const existingPath = path.join(this.backupDir, filename);
      if (fs.existsSync(existingPath)) {
        const stat = fs.statSync(existingPath);
        return {
          filename,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          kind: 'auto'
        };
      }
    } else {
      const stamp = referenceDate.toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
      const candidate = `sanad_manual_${stamp}.sqlite`;
      filename = fs.existsSync(path.join(this.backupDir, candidate))
        ? `sanad_manual_${stamp}_${crypto.randomUUID().slice(0, 4)}.sqlite`
        : candidate;
    }

    const targetPath = path.join(this.backupDir, filename);
    const tmpPath = `${targetPath}.${crypto.randomUUID().slice(0, 6)}.tmp`;
    try {
      this.db.prepare('VACUUM INTO ?').run(tmpPath);
      fs.renameSync(tmpPath, targetPath);
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup failure
      }
      throw err;
    }

    if (kind === 'auto') {
      this.pruneAutoBackups();
    }

    const stat = fs.statSync(targetPath);
    return {
      filename,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      kind
    };
  }

  ensureDailyAutoBackup(referenceDate: Date = new Date()): BackupFileEntry | null {
    const office = this.db
      .prepare("SELECT is_configured FROM office_settings WHERE id = 'default'")
      .get() as { is_configured?: number } | undefined;
    const clientsCount = (this.db.prepare('SELECT COUNT(*) AS c FROM clients').get() as { c: number }).c;
    const casesCount = (this.db.prepare('SELECT COUNT(*) AS c FROM cases').get() as { c: number }).c;

    if (office?.is_configured !== 1 && clientsCount === 0 && casesCount === 0) {
      return null;
    }

    return this.createBackup('auto', referenceDate);
  }

  readBackupFile(filename: string): Buffer {
    const clean = (filename || '').trim();
    if (!SAFE_BACKUP_FILENAME_RE.test(clean)) {
      throw new AppError('اسم ملف النسخة الاحتياطية غير صالح', 400);
    }
    const targetPath = path.resolve(this.backupDir, clean);
    if (!targetPath.startsWith(`${this.backupDir}${path.sep}`) || !fs.existsSync(targetPath)) {
      throw new AppError('ملف النسخة الاحتياطية غير موجود', 404);
    }
    return fs.readFileSync(targetPath);
  }

  private pruneAutoBackups(): void {
    const autos = this.listBackups().filter((b) => b.kind === 'auto');
    if (autos.length <= this.maxAutoBackups) {
      return;
    }
    for (const stale of autos.slice(this.maxAutoBackups)) {
      try {
        fs.unlinkSync(path.join(this.backupDir, stale.filename));
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
