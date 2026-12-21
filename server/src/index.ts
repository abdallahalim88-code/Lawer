import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from './app.ts';
import { createDatabase } from './db/connection.ts';
import { BackupManager } from './repositories/backupManager.ts';
import { SettingsRepository } from './repositories/settingsRepo.ts';
import { TunnelManager } from './services/tunnelManager.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir =
  path.basename(__dirname) === 'app' ? path.resolve(__dirname, '..') : path.resolve(__dirname, '../..');
const dbPath = process.env.LAW_OFFICE_DB_PATH?.trim() || path.join(rootDir, 'data', 'law_office_demo.sqlite');
const staticDir =
  process.env.SANAD_STATIC_DIR?.trim() ||
  [path.join(__dirname, 'client', 'dist'), path.join(rootDir, 'client', 'dist')].find((candidate) =>
    fs.existsSync(path.join(candidate, 'index.html'))
  ) ||
  path.join(rootDir, 'client', 'dist');
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';
const dbMode = process.env.LAW_OFFICE_SEED_DEMO === '1' ? 'demo' : 'clean';

if (!fs.existsSync(path.join(staticDir, 'index.html'))) {
  const viteCli = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  if (fs.existsSync(viteCli)) {
    console.log('لم يتم العثور على client/dist، جارٍ بناء الواجهة تلقائيًا...');
    execFileSync(process.execPath, [viteCli, 'build'], { cwd: rootDir, stdio: 'inherit' });
  } else {
    console.warn(`[تحذير] لم يتم العثور على الواجهة المبنية في ${staticDir}. شغّل "npm run build" أولًا.`);
  }
}

const backupDir = path.join(path.dirname(dbPath), 'backups');
const db = createDatabase(dbPath, { mode: dbMode });
const backupManager = new BackupManager(db, backupDir);
try {
  const autoBackup = backupManager.ensureDailyAutoBackup();
  if (autoBackup) {
    console.log(`Daily auto-backup verified: ${path.join(backupDir, autoBackup.filename)}`);
  }
} catch (err) {
  console.warn('Auto-backup check skipped:', err);
}

const autoBackupTimer = setInterval(() => {
  try {
    backupManager.ensureDailyAutoBackup();
  } catch (err) {
    console.warn('Scheduled auto-backup error:', err);
  }
}, 6 * 60 * 60 * 1000);
autoBackupTimer.unref();

const tunnelUrlFile =
  process.env.SANAD_TUNNEL_URL_FILE?.trim() || path.join(path.dirname(dbPath), '.tunnel-url');
const tunnelManager = new TunnelManager({
  port,
  tunnelUrlFile,
  searchRoots: [rootDir, path.resolve(__dirname, '..')]
});
const settingsRepo = new SettingsRepository(db);

// Best-effort online subscription check on startup + every 10 minutes
void settingsRepo.syncOnlineLicenseLease().catch(() => undefined);
const licenseSyncTimer = setInterval(() => {
  void settingsRepo.syncOnlineLicenseLease().catch(() => undefined);
}, 10 * 60 * 1000);
licenseSyncTimer.unref();

const server = createAppServer(db, { staticDir, backupDir, port, tunnelUrlFile, tunnelManager });

server.on('error', (err) => {
  console.error('Server listen error:', err);
  process.exit(1);
});

server.listen(port, host, () => {
  console.log(`Law Office server & UI running at http://127.0.0.1:${port} (listening on ${host}:${port}, mode=${dbMode})`);
  console.log(`Local SQLite database: ${dbPath}`);
  console.log(`Auto-backups directory: ${backupDir}`);
});

function shutdownGracefully(): void {
  clearInterval(autoBackupTimer);
  clearInterval(licenseSyncTimer);
  try {
    tunnelManager.stop();
  } catch {
    // ignore tunnel stop error
  }
  const forceExit = setTimeout(() => {
    try {
      db.close();
    } catch {
      // ignore close error
    }
    process.exit(0);
  }, 5000);
  forceExit.unref();
  try {
    (server as { closeAllConnections?: () => void }).closeAllConnections?.();
  } catch {
    // ignore
  }
  server.close(() => {
    clearTimeout(forceExit);
    try {
      db.close();
    } catch {
      // ignore close error
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdownGracefully);
process.on('SIGTERM', shutdownGracefully);
