import type { DatabaseSync } from 'node:sqlite';
import type { Client } from '../../../shared/types.ts';
import { validateClientInput, type ClientInput } from '../../../shared/validation.ts';
import { AppError, generateId, todayIsoDate } from './helpers.ts';

interface ClientRow {
  id: string;
  name: string;
  file_number: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  created_at: string;
  cases_count?: number;
  documents_count?: number;
}

function mapClientRow(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    fileNumber: row.file_number,
    phone: row.phone,
    email: row.email,
    address: row.address,
    notes: row.notes,
    createdAt: row.created_at,
    casesCount: row.cases_count ?? 0,
    documentsCount: row.documents_count ?? 0
  };
}

export class ClientsRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(search?: string): Client[] {
    const q = search?.trim() ?? '';
    const sql = `
      SELECT
        c.*,
        (SELECT COUNT(*) FROM cases cs WHERE cs.client_id = c.id) AS cases_count,
        (SELECT COUNT(*) FROM documents d WHERE d.client_id = c.id) AS documents_count
      FROM clients c
      ${q ? 'WHERE c.name LIKE ? OR c.file_number LIKE ? OR c.phone LIKE ? OR c.email LIKE ?' : ''}
      ORDER BY c.created_at DESC, c.name ASC
    `;

    const stmt = this.db.prepare(sql);
    const rows = (q
      ? stmt.all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
      : stmt.all()) as unknown as ClientRow[];

    return rows.map(mapClientRow);
  }

  getById(id: string): Client | null {
    const row = this.db
      .prepare(
        `SELECT
          c.*,
          (SELECT COUNT(*) FROM cases cs WHERE cs.client_id = c.id) AS cases_count,
          (SELECT COUNT(*) FROM documents d WHERE d.client_id = c.id) AS documents_count
        FROM clients c
        WHERE c.id = ?`
      )
      .get(id) as unknown as ClientRow | undefined;

    return row ? mapClientRow(row) : null;
  }

  create(input: ClientInput): Client {
    const validation = validateClientInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من الحقول المطلوبة للعميل', 400, validation.errors);
    }

    const existing = this.db
      .prepare('SELECT id FROM clients WHERE file_number = ?')
      .get(input.fileNumber.trim()) as { id: string } | undefined;
    if (existing) {
      throw new AppError('رقم ملف العميل مسجل مسبقًا', 409, { fileNumber: 'رقم الملف مستخدم بالفعل' });
    }

    const id = generateId('cli');
    const createdAt = input.createdAt?.trim() || todayIsoDate();

    this.db
      .prepare(
        `INSERT INTO clients (id, name, file_number, phone, email, address, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        input.fileNumber.trim(),
        input.phone.trim(),
        input.email?.trim() ?? '',
        input.address?.trim() ?? '',
        input.notes?.trim() ?? '',
        createdAt
      );

    return this.getById(id)!;
  }

  update(id: string, input: ClientInput): Client {
    const existingClient = this.getById(id);
    if (!existingClient) {
      throw new AppError('العميل غير موجود', 404);
    }

    const validation = validateClientInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات العميل المدخلة', 400, validation.errors);
    }

    const duplicate = this.db
      .prepare('SELECT id FROM clients WHERE file_number = ? AND id != ?')
      .get(input.fileNumber.trim(), id) as { id: string } | undefined;
    if (duplicate) {
      throw new AppError('رقم ملف العميل مسجل لعميل آخر', 409, { fileNumber: 'رقم الملف مستخدم بالفعل' });
    }

    this.db
      .prepare(
        `UPDATE clients
         SET name = ?, file_number = ?, phone = ?, email = ?, address = ?, notes = ?, created_at = ?
         WHERE id = ?`
      )
      .run(
        input.name.trim(),
        input.fileNumber.trim(),
        input.phone.trim(),
        input.email?.trim() ?? '',
        input.address?.trim() ?? '',
        input.notes?.trim() ?? '',
        input.createdAt?.trim() || existingClient.createdAt,
        id
      );

    return this.getById(id)!;
  }

  delete(id: string): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('العميل غير موجود', 404);
    }

    const linkedCases = this.db
      .prepare('SELECT COUNT(*) AS count FROM cases WHERE client_id = ?')
      .get(id) as { count: number };

    if (linkedCases.count > 0) {
      throw new AppError(
        `لا يمكن حذف هذا العميل لوجود ${linkedCases.count} قضية مرتبطة به. يرجى حذف أو نقل القضايا أولًا.`,
        409
      );
    }

    this.db.prepare('DELETE FROM clients WHERE id = ?').run(id);
  }
}
