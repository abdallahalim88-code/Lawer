import type { DatabaseSync } from 'node:sqlite';
import {
  APPEAL_DEFAULT_DAYS,
  DEFAULT_LOOKUP_TERMS,
  type LookupTerm,
  type LookupTermCategory,
  type LookupTermsMap
} from '../../../shared/types.ts';
import { validateLookupTermInput, type LookupTermInput } from '../../../shared/validation.ts';
import { AppError, generateId, todayIsoDate } from './helpers.ts';

interface LookupTermRow {
  id: string;
  category: LookupTermCategory;
  label: string;
  appeal_days: number | null;
  sort_order: number;
  is_system: number;
  created_at: string;
}

function mapTermRow(row: LookupTermRow): LookupTerm {
  return {
    id: row.id,
    category: row.category,
    label: row.label,
    appealDays: row.appeal_days === null || row.appeal_days === undefined ? null : Number(row.appeal_days),
    sortOrder: Number(row.sort_order ?? 0),
    isSystem: row.is_system === 1,
    createdAt: row.created_at
  };
}

function migrateEgyptianTermsV2(db: DatabaseSync): void {
  const migrated = db
    .prepare("SELECT value FROM system_meta WHERE key = 'terms_v2_eg_migrated'")
    .get() as { value?: string } | undefined;
  if (migrated?.value === '1') {
    return;
  }

  const today = todayIsoDate();
  const hasJazaie = db
    .prepare("SELECT id FROM lookup_terms WHERE category = 'case_types' AND label = 'جزائي'")
    .get() as { id: string } | undefined;
  const hasJozie = db
    .prepare("SELECT id FROM lookup_terms WHERE category = 'case_types' AND label = 'جزئي'")
    .get() as { id: string } | undefined;

  if (hasJazaie && !hasJozie) {
    db.prepare("UPDATE lookup_terms SET label = 'جزئي' WHERE id = ?").run(hasJazaie.id);
  } else if (hasJazaie && hasJozie) {
    db.prepare('DELETE FROM lookup_terms WHERE id = ?').run(hasJazaie.id);
  }

  const maxCaseOrderRow = db
    .prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM lookup_terms WHERE category = 'case_types'")
    .get() as { m: number };
  let caseOrder = Number(maxCaseOrderRow.m) + 1;
  const insertTerm = db.prepare(
    `INSERT OR IGNORE INTO lookup_terms (id, category, label, appeal_days, sort_order, is_system, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  );
  for (const label of ['جنح جزئي', 'جنح مستأنف', 'جزئي']) {
    const exists = db
      .prepare("SELECT id FROM lookup_terms WHERE category = 'case_types' AND label = ?")
      .get(label);
    if (!exists) {
      insertTerm.run(generateId('term'), 'case_types', label, null, caseOrder++, today);
    }
  }

  const maxDegOrderRow = db
    .prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM lookup_terms WHERE category = 'litigation_degrees'")
    .get() as { m: number };
  let degOrder = Number(maxDegOrderRow.m) + 1;
  for (const [label, days] of [
    ['مستأنف عادي', 60],
    ['مستأنف مستعجل', 15]
  ] as const) {
    const exists = db
      .prepare("SELECT id FROM lookup_terms WHERE category = 'litigation_degrees' AND label = ?")
      .get(label);
    if (!exists) {
      insertTerm.run(generateId('term'), 'litigation_degrees', label, days, degOrder++, today);
    }
  }

  db.prepare(
    `INSERT INTO system_meta (key, value) VALUES ('terms_v2_eg_migrated', '1')
     ON CONFLICT(key) DO UPDATE SET value = '1'`
  ).run();
}

export function ensureDefaultLookupTerms(db: DatabaseSync, forceReset = false): void {
  if (forceReset) {
    db.exec(
      "DELETE FROM lookup_terms; DELETE FROM system_meta WHERE key IN ('terms_initialized', 'terms_v2_eg_migrated');"
    );
  }

  const meta = db
    .prepare("SELECT value FROM system_meta WHERE key = 'terms_initialized'")
    .get() as { value?: string } | undefined;

  if (!forceReset && meta?.value === '1') {
    migrateEgyptianTermsV2(db);
    return;
  }

  const today = todayIsoDate();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO lookup_terms (id, category, label, appeal_days, sort_order, is_system, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  );

  const groups: Array<{ category: LookupTermCategory; values: readonly string[] }> = [
    { category: 'case_types', values: DEFAULT_LOOKUP_TERMS.caseTypes },
    { category: 'litigation_degrees', values: DEFAULT_LOOKUP_TERMS.litigationDegrees },
    { category: 'poa_types', values: DEFAULT_LOOKUP_TERMS.poaTypes },
    { category: 'admin_work_types', values: DEFAULT_LOOKUP_TERMS.adminWorkTypes },
    { category: 'doc_categories', values: DEFAULT_LOOKUP_TERMS.docCategories },
    { category: 'payment_methods', values: DEFAULT_LOOKUP_TERMS.paymentMethods }
  ];

  for (const group of groups) {
    group.values.forEach((label, idx) => {
      const appealDays =
        group.category === 'litigation_degrees' ? (APPEAL_DEFAULT_DAYS[label] ?? 40) : null;
      const stableId = `sys_${group.category}_${idx + 1}`;
      insert.run(stableId, group.category, label, appealDays, idx + 1, today);
    });
  }

  db.prepare(
    `INSERT INTO system_meta (key, value) VALUES ('terms_initialized', '1')
     ON CONFLICT(key) DO UPDATE SET value = '1'`
  ).run();
  db.prepare(
    `INSERT INTO system_meta (key, value) VALUES ('terms_v2_eg_migrated', '1')
     ON CONFLICT(key) DO UPDATE SET value = '1'`
  ).run();
}

export class TermsRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  getAll(): LookupTermsMap {
    ensureDefaultLookupTerms(this.db);
    const rows = this.db
      .prepare('SELECT * FROM lookup_terms ORDER BY sort_order ASC, created_at ASC, id ASC')
      .all() as unknown as LookupTermRow[];

    const items = rows.map(mapTermRow);
    const byCat = (cat: LookupTermCategory): string[] =>
      items.filter((t) => t.category === cat).map((t) => t.label);

    const appealDaysByDegree: Record<string, number> = { ...APPEAL_DEFAULT_DAYS };
    for (const item of items) {
      if (item.category === 'litigation_degrees' && item.appealDays !== null) {
        appealDaysByDegree[item.label] = item.appealDays;
      }
    }

    return {
      caseTypes: byCat('case_types'),
      litigationDegrees: byCat('litigation_degrees'),
      appealDaysByDegree,
      poaTypes: byCat('poa_types'),
      adminWorkTypes: byCat('admin_work_types'),
      docCategories: byCat('doc_categories'),
      paymentMethods: byCat('payment_methods'),
      items
    };
  }

  getAppealDaysMap(): Record<string, number> {
    return this.getAll().appealDaysByDegree;
  }

  create(input: LookupTermInput): LookupTerm {
    ensureDefaultLookupTerms(this.db);
    const validation = validateLookupTermInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات المصطلح المدخلة', 400, validation.errors);
    }

    const category = input.category as LookupTermCategory;
    const label = input.label.trim();

    const duplicate = this.db
      .prepare('SELECT id FROM lookup_terms WHERE category = ? AND label = ?')
      .get(category, label);
    if (duplicate) {
      throw new AppError('هذا المصطلح مسجل بالفعل ضمن نفس القائمة', 409, {
        label: 'المصطلح موجود مسبقًا'
      });
    }

    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM lookup_terms WHERE category = ?')
      .get(category) as { max_order: number };
    const sortOrder =
      typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
        ? Math.floor(input.sortOrder)
        : Number(maxRow.max_order) + 1;
    const appealDays =
      category === 'litigation_degrees'
        ? input.appealDays !== undefined && input.appealDays !== null
          ? input.appealDays
          : 40
        : null;

    const id = generateId('term');
    const createdAt = todayIsoDate();

    this.db
      .prepare(
        `INSERT INTO lookup_terms (id, category, label, appeal_days, sort_order, is_system, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      )
      .run(id, category, label, appealDays, sortOrder, createdAt);

    const row = this.db.prepare('SELECT * FROM lookup_terms WHERE id = ?').get(id) as unknown as LookupTermRow;
    return mapTermRow(row);
  }

  update(id: string, input: { label: string; appealDays?: number | null; sortOrder?: number }): LookupTerm {
    const existing = this.db.prepare('SELECT * FROM lookup_terms WHERE id = ?').get(id) as unknown as
      | LookupTermRow
      | undefined;
    if (!existing) {
      throw new AppError('المصطلح غير موجود', 404);
    }

    const validation = validateLookupTermInput({
      category: existing.category,
      label: input.label,
      appealDays: input.appealDays,
      sortOrder: input.sortOrder
    });
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات المصطلح المدخلة', 400, validation.errors);
    }

    const label = input.label.trim();
    const duplicate = this.db
      .prepare('SELECT id FROM lookup_terms WHERE category = ? AND label = ? AND id != ?')
      .get(existing.category, label, id);
    if (duplicate) {
      throw new AppError('يوجد مصطلح آخر بنفس الاسم في هذه القائمة', 409, {
        label: 'المصطلح موجود مسبقًا'
      });
    }

    const nextOrder =
      typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
        ? Math.floor(input.sortOrder)
        : existing.sort_order;
    const nextAppealDays =
      existing.category === 'litigation_degrees'
        ? input.appealDays !== undefined
          ? input.appealDays
          : existing.appeal_days
        : null;

    this.db
      .prepare('UPDATE lookup_terms SET label = ?, appeal_days = ?, sort_order = ? WHERE id = ?')
      .run(label, nextAppealDays, nextOrder, id);

    const updated = this.db.prepare('SELECT * FROM lookup_terms WHERE id = ?').get(id) as unknown as LookupTermRow;
    return mapTermRow(updated);
  }

  delete(id: string): void {
    const existing = this.db.prepare('SELECT * FROM lookup_terms WHERE id = ?').get(id) as unknown as
      | LookupTermRow
      | undefined;
    if (!existing) {
      throw new AppError('المصطلح غير موجود', 404);
    }

    const countRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM lookup_terms WHERE category = ?')
      .get(existing.category) as { count: number };
    if (countRow.count <= 1) {
      throw new AppError('يجب الإبقاء على عنصر واحد على الأقل داخل القائمة', 400);
    }

    this.db.prepare('DELETE FROM lookup_terms WHERE id = ?').run(id);
  }

  resetDefaults(): LookupTermsMap {
    ensureDefaultLookupTerms(this.db, true);
    return this.getAll();
  }
}
