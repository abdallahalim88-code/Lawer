import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const releaseRoot = path.join(rootDir, 'release');
const outDir = path.join(releaseRoot, 'SanadSystem-Client');
const readyCopyDir = path.join(releaseRoot, 'SanadSystem-Client-Ready');
const stagingDir = path.join(releaseRoot, '.zip-staging');
const zipPath = path.join(releaseRoot, 'SanadSystem-Client.zip');
const cachedCloudflared = path.join(rootDir, 'scripts', 'launcher', 'cloudflared.exe');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function generateSanadIcon(icoPath) {
  const psScript = `
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 64, 64
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

$navy = [System.Drawing.Color]::FromArgb(15, 41, 66)
$gold = [System.Drawing.Color]::FromArgb(197, 155, 67)
$navyBrush = New-Object System.Drawing.SolidBrush $navy
$goldBrush = New-Object System.Drawing.SolidBrush $gold
$goldPen = New-Object System.Drawing.Pen $gold, 3.5

# Rounded Navy badge
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 14
$path.AddArc(2, 2, $r, $r, 180, 90)
$path.AddArc(62 - $r, 2, $r, $r, 270, 90)
$path.AddArc(62 - $r, 62 - $r, $r, $r, 0, 90)
$path.AddArc(2, 62 - $r, $r, $r, 90, 90)
$path.CloseFigure()
$g.FillPath($navyBrush, $path)
$g.DrawPath($goldPen, $path)

# Golden Scale of Justice emblem
$g.DrawLine($goldPen, 32, 14, 32, 46)
$g.DrawLine($goldPen, 20, 48, 44, 48)
$g.DrawLine($goldPen, 16, 22, 48, 22)
$g.DrawLine($goldPen, 16, 22, 12, 34)
$g.DrawLine($goldPen, 16, 22, 20, 34)
$g.DrawArc($goldPen, 11, 31, 10, 7, 0, 180)
$g.DrawLine($goldPen, 48, 22, 44, 34)
$g.DrawLine($goldPen, 48, 22, 52, 34)
$g.DrawArc($goldPen, 43, 31, 10, 7, 0, 180)
$g.FillEllipse($goldBrush, 29, 11, 6, 6)

$g.Dispose()
$msPng = New-Object System.IO.MemoryStream
$bmp.Save($msPng, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $msPng.ToArray()
$msPng.Dispose()
$bmp.Dispose()

$fs = [System.IO.File]::Create('${icoPath.replace(/'/g, "''")}')
$bw = New-Object System.IO.BinaryWriter $fs
# ICO header: reserved(0), type(1=icon), count(1)
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]1)
# Icon directory entry: width(64), height(64), colors(0), reserved(0), planes(1), bpp(32), size, offset(22)
$bw.Write([byte]64)
$bw.Write([byte]64)
$bw.Write([byte]0)
$bw.Write([byte]0)
$bw.Write([uint16]1)
$bw.Write([uint16]32)
$bw.Write([uint32]$pngBytes.Length)
$bw.Write([uint32]22)
$bw.Write($pngBytes)
$bw.Flush()
$bw.Dispose()
$fs.Dispose()
`;
  execFileSync('powershell', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });
}

function findCscExe() {
  const candidates = [
    'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
    'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe'
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not find .NET Framework csc.exe to compile SanadSystem.exe');
}

console.log('[1/6] Preparing clean staging folder (preserving local data/ in SanadSystem-Client)...');
fs.rmSync(stagingDir, { recursive: true, force: true });
fs.rmSync(zipPath, { force: true });
ensureDir(path.join(stagingDir, 'app'));
ensureDir(path.join(stagingDir, 'runtime'));
ensureDir(path.join(stagingDir, 'data'));

ensureDir(path.join(outDir, 'app'));
ensureDir(path.join(outDir, 'runtime'));
ensureDir(path.join(outDir, 'data'));

console.log('[2/6] Building production React frontend (vite build)...');
const viteCli = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
execFileSync(process.execPath, [viteCli, 'build'], { cwd: rootDir, stdio: 'inherit' });
fs.cpSync(path.join(rootDir, 'client', 'dist'), path.join(stagingDir, 'app', 'client', 'dist'), {
  recursive: true
});

console.log('[3/6] Bundling standalone backend server (zero source/keygen exposure)...');
const esbuildBin = path.join(rootDir, 'node_modules', 'esbuild', 'bin', 'esbuild');
const serverBundleStaging = path.join(stagingDir, 'app', 'server.mjs');
execFileSync(
  process.execPath,
  [
    esbuildBin,
    path.join(rootDir, 'server', 'src', 'index.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--target=node24',
    '--minify',
    '--external:node:*',
    `--outfile=${serverBundleStaging}`
  ],
  { cwd: rootDir, stdio: 'inherit' }
);

console.log('[4/6] Copying portable Node.js 24 runtime & cloudflared tunnel tool...');
fs.copyFileSync(process.execPath, path.join(stagingDir, 'runtime', 'node.exe'));
if (fs.existsSync(cachedCloudflared)) {
  fs.copyFileSync(cachedCloudflared, path.join(stagingDir, 'cloudflared.exe'));
  console.log('      -> Bundled cloudflared.exe for instant online links.');
}

console.log('[5/6] Generating Sanad System icon and compiling SanadSystem.exe...');
const icoPath = path.join(rootDir, 'scripts', 'launcher', 'sanad.ico');
generateSanadIcon(icoPath);

const cscExe = findCscExe();
const launcherCs = path.join(rootDir, 'scripts', 'launcher', 'SanadSystemLauncher.cs');
const exeStaging = path.join(stagingDir, 'SanadSystem.exe');
execFileSync(
  cscExe,
  [
    '/nologo',
    '/optimize+',
    '/target:winexe',
    `/win32icon:${icoPath}`,
    `/out:${exeStaging}`,
    '/reference:System.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll',
    launcherCs
  ],
  { cwd: rootDir, stdio: 'inherit' }
);

const clientGuide = [
  'سند سيستم (Sanad System) - نسخة التشغيل المستقلة (صفر بيانات)',
  '====================================================================',
  '',
  '1. شغّل البرنامج مباشرة بالضغط المزدوج على: SanadSystem.exe',
  '   (لا يحتاج تثبيت Node.js ولا يفتح شاشة أوامر سوداء).',
  '',
  '2. عند أول تشغيل ستظهر شاشة التفعيل ومعها كود الجهاز (Machine ID).',
  '   أرسل كود الجهاز للدعم الفني لاستلام مفتاح التفعيل (Serial Key).',
  '',
  '3. بعد التفعيل سيظهر معالج إعداد المكتب الجديد (اسم المكتب، الشعار،',
  '   واسم المستخدم وكلمة المرور لمدير المكتب) بقاعدة بيانات فارغة تماماً (0 بيانات).',
  '',
  '4. ستجد أيقونة البرنامج بجانب الساعة في شريط المهام لفتح النافذة،',
  '   أو نسخ رابط الشبكة الداخلية للمكتب، أو تشغيل الرابط الأونلاين مباشرة بضغطة واحدة.',
  '',
  '5. تحفظ قاعدة بيانات المكتب داخل مجلد: data\\sanad.sqlite',
  '   (يتم إنشاء نسخة احتياطية يومية تلقائية، ويمكنك تحميل نسخة فورية من الإعدادات).'
].join('\r\n');

fs.writeFileSync(path.join(stagingDir, 'اقرأني - تعليمات التشغيل.txt'), clientGuide, 'utf8');

// Sync updated files into release/SanadSystem-Client while preserving live data/
fs.rmSync(path.join(outDir, 'app'), { recursive: true, force: true });
fs.cpSync(path.join(stagingDir, 'app'), path.join(outDir, 'app'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'اقرأني - تعليمات التشغيل.txt'), clientGuide, 'utf8');

if (fs.existsSync(cachedCloudflared)) {
  try {
    fs.copyFileSync(cachedCloudflared, path.join(outDir, 'cloudflared.exe'));
  } catch {
    // cloudflared.exe may already be running an active tunnel
  }
}

let exeLocked = false;
try {
  fs.copyFileSync(path.join(stagingDir, 'runtime', 'node.exe'), path.join(outDir, 'runtime', 'node.exe'));
} catch {
  exeLocked = true;
}
try {
  fs.copyFileSync(exeStaging, path.join(outDir, 'SanadSystem.exe'));
} catch {
  exeLocked = true;
}

console.log('[6/6] Creating clean zero-data copy (SanadSystem-Client-Ready), zip archive, and single-file Setup EXE...');
try {
  fs.rmSync(readyCopyDir, { recursive: true, force: true });
  fs.cpSync(stagingDir, readyCopyDir, { recursive: true });
} catch (err) {
  console.warn(`      (warning: could not refresh ${readyCopyDir}: ${err instanceof Error ? err.message : String(err)})`);
}

let zipReady = false;
try {
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `$ProgressPreference = 'SilentlyContinue'; Compress-Archive -Path '${stagingDir.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`
    ],
    { stdio: 'inherit' }
  );
  zipReady = fs.existsSync(zipPath);
} catch (err) {
  console.warn(`      (warning: could not create ${zipPath}: ${err instanceof Error ? err.message : String(err)})`);
}

const setupExePath = path.join(releaseRoot, 'SanadSystem-Setup.exe');
const setupCs = path.join(rootDir, 'scripts', 'launcher', 'SanadSetupInstaller.cs');
if (zipReady && fs.existsSync(setupCs)) {
  const setupTempExe = path.join(releaseRoot, '.SanadSystem-Setup.tmp.exe');
  try { fs.rmSync(setupTempExe, { force: true }); } catch {}
  execFileSync(
    cscExe,
    [
      '/nologo',
      '/optimize+',
      '/target:winexe',
      `/win32icon:${icoPath}`,
      `/out:${setupTempExe}`,
      `/resource:${zipPath},SanadPayload.zip`,
      '/reference:System.dll',
      '/reference:System.Drawing.dll',
      '/reference:System.Windows.Forms.dll',
      '/reference:System.IO.Compression.dll',
      '/reference:System.IO.Compression.FileSystem.dll',
      setupCs
    ],
    { cwd: rootDir, stdio: 'inherit' }
  );
  try {
    fs.copyFileSync(setupTempExe, setupExePath);
  } finally {
    try { fs.rmSync(setupTempExe, { force: true }); } catch {}
  }
}

fs.rmSync(stagingDir, { recursive: true, force: true });

console.log('\nDone! Client package ready at:');
console.log(`  Folder (local data preserved): ${outDir}`);
console.log(`  Zero-Data Ready Folder       : ${readyCopyDir}`);
console.log(`  Zero-Data Client Archive     : ${zipPath}`);
console.log(`  Commercial Setup Installer   : ${setupExePath}`);
if (exeLocked) {
  console.log(
    '\n[ملاحظة] تم تحديث ملفات الواجهة والخادم وإضافة cloudflared.exe بنجاح داخل المجلد!\n' +
      'لتحميل التحديث الكامل للخادم واللانشر، أغلق SanadSystem.exe من أيقونة الميزان بجانب الساعة ثم افتحه من جديد.'
  );
}
