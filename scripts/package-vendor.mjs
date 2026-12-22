import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'release', 'SanadVendor-Owner');
const cachedCloudflared = path.join(rootDir, 'scripts', 'launcher', 'cloudflared.exe');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function generateVendorIcon(icoPath) {
  const psScript = `
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 64, 64
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

$obsidian = [System.Drawing.Color]::FromArgb(10, 18, 32)
$gold = [System.Drawing.Color]::FromArgb(212, 168, 79)
$bgBrush = New-Object System.Drawing.SolidBrush $obsidian
$goldBrush = New-Object System.Drawing.SolidBrush $gold
$goldPen = New-Object System.Drawing.Pen $gold, 3.5

# Rounded dark shield badge
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 16
$path.AddArc(2, 2, $r, $r, 180, 90)
$path.AddArc(62 - $r, 2, $r, $r, 270, 90)
$path.AddArc(62 - $r, 62 - $r, $r, $r, 0, 90)
$path.AddArc(2, 62 - $r, $r, $r, 90, 90)
$path.CloseFigure()
$g.FillPath($bgBrush, $path)
$g.DrawPath($goldPen, $path)

# Key emblem
$g.DrawEllipse($goldPen, 16, 22, 18, 18)
$g.DrawLine($goldPen, 34, 31, 50, 31)
$g.DrawLine($goldPen, 42, 31, 42, 39)
$g.DrawLine($goldPen, 48, 31, 48, 41)
$g.FillEllipse($goldBrush, 22, 28, 6, 6)

$g.Dispose()
$msPng = New-Object System.IO.MemoryStream
$bmp.Save($msPng, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $msPng.ToArray()
$msPng.Dispose()
$bmp.Dispose()

$fs = [System.IO.File]::Create('${icoPath.replace(/'/g, "''")}')
$bw = New-Object System.IO.BinaryWriter $fs
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]1)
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
  throw new Error('Could not find .NET Framework csc.exe');
}

console.log('[1/4] Preparing private Vendor Studio output (preserving data/)...');
ensureDir(path.join(outDir, 'app'));
ensureDir(path.join(outDir, 'runtime'));
ensureDir(path.join(outDir, 'data'));

let vendorPrivateKey;
const configuredKeyFile = process.env.LAW_OFFICE_SIGNING_KEY_FILE?.trim();
if (configuredKeyFile && fs.existsSync(configuredKeyFile)) {
  vendorPrivateKey = fs.readFileSync(configuredKeyFile, 'utf8').trim();
} else {
  const pair = crypto.generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  });
  vendorPrivateKey = pair.privateKey;
  fs.writeFileSync(path.join(outDir, 'data', '.signing-public.pem'), pair.publicKey, { mode: 0o600 });
  if (vendorPrivateKey) {
    fs.writeFileSync(path.join(outDir, 'data', '.signing-key.pem'), vendorPrivateKey, { mode: 0o600 });
  }
}
if (configuredKeyFile && fs.existsSync(configuredKeyFile)) {
  const publicKey = crypto.createPublicKey(vendorPrivateKey).export({ type: 'spki', format: 'pem' }).toString();
  fs.writeFileSync(path.join(outDir, 'data', '.signing-public.pem'), publicKey, { mode: 0o600 });
  fs.writeFileSync(path.join(outDir, 'data', '.signing-key.pem'), vendorPrivateKey, { mode: 0o600 });
}

const publicKeyPem = fs.existsSync(path.join(outDir, 'data', '.signing-public.pem'))
  ? fs.readFileSync(path.join(outDir, 'data', '.signing-public.pem'), 'utf8').trim()
  : '';
if (publicKeyPem) {
  for (const sourceFile of [
    path.join(rootDir, 'server', 'src', 'db', 'license.ts'),
    path.join(rootDir, 'vendor-studio', 'systemCore.ts')
  ]) {
    const source = fs.readFileSync(sourceFile, 'utf8');
    const updated = source.replace(
      /-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/,
      publicKeyPem
    );
    fs.writeFileSync(sourceFile, updated, 'utf8');
  }
}

console.log('[2/4] Bundling private Vendor Studio server...');
const esbuildBin = path.join(rootDir, 'node_modules', 'esbuild', 'bin', 'esbuild');
execFileSync(
  process.execPath,
  [
    esbuildBin,
    path.join(rootDir, 'vendor-studio', 'server.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--target=node24',
    '--minify',
    '--external:node:*',
    "--banner:js=import { createRequire as __sanadCreateRequire } from 'node:module'; const require = __sanadCreateRequire(import.meta.url);",
    `--outfile=${path.join(outDir, 'app', 'vendor-server.mjs')}`
  ],
  { cwd: rootDir, stdio: 'inherit' }
);

console.log('[3/4] Copying portable Node.js 24 runtime & cloudflared...');
try {
  fs.copyFileSync(process.execPath, path.join(outDir, 'runtime', 'node.exe'));
} catch {
  console.log('      (runtime/node.exe is currently in use)');
}
if (fs.existsSync(cachedCloudflared)) {
  try {
    fs.copyFileSync(cachedCloudflared, path.join(outDir, 'cloudflared.exe'));
  } catch {
    console.log('      (cloudflared.exe is currently in use)');
  }
}

console.log('[4/4] Generating icon & compiling SanadVendorStudio.exe...');
const icoPath = path.join(rootDir, 'scripts', 'launcher', 'vendor.ico');
generateVendorIcon(icoPath);

const cscExe = findCscExe();
const launcherCs = path.join(rootDir, 'scripts', 'launcher', 'SanadVendorLauncher.cs');
const exeTemp = path.join(outDir, '.SanadVendorStudio.tmp.exe');
const exeOut = path.join(outDir, 'SanadVendorStudio.exe');
try {
  try { fs.rmSync(exeTemp, { force: true }); } catch {}
  execFileSync(
    cscExe,
    [
      '/nologo',
      '/optimize+',
      '/target:winexe',
      `/win32icon:${icoPath}`,
      `/out:${exeTemp}`,
      '/reference:System.dll',
      '/reference:System.Drawing.dll',
      '/reference:System.Windows.Forms.dll',
      launcherCs
    ],
    { cwd: rootDir, stdio: 'inherit' }
  );
  fs.copyFileSync(exeTemp, exeOut);
} catch (err) {
  console.error('Could not overwrite SanadVendorStudio.exe (is it currently open?).', err);
  process.exit(1);
} finally {
  try { fs.rmSync(exeTemp, { force: true }); } catch {}
}

const ownerGuide = [
  'Sanad Vendor Studio - لوحة المطور ومالك النظام الخاصة (سري - لا تُوزع للعملاء)',
  '================================================================================',
  '',
  '1. هذه الأداة خاصة بك وحدك لتوليد السيريال وإدارة المشتركين والتحكم في أساس النظام.',
  '   لا ترسل هذا المجلد لأي عميل أبداً (يحتوي على مفتاح التوقيع الخاص).',
  '',
  '2. للتشغيل: اضغط مزدوجاً على SanadVendorStudio.exe',
  '   اسم المستخدم الافتراضي: owner',
  '   اضبط SANAD_VENDOR_PASS قبل التشغيل واستخدم كلمة مرور قوية فريدة.',
  '   (غيّر كلمة المرور من تبويب الأمان والحساب).',
  '',
  '3. للتحكم من الموبايل عن بُعد:',
  '   اضغط كليك يمين على أيقونة المفتاح الذهبي بجانب الساعة ←',
  '   "تشغيل رابط التحكم من الموبايل أونلاين (Cloudflare Tunnel)"',
  '   وسينسخ لك رابط https://...trycloudflare.com لتفتحه على هاتفك فوراً.'
].join('\r\n');

fs.writeFileSync(path.join(outDir, 'اقرأني - لوحة المطور الخاصة (لا تُوزع للعملاء).txt'), ownerGuide, 'utf8');

console.log('\nDone! Private Vendor Studio ready at:');
console.log(`  Folder: ${outDir}`);
console.log(`  EXE   : ${exeOut}`);
