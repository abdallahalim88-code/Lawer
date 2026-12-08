import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export class AppError extends Error {
  statusCode: number;
  fieldErrors?: Record<string, string>;

  constructor(message: string, statusCode = 400, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.fieldErrors = fieldErrors;
  }
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function todayIsoDate(referenceDate: Date = new Date()): string {
  return referenceDate.toISOString().slice(0, 10);
}

export function nowIsoDateTime(referenceDate: Date = new Date()): string {
  return referenceDate.toISOString().slice(0, 16);
}

export type PaperEntity = 'cases' | 'poa' | 'admin_works';

const ENTITY_TABLE: Record<PaperEntity, string> = {
  cases: 'cases',
  poa: 'powers_of_attorney',
  admin_works: 'admin_works'
};

function getLastCounter(db: DatabaseSync, entity: PaperEntity): number {
  const row = db
    .prepare('SELECT last_number FROM file_counters WHERE entity_type = ?')
    .get(entity) as { last_number: number } | undefined;
  return row ? Number(row.last_number) : 0;
}

function setLastCounter(db: DatabaseSync, entity: PaperEntity, val: number): void {
  db.prepare(
    `INSERT INTO file_counters (entity_type, last_number)
     VALUES (?, ?)
     ON CONFLICT(entity_type) DO UPDATE SET last_number = excluded.last_number`
  ).run(entity, val);
}

function paperNumberExists(db: DatabaseSync, entity: PaperEntity, value: string, excludeId?: string): boolean {
  const table = ENTITY_TABLE[entity];
  if (excludeId) {
    return Boolean(
      db
        .prepare(`SELECT id FROM ${table} WHERE paper_file_number = ? AND id != ?`)
        .get(value, excludeId)
    );
  }
  return Boolean(db.prepare(`SELECT id FROM ${table} WHERE paper_file_number = ?`).get(value));
}

export function getNextPaperFileNumber(db: DatabaseSync, entity: PaperEntity): string {
  let candidate = getLastCounter(db, entity) + 1;
  while (paperNumberExists(db, entity, String(candidate))) {
    candidate += 1;
  }
  return String(candidate);
}

export function reservePaperFileNumber(db: DatabaseSync, entity: PaperEntity, requested?: string): string {
  const trimmed = requested?.trim() ?? '';
  const currentCounter = getLastCounter(db, entity);

  if (trimmed) {
    if (paperNumberExists(db, entity, trimmed)) {
      throw new AppError('رقم الفايل الورقي مسجل مسبقًا لملف آخر', 409, {
        paperFileNumber: 'رقم الفايل الورقي مستخدم بالفعل'
      });
    }
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (parsed === currentCounter + 1) {
        setLastCounter(db, entity, parsed);
      }
    }
    return trimmed;
  }

  const nextNumStr = getNextPaperFileNumber(db, entity);
  setLastCounter(db, entity, Number(nextNumStr));
  return nextNumStr;
}

export function validateAndSyncPaperFileOnUpdate(
  db: DatabaseSync,
  entity: PaperEntity,
  id: string,
  requested: string | undefined,
  existingNumber: string
): string {
  const trimmed = requested?.trim() ?? '';
  const finalValue = trimmed || existingNumber || getNextPaperFileNumber(db, entity);

  if (paperNumberExists(db, entity, finalValue, id)) {
    throw new AppError('رقم الفايل الورقي مسجل لملف آخر', 409, {
      paperFileNumber: 'رقم الفايل الورقي مستخدم بالفعل'
    });
  }

  if (/^\d+$/.test(finalValue)) {
    const parsed = Number(finalValue);
    const currentCounter = getLastCounter(db, entity);
    if (parsed === currentCounter + 1) {
      setLastCounter(db, entity, parsed);
    }
  }
  return finalValue;
}

export function resetPaperFileCounters(db: DatabaseSync): void {
  setLastCounter(db, 'cases', 0);
  setLastCounter(db, 'poa', 0);
  setLastCounter(db, 'admin_works', 0);
}
