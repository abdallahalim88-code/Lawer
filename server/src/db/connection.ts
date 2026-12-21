import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initializeSchema } from './schema.ts';
import { initializeCleanDatabase, seedDemoData } from './seed.ts';

export function createDatabase(
  dbPath: string,
  options?: { seed?: boolean; mode?: 'demo' | 'clean'; referenceDate?: Date }
): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  initializeSchema(db);

  if (options?.seed !== false) {
    if (options?.mode === 'clean') {
      initializeCleanDatabase(db);
    } else {
      seedDemoData(db, false, options?.referenceDate);
    }
  }

  return db;
}
