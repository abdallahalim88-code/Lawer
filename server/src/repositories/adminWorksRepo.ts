import type { DatabaseSync } from 'node:sqlite';
import type { AdminWork, AdminWorkStatus } from '../../../shared/types.ts';
import { validateAdminWorkInput, type AdminWorkInput } from '../../../shared/validation.ts';
import {
  AppError,
  generateId,
  getNextPaperFileNumber,
  reservePaperFileNumber,
  todayIsoDate,
  validateAndSyncPaperFileOnUpdate
} from './helpers.ts';

interface AdminWorkRow {
  id: string;
  paper_file_number: string;
  work_number: string;
  title: string;
  work_type: string;
  authority: string;
  assigned_to: string;
  client_id: string | null;
  client_name?: string;
  case_id: string | null;
  case_number?: string;
  case_title?: string;
  work_date: string;
  due_date: string;
  status: AdminWorkStatus;
  physical_archive_location: string;
  electronic_doc_ref: string;
  notes: string;
  created_at: string;
}

function mapAdminWorkRow(row: AdminWorkRow): AdminWork {
  return {
    id: row.id,
    paperFileNumber: row.paper_file_number ?? '',
    workNumber: row.work_number,
    title: row.title,
    workType: row.work_type,
    authority: row.authority,
    assignedTo: row.assigned_to,
    clientId: row.client_id,
    clientName: row.client_name ?? '',
    caseId: row.case_id,
    caseNumber: row.case_number ?? '',
    caseTitle: row.case_title ?? '',
    workDate: row.work_date,
    dueDate: row.due_date,
    status: row.status,
    physicalArchiveLocation: row.physical_archive_location ?? '',
    electronicDocRef: row.electronic_doc_ref ?? '',
    notes: row.notes,
    createdAt: row.created_at
  };
}

export interface AdminWorkFilters {
  search?: string;
  paperFileNumber?: string;
  workType?: string;
  authority?: string;
  status?: string;
  assignedTo?: string;
  archiveLocation?: string;
}

export class AdminWorksRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(filters: AdminWorkFilters = {}): AdminWork[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push(
        '(w.paper_file_number LIKE ? OR w.work_number LIKE ? OR w.title LIKE ? OR w.work_type LIKE ? OR w.authority LIKE ? OR w.assigned_to LIKE ? OR cl.name LIKE ? OR cs.case_number LIKE ? OR w.physical_archive_location LIKE ?)'
      );
      params.push(q, q, q, q, q, q, q, q, q);
    }
    if (filters.paperFileNumber?.trim()) {
      conditions.push('w.paper_file_number = ?');
      params.push(filters.paperFileNumber.trim());
    }
    if (filters.workType && filters.workType !== 'all') {
      conditions.push('w.work_type = ?');
      params.push(filters.workType);
    }
    if (filters.authority?.trim()) {
      conditions.push('w.authority LIKE ?');
      params.push(`%${filters.authority.trim()}%`);
    }
    if (filters.status && filters.status !== 'all') {
      conditions.push('w.status = ?');
      params.push(filters.status);
    }
    if (filters.assignedTo && filters.assignedTo !== 'all') {
      conditions.push('w.assigned_to = ?');
      params.push(filters.assignedTo);
    }
    if (filters.archiveLocation?.trim()) {
      const q = `%${filters.archiveLocation.trim()}%`;
      conditions.push('(w.physical_archive_location LIKE ? OR w.electronic_doc_ref LIKE ?)');
      params.push(q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT w.*, cl.name AS client_name, cs.case_number, cs.title AS case_title
         FROM admin_works w
         LEFT JOIN clients cl ON cl.id = w.client_id
         LEFT JOIN cases cs ON cs.id = w.case_id
         ${whereClause}
         ORDER BY CASE WHEN w.status = 'completed' THEN 1 ELSE 0 END ASC, w.work_date DESC`
      )
      .all(...params) as unknown as AdminWorkRow[];

    return rows.map(mapAdminWorkRow);
  }

  getById(id: string): AdminWork | null {
    const row = this.db
      .prepare(
        `SELECT w.*, cl.name AS client_name, cs.case_number, cs.title AS case_title
         FROM admin_works w
         LEFT JOIN clients cl ON cl.id = w.client_id
         LEFT JOIN cases cs ON cs.id = w.case_id
         WHERE w.id = ?`
      )
      .get(id) as unknown as AdminWorkRow | undefined;

    return row ? mapAdminWorkRow(row) : null;
  }

  getNextPaperNumber(): string {
    return getNextPaperFileNumber(this.db, 'admin_works');
  }

  create(input: AdminWorkInput): AdminWork {
    const validation = validateAdminWorkInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من الحقول المطلوبة للعمل الإداري', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM admin_works WHERE work_number = ?')
      .get(input.workNumber.trim());
    if (dup) {
      throw new AppError('رقم العمل الإداري مسجل مسبقًا', 409, { workNumber: 'الرقم مستخدم بالفعل' });
    }

    const clientId = input.clientId?.trim() || null;
    if (clientId && !this.db.prepare('SELECT id FROM clients WHERE id = ?').get(clientId)) {
      throw new AppError('العميل المختار غير موجود', 404, { clientId: 'العميل غير موجود' });
    }
    const caseId = input.caseId?.trim() || null;
    if (caseId && !this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId)) {
      throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
    }

    const id = generateId('adm');
    const createdAt = todayIsoDate();
    const paperFileNumber = reservePaperFileNumber(this.db, 'admin_works', input.paperFileNumber);

    this.db
      .prepare(
        `INSERT INTO admin_works (
          id, paper_file_number, work_number, title, work_type, authority, assigned_to, client_id, case_id,
          work_date, due_date, status, physical_archive_location, electronic_doc_ref, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        paperFileNumber,
        input.workNumber.trim(),
        input.title.trim(),
        input.workType.trim(),
        input.authority.trim(),
        input.assignedTo.trim(),
        clientId,
        caseId,
        input.workDate.trim(),
        input.dueDate?.trim() ?? '',
        input.status,
        input.physicalArchiveLocation?.trim() ?? '',
        input.electronicDocRef?.trim() ?? '',
        input.notes?.trim() ?? '',
        createdAt
      );

    return this.getById(id)!;
  }

  update(id: string, input: AdminWorkInput): AdminWork {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('العمل الإداري غير موجود', 404);
    }

    const validation = validateAdminWorkInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات العمل الإداري', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM admin_works WHERE work_number = ? AND id != ?')
      .get(input.workNumber.trim(), id);
    if (dup) {
      throw new AppError('رقم العمل الإداري مسجل لعمل آخر', 409, { workNumber: 'الرقم مستخدم بالفعل' });
    }

    const clientId = input.clientId?.trim() || null;
    if (clientId && !this.db.prepare('SELECT id FROM clients WHERE id = ?').get(clientId)) {
      throw new AppError('العميل المختار غير موجود', 404, { clientId: 'العميل غير موجود' });
    }
    const caseId = input.caseId?.trim() || null;
    if (caseId && !this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId)) {
      throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
    }

    const paperFileNumber = validateAndSyncPaperFileOnUpdate(
      this.db,
      'admin_works',
      id,
      input.paperFileNumber,
      existing.paperFileNumber
    );

    this.db
      .prepare(
        `UPDATE admin_works
         SET paper_file_number = ?, work_number = ?, title = ?, work_type = ?, authority = ?, assigned_to = ?,
             client_id = ?, case_id = ?, work_date = ?, due_date = ?, status = ?,
             physical_archive_location = ?, electronic_doc_ref = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        paperFileNumber,
        input.workNumber.trim(),
        input.title.trim(),
        input.workType.trim(),
        input.authority.trim(),
        input.assignedTo.trim(),
        clientId,
        caseId,
        input.workDate.trim(),
        input.dueDate?.trim() ?? '',
        input.status,
        input.physicalArchiveLocation?.trim() ?? '',
        input.electronicDocRef?.trim() ?? '',
        input.notes?.trim() ?? '',
        id
      );

    return this.getById(id)!;
  }

  delete(id: string): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('العمل الإداري غير موجود', 404);
    }
    this.db.prepare('DELETE FROM admin_works WHERE id = ?').run(id);
  }
}

