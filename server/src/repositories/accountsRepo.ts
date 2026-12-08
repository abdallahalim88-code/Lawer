import type { DatabaseSync } from 'node:sqlite';
import type {
  AccountEntry,
  AccountEntryType,
  AccountsListResponse,
  AccountsSummary
} from '../../../shared/types.ts';
import { validateAccountEntryInput, type AccountEntryInput } from '../../../shared/validation.ts';
import { AppError, generateId, todayIsoDate } from './helpers.ts';

interface AccountEntryRow {
  id: string;
  entry_number: string;
  entry_type: AccountEntryType;
  title: string;
  amount: number;
  entry_date: string;
  payment_method: string;
  client_id: string | null;
  client_name?: string;
  case_id: string | null;
  case_number?: string;
  case_title?: string;
  notes: string;
  created_at: string;
}

function mapAccountRow(row: AccountEntryRow): AccountEntry {
  return {
    id: row.id,
    entryNumber: row.entry_number,
    entryType: row.entry_type,
    title: row.title,
    amount: Number(row.amount),
    entryDate: row.entry_date,
    paymentMethod: row.payment_method,
    clientId: row.client_id,
    clientName: row.client_name ?? '',
    caseId: row.case_id,
    caseNumber: row.case_number ?? '',
    caseTitle: row.case_title ?? '',
    notes: row.notes,
    createdAt: row.created_at
  };
}

export interface AccountFilters {
  search?: string;
  entryType?: string;
  clientId?: string;
  caseId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export class AccountsRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  listWithSummary(filters: AccountFilters = {}): AccountsListResponse {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push(
        '(a.entry_number LIKE ? OR a.title LIKE ? OR a.notes LIKE ? OR cl.name LIKE ? OR cs.case_number LIKE ?)'
      );
      params.push(q, q, q, q, q);
    }
    if (filters.entryType && filters.entryType !== 'all') {
      conditions.push('a.entry_type = ?');
      params.push(filters.entryType);
    }
    if (filters.clientId && filters.clientId !== 'all') {
      conditions.push('a.client_id = ?');
      params.push(filters.clientId);
    }
    if (filters.caseId && filters.caseId !== 'all') {
      conditions.push('a.case_id = ?');
      params.push(filters.caseId);
    }
    if (filters.dateFrom?.trim()) {
      conditions.push('a.entry_date >= ?');
      params.push(filters.dateFrom.trim());
    }
    if (filters.dateTo?.trim()) {
      conditions.push('a.entry_date <= ?');
      params.push(filters.dateTo.trim());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT a.*, cl.name AS client_name, cs.case_number, cs.title AS case_title
         FROM account_entries a
         LEFT JOIN clients cl ON cl.id = a.client_id
         LEFT JOIN cases cs ON cs.id = a.case_id
         ${whereClause}
         ORDER BY a.entry_date DESC, a.created_at DESC`
      )
      .all(...params) as unknown as AccountEntryRow[];

    const entries = rows.map(mapAccountRow);
    const summary = this.computeSummary(entries);
    return { summary, entries };
  }

  private computeSummary(entries: AccountEntry[]): AccountsSummary {
    let totalFeesAgreed = 0;
    let totalCollected = 0;
    let totalCaseExpenses = 0;
    let totalOfficeExpenses = 0;

    for (const item of entries) {
      if (item.entryType === 'fee_agreement') totalFeesAgreed += item.amount;
      if (item.entryType === 'payment_received') totalCollected += item.amount;
      if (item.entryType === 'case_expense') totalCaseExpenses += item.amount;
      if (item.entryType === 'office_expense') totalOfficeExpenses += item.amount;
    }

    const totalExpenses = totalCaseExpenses + totalOfficeExpenses;
    return {
      totalFeesAgreed,
      totalCollected,
      remainingFees: Math.max(0, totalFeesAgreed - totalCollected),
      totalCaseExpenses,
      totalOfficeExpenses,
      totalExpenses,
      netBalance: totalCollected - totalExpenses
    };
  }

  getById(id: string): AccountEntry | null {
    const row = this.db
      .prepare(
        `SELECT a.*, cl.name AS client_name, cs.case_number, cs.title AS case_title
         FROM account_entries a
         LEFT JOIN clients cl ON cl.id = a.client_id
         LEFT JOIN cases cs ON cs.id = a.case_id
         WHERE a.id = ?`
      )
      .get(id) as unknown as AccountEntryRow | undefined;

    return row ? mapAccountRow(row) : null;
  }

  create(input: AccountEntryInput): AccountEntry {
    const normalizedInput: AccountEntryInput = {
      ...input,
      amount: typeof input.amount === 'string' ? Number(input.amount) : input.amount
    };

    const validation = validateAccountEntryInput(normalizedInput);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات القيد المالي', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM account_entries WHERE entry_number = ?')
      .get(normalizedInput.entryNumber.trim());
    if (dup) {
      throw new AppError('رقم القيد المالي مسجل مسبقًا', 409, { entryNumber: 'رقم القيد مستخدم بالفعل' });
    }

    const clientId = normalizedInput.clientId?.trim() || null;
    if (clientId && !this.db.prepare('SELECT id FROM clients WHERE id = ?').get(clientId)) {
      throw new AppError('العميل المختار غير موجود', 404, { clientId: 'العميل غير موجود' });
    }
    const caseId = normalizedInput.caseId?.trim() || null;
    if (caseId && !this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId)) {
      throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
    }

    const id = generateId('acc');
    const createdAt = todayIsoDate();

    this.db
      .prepare(
        `INSERT INTO account_entries (
          id, entry_number, entry_type, title, amount, entry_date, payment_method, client_id, case_id, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        normalizedInput.entryNumber.trim(),
        normalizedInput.entryType,
        normalizedInput.title.trim(),
        normalizedInput.amount,
        normalizedInput.entryDate.trim(),
        normalizedInput.paymentMethod?.trim() || 'نقدي',
        clientId,
        caseId,
        normalizedInput.notes?.trim() ?? '',
        createdAt
      );

    return this.getById(id)!;
  }

  update(id: string, input: AccountEntryInput): AccountEntry {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('القيد المالي غير موجود', 404);
    }

    const normalizedInput: AccountEntryInput = {
      ...input,
      amount: typeof input.amount === 'string' ? Number(input.amount) : input.amount
    };

    const validation = validateAccountEntryInput(normalizedInput);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات القيد المالي', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM account_entries WHERE entry_number = ? AND id != ?')
      .get(normalizedInput.entryNumber.trim(), id);
    if (dup) {
      throw new AppError('رقم القيد المالي مسجل لقيد آخر', 409, { entryNumber: 'رقم القيد مستخدم بالفعل' });
    }

    const clientId = normalizedInput.clientId?.trim() || null;
    if (clientId && !this.db.prepare('SELECT id FROM clients WHERE id = ?').get(clientId)) {
      throw new AppError('العميل المختار غير موجود', 404, { clientId: 'العميل غير موجود' });
    }
    const caseId = normalizedInput.caseId?.trim() || null;
    if (caseId && !this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId)) {
      throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
    }

    this.db
      .prepare(
        `UPDATE account_entries
         SET entry_number = ?, entry_type = ?, title = ?, amount = ?, entry_date = ?,
             payment_method = ?, client_id = ?, case_id = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        normalizedInput.entryNumber.trim(),
        normalizedInput.entryType,
        normalizedInput.title.trim(),
        normalizedInput.amount,
        normalizedInput.entryDate.trim(),
        normalizedInput.paymentMethod?.trim() || 'نقدي',
        clientId,
        caseId,
        normalizedInput.notes?.trim() ?? '',
        id
      );

    return this.getById(id)!;
  }

  delete(id: string): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('القيد المالي غير موجود', 404);
    }
    this.db.prepare('DELETE FROM account_entries WHERE id = ?').run(id);
  }
}

