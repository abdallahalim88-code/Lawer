import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from './app.ts';
import { createDatabase } from './db/connection.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const dbPath = process.env.LAW_OFFICE_DB_PATH || path.join(rootDir, 'data', 'law_office_demo.sqlite');
const staticDir = path.join(rootDir, 'client', 'dist');
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';

if (!fs.existsSync(path.join(staticDir, 'index.html'))) {
  const viteCli = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  if (fs.existsSync(viteCli)) {
    console.log('لم يتم العثور على client/dist، جارٍ بناء الواجهة تلقائيًا...');
    execFileSync(process.execPath, [viteCli, 'build'], { cwd: rootDir, stdio: 'inherit' });
  } else {
    console.warn(`[تحذير] لم يتم العثور على الواجهة المبنية في ${staticDir}. شغّل "npm run build" أولًا.`);
  }
}

const db = createDatabase(dbPath);
const server = createAppServer(db, { staticDir });

server.listen(port, host, () => {
  console.log(`Law Office server & UI running at http://127.0.0.1:${port} (listening on ${host}:${port})`);
  console.log(`Local SQLite database: ${dbPath}`);
});
