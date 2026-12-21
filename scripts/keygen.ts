import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

function requireSigningKey(): string {
  const inlineKey = process.env.LAW_OFFICE_SIGNING_KEY?.trim();
  if (inlineKey) return inlineKey;
  const keyFile = process.env.LAW_OFFICE_SIGNING_KEY_FILE?.trim();
  if (!keyFile) {
    throw new Error('LAW_OFFICE_SIGNING_KEY_FILE or LAW_OFFICE_SIGNING_KEY is required');
  }
  try {
    return fs.readFileSync(keyFile, 'utf8').trim();
  } catch {
    throw new Error(`Unable to read the signing key file: ${keyFile}`);
  }
}

export interface KeygenOptions {
  machineId: string;
  days?: number;
  expiresAt?: string;
  lifetime?: boolean;
  plan?: string;
  maxUsers?: number | null;
  maxDesktopDevices?: number | null;
  maxMobileDevices?: number | null;
  maxOfflineDays?: number | null;
  onlineCheckUrl?: string | null;
  subscriberId?: string | null;
}

export interface LicenseLeasePayload {
  m: string; // Machine ID
  s: 'active' | 'trial' | 'suspended' | 'expired' | 'revoked';
  e: string; // Expiry YYYY-MM-DD
  p?: string; // Plan
  v: string; // Verified-at ISO timestamp
  u: string; // Valid-until ISO timestamp (grace deadline)
  mu?: number | null;
  md?: number | null;
  mm?: number | null;
  od?: number | null;
}

export function signLeaseToken(payload: LicenseLeasePayload): string {
  const cleanPayload: Record<string, unknown> = {
    m: payload.m.trim().toUpperCase(),
    s: payload.s,
    e: payload.e,
    p: (payload.p || 'PRO').trim().toUpperCase(),
    v: payload.v,
    u: payload.u
  };
  if (typeof payload.mu === 'number' && Number.isFinite(payload.mu) && payload.mu >= 1) {
    cleanPayload.mu = Math.floor(payload.mu);
  }
  if (typeof payload.md === 'number' && Number.isFinite(payload.md) && payload.md >= 0) {
    cleanPayload.md = Math.floor(payload.md);
  }
  if (typeof payload.mm === 'number' && Number.isFinite(payload.mm) && payload.mm >= 0) {
    cleanPayload.mm = Math.floor(payload.mm);
  }
  if (typeof payload.od === 'number' && Number.isFinite(payload.od) && payload.od >= 0) {
    cleanPayload.od = Math.floor(payload.od);
  }

  const payloadB64 = Buffer.from(JSON.stringify(cleanPayload), 'utf8').toString('base64url');
  const privateKey = requireSigningKey();
  const sigBuf = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), privateKey);
  return `ELG_LEASE.${payloadB64}.${sigBuf.toString('base64url')}`;
}

export function generateLicenseKey(options: KeygenOptions): {
  serialKey: string;
  machineId: string;
  expiresAt: string;
  plan: string;
} {
  const machineId = options.machineId.trim().toUpperCase();
  if (!machineId || machineId.length < 8) {
    throw new Error('Invalid Machine ID (minimum 8 characters required).');
  }

  let expiresAt = '';
  if (options.lifetime) {
    expiresAt = '9999-12-31';
  } else if (options.expiresAt) {
    const cleanExp = options.expiresAt.trim();
    const expMs = Date.parse(`${cleanExp}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(cleanExp) ||
      Number.isNaN(expMs) ||
      new Date(expMs).toISOString().slice(0, 10) !== cleanExp
    ) {
      throw new Error('Invalid expiration date format (expected valid YYYY-MM-DD).');
    }
    expiresAt = cleanExp;
  } else {
    const days = options.days && options.days > 0 ? options.days : 365;
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + days);
    expiresAt = d.toISOString().slice(0, 10);
  }

  const plan = (options.plan?.trim() || 'PRO').toUpperCase();
  const payload: Record<string, unknown> = {
    m: machineId,
    e: expiresAt,
    p: plan,
    i: new Date().toISOString().slice(0, 10)
  };
  if (typeof options.maxUsers === 'number' && Number.isFinite(options.maxUsers) && options.maxUsers > 0) {
    payload.mu = Math.floor(options.maxUsers);
  }
  if (
    typeof options.maxDesktopDevices === 'number' &&
    Number.isFinite(options.maxDesktopDevices) &&
    options.maxDesktopDevices >= 0
  ) {
    payload.md = Math.floor(options.maxDesktopDevices);
  }
  if (
    typeof options.maxMobileDevices === 'number' &&
    Number.isFinite(options.maxMobileDevices) &&
    options.maxMobileDevices >= 0
  ) {
    payload.mm = Math.floor(options.maxMobileDevices);
  }
  if (
    typeof options.maxOfflineDays === 'number' &&
    Number.isFinite(options.maxOfflineDays) &&
    options.maxOfflineDays >= 0
  ) {
    payload.od = Math.floor(options.maxOfflineDays);
  }
  if (options.onlineCheckUrl && options.onlineCheckUrl.trim()) {
    payload.cu = options.onlineCheckUrl.trim().replace(/\/+$/, '');
  }
  if (options.subscriberId && options.subscriberId.trim()) {
    payload.sid = options.subscriberId.trim();
  }

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const privateKey = requireSigningKey();
  const sigBuf = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), privateKey);
  const sigB64 = sigBuf.toString('base64url');

  return {
    serialKey: `ELG1.${payloadB64}.${sigB64}`,
    machineId,
    expiresAt,
    plan
  };
}

function parseCliArgs(argv: string[]): Partial<KeygenOptions> {
  const opts: Partial<KeygenOptions> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--machine' && argv[i + 1]) {
      opts.machineId = argv[i + 1];
      i += 1;
    } else if (arg === '--days' && argv[i + 1]) {
      opts.days = Number(argv[i + 1]);
      i += 1;
    } else if (arg === '--expires' && argv[i + 1]) {
      opts.expiresAt = argv[i + 1];
      i += 1;
    } else if (arg === '--lifetime') {
      opts.lifetime = true;
    } else if (arg === '--plan' && argv[i + 1]) {
      opts.plan = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

function resolveDurationChoice(choice: string): { days?: number; lifetime?: boolean } | null {
  switch (choice.trim()) {
    case '1':
      return { days: 7 };
    case '2':
      return { days: 30 };
    case '3':
      return { days: 365 };
    case '4':
      return { lifetime: true };
    default:
      return null;
  }
}

function printGeneratedLicense(res: ReturnType<typeof generateLicenseKey>): void {
  console.log('\n==============================================================');
  console.log('  Generated Serial Key');
  console.log('==============================================================');
  console.log(`Machine ID : ${res.machineId}`);
  console.log(`Plan Type  : ${res.plan}`);
  console.log(`Expires At : ${res.expiresAt === '9999-12-31' ? 'Lifetime' : res.expiresAt}`);
  console.log('\nSerial Key:');
  console.log(res.serialKey);
  console.log('==============================================================\n');
}

class InteractivePrompt {
  private rl: readline.Interface;
  private queue: string[] = [];
  private waiters: Array<(line: string | null) => void> = [];
  private closed = false;

  constructor() {
    this.rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    this.rl.on('line', (line) => {
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(line);
      } else {
        this.queue.push(line);
      }
    });
    this.rl.on('close', () => {
      this.closed = true;
      while (this.waiters.length > 0) {
        this.waiters.shift()!(null);
      }
    });
  }

  async ask(promptText: string): Promise<string> {
    process.stdout.write(promptText);
    if (this.queue.length > 0) {
      return this.queue.shift()!;
    }
    if (this.closed) {
      throw new Error('Input stream closed before completing prompts.');
    }
    const line = await new Promise<string | null>((resolve) => {
      this.waiters.push(resolve);
    });
    if (line === null) {
      throw new Error('Input stream closed before completing prompts.');
    }
    return line;
  }

  close(): void {
    this.rl.close();
  }
}

async function promptUntilValid(
  prompt: InteractivePrompt,
  promptText: string,
  errorText: string,
  validate: (answer: string) => boolean
): Promise<string> {
  while (true) {
    const answer = (await prompt.ask(promptText)).trim();
    if (validate(answer)) {
      return answer;
    }
    console.log(errorText);
  }
}

async function runCli() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.machineId) {
    const res = generateLicenseKey({
      machineId: cli.machineId,
      days: cli.days,
      expiresAt: cli.expiresAt,
      lifetime: cli.lifetime,
      plan: cli.plan
    });
    printGeneratedLicense(res);
    return;
  }

  const prompt = new InteractivePrompt();
  try {
    console.log('\n==============================================================');
    console.log('  Law Office License Key Generator (Keygen)');
    console.log('==============================================================\n');

    const machineId = await promptUntilValid(
      prompt,
      'Enter Client Machine ID: ',
      'Invalid Machine ID. Please enter at least 8 characters.',
      (v) => v.length >= 8
    );

    console.log('\nSelect Plan Type:');
    console.log('  1 = TRIAL (Limited to 10 records per section)');
    console.log('  2 = PRO (Unlimited full features)');
    const planChoice = await promptUntilValid(
      prompt,
      'Enter choice (1 or 2): ',
      'Invalid choice. Please enter 1 or 2.',
      (v) => v === '1' || v === '2'
    );
    const plan = planChoice === '1' ? 'TRIAL' : 'PRO';

    console.log('\nSelect License Duration:');
    console.log('  1 = Trial (7 Days)');
    console.log('  2 = Monthly (30 Days)');
    console.log('  3 = Yearly (365 Days)');
    console.log('  4 = Lifetime (Unlimited duration)');
    const durationChoice = await promptUntilValid(
      prompt,
      'Enter choice (1, 2, 3, or 4): ',
      'Invalid choice. Please enter 1, 2, 3, or 4.',
      (v) => resolveDurationChoice(v) !== null
    );
    const duration = resolveDurationChoice(durationChoice)!;

    const res = generateLicenseKey({
      machineId,
      plan,
      days: duration.days,
      lifetime: duration.lifetime
    });
    printGeneratedLicense(res);
  } finally {
    prompt.close();
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  /^keygen\./i.test(path.basename(process.argv[1])) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  runCli().catch((err) => {
    console.error('Keygen Error:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
