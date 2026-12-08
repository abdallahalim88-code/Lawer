import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import type { LicenseStatus } from '../../../shared/types.ts';

// Ed25519 public key ONLY — private signing key lives exclusively in scripts/keygen.ts
const VENDOR_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAXPKTI/QtsGu7hxX42yNK7Y/XKKcwf6rrLI7FxJFxWf8=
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
    payload = {
      m: parsed.m.trim().toUpperCase(),
      e: parsed.e,
      p: parsed.p?.trim() || 'PRO',
      i: parsed.i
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

  if (payload.m !== machineId) {
    return {
      valid: false,
      reason: 'machine_mismatch',
      machineId,
      expiresAt: payload.e,
      plan: payload.p ?? 'PRO',
      daysRemaining: null
    };
  }

  const refDate = options?.referenceDate ?? new Date();
  const todayStr = refDate.toISOString().slice(0, 10);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const expiryMs = Date.parse(`${payload.e}T00:00:00Z`);
  const daysRemaining = Math.round((expiryMs - todayMs) / 86400000);

  if (daysRemaining < 0) {
    return {
      valid: false,
      reason: 'expired',
      machineId,
      expiresAt: payload.e,
      plan: payload.p ?? 'PRO',
      daysRemaining
    };
  }

  return {
    valid: true,
    reason: 'valid',
    machineId,
    expiresAt: payload.e,
    plan: payload.p ?? 'PRO',
    daysRemaining: payload.e === '9999-12-31' ? null : daysRemaining
  };
}

