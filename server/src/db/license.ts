import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LicenseStatus } from '../../../shared/types.ts';

// Ed25519 public key ONLY — private signing key lives exclusively in scripts/keygen.ts
const VENDOR_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAge1rw9WZlypGV9amMXfLfMeJHH2bADXAW1NukEuvEWc=
-----END PUBLIC KEY-----`;

let cachedMachineId: string | null = null;

function readHardwareUuid(): string {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync(
        'reg',
        ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
        { encoding: 'utf8', timeout: 2500, windowsHide: true }
      );
      const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
      if (match?.[1]) {
        return match[1].trim();
      }
    } else if (process.platform === 'linux') {
      for (const p of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
        if (fs.existsSync(p)) {
          const val = fs.readFileSync(p, 'utf8').trim();
          if (val) return val;
        }
      }
      // In minimal containers (Docker node:24-slim) without /etc/machine-id, persist a stable UUID beside the SQLite DB
      const dbEnv = process.env.LAW_OFFICE_DB_PATH?.trim();
      if (dbEnv && dbEnv !== ':memory:') {
        const idFile = path.join(path.dirname(path.resolve(dbEnv)), '.machine-id');
        if (fs.existsSync(idFile)) {
          const saved = fs.readFileSync(idFile, 'utf8').trim();
          if (saved) return saved;
        }
        const generated = crypto.randomUUID();
        fs.mkdirSync(path.dirname(idFile), { recursive: true });
        fs.writeFileSync(idFile, generated, 'utf8');
        return generated;
      }
    } else if (process.platform === 'darwin') {
      const out = execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], {
        encoding: 'utf8',
        timeout: 2500
      });
      const match = out.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/);
      if (match?.[1]) return match[1].trim();
    }
  } catch {
    // Fall back to deterministic OS/hardware fingerprint below
  }

  const nics = os.networkInterfaces();
  const macs: string[] = [];
  for (const entries of Object.values(nics)) {
    for (const item of entries ?? []) {
      if (!item.internal && item.mac && item.mac !== '00:00:00:00:00:00') {
        macs.push(item.mac);
      }
    }
  }
  macs.sort();
  return `${os.hostname()}|${macs.join(',')}`;
}

export function getMachineId(): string {
  if (process.env.LAW_OFFICE_MACHINE_ID?.trim()) {
    return process.env.LAW_OFFICE_MACHINE_ID.trim().toUpperCase();
  }
  if (cachedMachineId) {
    return cachedMachineId;
  }

  const hwUuid = readHardwareUuid();
  const cpuModel = os.cpus()[0]?.model ?? '';
  const fingerprint = `${process.platform}|${os.arch()}|${cpuModel}|${hwUuid}`;
  const hex = crypto.createHash('sha256').update(fingerprint).digest('hex').slice(0, 16).toUpperCase();
  cachedMachineId = `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
  return cachedMachineId;
}

export interface LicensePayload {
  m: string; // Machine ID
  e: string; // Expiry YYYY-MM-DD (or 9999-12-31 for lifetime)
  p?: string; // Plan label
  i?: string; // Issued date YYYY-MM-DD
  mu?: number; // Max active users
  md?: number; // Max desktop devices
  mm?: number; // Max mobile devices
  od?: number; // Max offline grace days (0 = always online / 15m cache)
  cu?: string; // Online check server base URL
  sid?: string; // Vendor subscriber ID
}

export interface LicenseLeasePayload {
  m: string;
  s: 'active' | 'trial' | 'suspended' | 'expired' | 'revoked';
  e: string;
  p?: string;
  v: string; // Verified-at ISO timestamp
  u: string; // Valid-until ISO timestamp
  mu?: number | null;
  md?: number | null;
  mm?: number | null;
  od?: number | null;
}

const CLOCK_HWM_SALT = 'SANAD_CLOCK_GUARD_V1_9f4b2c71';

function parseOptionalInt(val: unknown, min = 0): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min) return null;
  return Math.floor(n);
}

export function signClockHwm(machineId: string, timestampMs: number): string {
  const ts = Math.floor(timestampMs);
  const key = `${machineId.trim().toUpperCase()}|${CLOCK_HWM_SALT}`;
  const sig = crypto.createHmac('sha256', key).update(String(ts)).digest('hex').slice(0, 24);
  return `${ts}.${sig}`;
}

export function verifyClockHwm(machineId: string, rawValue: string | undefined | null): number | null {
  if (!rawValue || typeof rawValue !== 'string') return null;
  const idx = rawValue.indexOf('.');
  if (idx <= 0) return null;
  const tsRaw = rawValue.slice(0, idx);
  const sigRaw = rawValue.slice(idx + 1);
  const ts = Number(tsRaw);
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const expected = signClockHwm(machineId, ts);
  const expectedSig = expected.slice(expected.indexOf('.') + 1);
  try {
    if (sigRaw.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sigRaw, 'utf8'), Buffer.from(expectedSig, 'utf8'))) {
      return null;
    }
    return Math.floor(ts);
  } catch {
    return null;
  }
}

export function verifyLeaseToken(
  rawLease: string | undefined | null,
  expectedMachineId?: string
): LicenseLeasePayload | null {
  if (!rawLease || typeof rawLease !== 'string') return null;
  const trimmed = rawLease.replace(/\s+/g, '');
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'ELG_LEASE') return null;

  try {
    const [, payloadB64, sigB64] = parts;
    const publicKey = process.env.LAW_OFFICE_PUBLIC_KEY?.trim() || VENDOR_PUBLIC_KEY_PEM;
    const isAuthentic = crypto.verify(
      null,
      Buffer.from(payloadB64, 'utf8'),
      publicKey,
      Buffer.from(sigB64, 'base64url')
    );
    if (!isAuthentic) return null;

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Partial<LicenseLeasePayload>;
    if (!parsed.m || !parsed.s || !parsed.e || !parsed.v || !parsed.u) return null;
    const machineId = (expectedMachineId || getMachineId()).trim().toUpperCase();
    if (parsed.m.trim().toUpperCase() !== machineId) return null;
    if (!['active', 'trial', 'suspended', 'expired', 'revoked'].includes(parsed.s)) return null;
    if (Number.isNaN(Date.parse(parsed.v)) || Number.isNaN(Date.parse(parsed.u))) return null;

    return {
      m: parsed.m.trim().toUpperCase(),
      s: parsed.s,
      e: parsed.e,
      p: parsed.p?.trim() || 'PRO',
      v: parsed.v,
      u: parsed.u,
      mu: parseOptionalInt(parsed.mu, 1),
      md: parseOptionalInt(parsed.md, 0),
      mm: parseOptionalInt(parsed.mm, 0),
      od: parseOptionalInt(parsed.od, 0)
    };
  } catch {
    return null;
  }
}

export function verifyLicenseKey(
  rawKey: string,
  options?: { expectedMachineId?: string; referenceDate?: Date }
): LicenseStatus {
  const machineId = (options?.expectedMachineId || getMachineId()).trim().toUpperCase();
  const trimmed = (rawKey || '').replace(/\s+/g, '');

  if (!trimmed) {
    return {
      valid: false,
      reason: 'unlicensed',
      machineId,
      expiresAt: null,
      plan: null,
      daysRemaining: null
    };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'ELG1') {
    return {
      valid: false,
      reason: 'invalid',
      machineId,
      expiresAt: null,
      plan: null,
      daysRemaining: null
    };
  }

  const [, payloadB64, sigB64] = parts;
  let payload: LicensePayload;
  try {
    const publicKey = process.env.LAW_OFFICE_PUBLIC_KEY?.trim() || VENDOR_PUBLIC_KEY_PEM;
    const sigBuf = Buffer.from(sigB64, 'base64url');
    const isAuthentic = crypto.verify(null, Buffer.from(payloadB64, 'utf8'), publicKey, sigBuf);
    if (!isAuthentic) {
      return {
        valid: false,
        reason: 'invalid',
        machineId,
        expiresAt: null,
        plan: null,
        daysRemaining: null
      };
    }

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Partial<LicensePayload>;
    if (!parsed.m || !parsed.e || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.e)) {
      return {
        valid: false,
        reason: 'invalid',
        machineId,
        expiresAt: null,
        plan: null,
        daysRemaining: null
      };
    }
    const maxUsers = parseOptionalInt(parsed.mu, 1);
    const maxDesktopDevices = parseOptionalInt(parsed.md, 0);
    const maxMobileDevices = parseOptionalInt(parsed.mm, 0);
    const maxOfflineDays = parseOptionalInt(parsed.od, 0);

    payload = {
      m: parsed.m.trim().toUpperCase(),
      e: parsed.e,
      p: parsed.p?.trim() || 'PRO',
      i: parsed.i,
      mu: maxUsers ?? undefined,
      md: maxDesktopDevices ?? undefined,
      mm: maxMobileDevices ?? undefined,
      od: maxOfflineDays ?? undefined,
      cu: typeof parsed.cu === 'string' && parsed.cu.trim() ? parsed.cu.trim().replace(/\/+$/, '') : undefined,
      sid: typeof parsed.sid === 'string' && parsed.sid.trim() ? parsed.sid.trim() : undefined
    };
  } catch {
    return {
      valid: false,
      reason: 'invalid',
      machineId,
      expiresAt: null,
      plan: null,
      daysRemaining: null
    };
  }

  const extendedFields = {
    maxUsers: payload.mu ?? null,
    maxDesktopDevices: payload.md ?? null,
    maxMobileDevices: payload.mm ?? null,
    maxOfflineDays: payload.od ?? null,
    onlineCheckUrl: payload.cu ?? null,
    subscriberId: payload.sid ?? null
  };

  if (payload.m !== machineId) {
    return {
      valid: false,
      reason: 'machine_mismatch',
      machineId,
      expiresAt: payload.e,
      plan: payload.p ?? 'PRO',
      daysRemaining: null,
      ...extendedFields
    };
  }

  const refDate = options?.referenceDate ?? new Date();
  const todayStr = refDate.toISOString().slice(0, 10);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const expiryMs = Date.parse(`${payload.e}T00:00:00Z`);
  if (Number.isNaN(expiryMs) || new Date(expiryMs).toISOString().slice(0, 10) !== payload.e) {
    return {
      valid: false,
      reason: 'invalid',
      machineId,
      expiresAt: null,
      plan: null,
      daysRemaining: null
    };
  }
  const daysRemaining = Math.round((expiryMs - todayMs) / 86400000);

  if (daysRemaining < 0) {
    return {
      valid: false,
      reason: 'expired',
      machineId,
      expiresAt: payload.e,
      plan: payload.p ?? 'PRO',
      daysRemaining,
      ...extendedFields
    };
  }

  return {
    valid: true,
    reason: 'valid',
    machineId,
    expiresAt: payload.e,
    plan: payload.p ?? 'PRO',
    daysRemaining: payload.e === '9999-12-31' ? null : daysRemaining,
    ...extendedFields
  };
}

