import type { DatabaseSync } from 'node:sqlite';
import type { PoaStatus, PowerOfAttorney } from '../../../shared/types.ts';
import { validatePoaInput, type PoaInput } from '../../../shared/validation.ts';
import {
  AppError,
  generateId,
  getNextPaperFileNumber,
  reservePaperFileNumber,
  todayIsoDate,
  validateAndSyncPaperFileOnUpdate
} from './helpers.ts';

interface PoaRow {
  id: string;
  paper_file_number: string;
  poa_number: string;
  poa_type: string;
  client_id: string | null;
  client_name_snapshot: string;
  client_name?: string;
  attorney_name: string;
  notary_office: string;
  issue_date: string;
  expiry_date: string;
  status: PoaStatus;
  case_id: string | null;
  case_number?: string;
  case_title?: string;
  physical_archive_location: string;
  electronic_doc_ref: string;
  notes: string;
  created_at: string;
}

function mapPoaRow(row: PoaRow): PowerOfAttorney {
  return {
    id: row.id,
    paperFileNumber: row.paper_file_number ?? '',
    poaNumber: row.poa_number,
    poaType: row.poa_type,
    clientId: row.client_id,
    clientName: row.client_name || row.client_name_snapshot || '',
    attorneyName: row.attorney_name,
    notaryOffice: row.notary_office,
    issueDate: row.issue_date,
    expiryDate: row.expiry_date,
    status: row.status,
    caseId: row.case_id,
    caseNumber: row.case_number ?? '',
    caseTitle: row.case_title ?? '',
    physicalArchiveLocation: row.physical_archive_location ?? '',
    electronicDocRef: row.electronic_doc_ref ?? '',
    notes: row.notes,
    createdAt: row.created_at
  };
}

export interface PoaFilters {
  search?: string;
  paperFileNumber?: string;
  poaNumber?: string;
  poaType?: string;
  notaryOffice?: string;
  status?: string;
  clientId?: string;
  archiveLocation?: string;
}

export class PoaRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(filters: PoaFilters = {}): PowerOfAttorney[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push(
        '(p.paper_file_number LIKE ? OR p.poa_number LIKE ? OR p.poa_type LIKE ? OR p.attorney_name LIKE ? OR p.notary_office LIKE ? OR p.client_name_snapshot LIKE ? OR cl.name LIKE ? OR p.physical_archive_location LIKE ?)'
      );
      params.push(q, q, q, q, q, q, q, q);
    }
    if (filters.paperFileNumber?.trim()) {
      conditions.push('p.paper_file_number = ?');
      params.push(filters.paperFileNumber.trim());
    }
    if (filters.poaNumber?.trim()) {
      conditions.push('p.poa_number LIKE ?');
      params.push(`%${filters.poaNumber.trim()}%`);
    }
    if (filters.poaType && filters.poaType !== 'all') {
      conditions.push('p.poa_type = ?');
      params.push(filters.poaType);
    }
    if (filters.notaryOffice?.trim()) {
      conditions.push('p.notary_office LIKE ?');
      params.push(`%${filters.notaryOffice.trim()}%`);
    }
    if (filters.status && filters.status !== 'all') {
      conditions.push('p.status = ?');
      params.push(filters.status);
    }
    if (filters.clientId && filters.clientId !== 'all') {
      conditions.push('p.client_id = ?');
      params.push(filters.clientId);
    }
    if (filters.archiveLocation?.trim()) {
      const q = `%${filters.archiveLocation.trim()}%`;
      conditions.push('(p.physical_archive_location LIKE ? OR p.electronic_doc_ref LIKE ?)');
      params.push(q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT p.*, cl.name AS client_name, cs.case_number, cs.title AS case_title
         FROM powers_of_attorney p
         LEFT JOIN clients cl ON cl.id = p.client_id
         LEFT JOIN cases cs ON cs.id = p.case_id
         ${whereClause}
         ORDER BY p.issue_date DESC, p.created_at DESC`
      )
      .all(...params) as unknown as PoaRow[];

    return rows.map(mapPoaRow);
  }

  getById(id: string): PowerOfAttorney | null {
    const row = this.db
      .prepare(
        `SELECT p.*, cl.name AS client_name, cs.case_number, cs.title AS case_title
         FROM powers_of_attorney p
         LEFT JOIN clients cl ON cl.id = p.client_id
         LEFT JOIN cases cs ON cs.id = p.case_id
         WHERE p.id = ?`
      )
      .get(id) as unknown as PoaRow | undefined;

    return row ? mapPoaRow(row) : null;
  }

  private resolveClientName(clientId: string | null, fallbackName?: string): string {
    if (clientId) {
      const row = this.db.prepare('SELECT name FROM clients WHERE id = ?').get(clientId) as
        | { name: string }
        | undefined;
      if (!row) {
        throw new AppError('العميل المختار غير موجود', 404, { clientId: 'العميل غير موجود' });
      }
      return row.name;
    }
    return fallbackName?.trim() ?? '';
  }

  getNextPaperNumber(): string {
    return getNextPaperFileNumber(this.db, 'poa');
  }

  create(input: PoaInput): PowerOfAttorney {
    const validation = validatePoaInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من الحقول المطلوبة للتوكيل', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM powers_of_attorney WHERE poa_number = ?')
      .get(input.poaNumber.trim());
    if (dup) {
      throw new AppError('رقم التوكيل مسجل مسبقًا', 409, { poaNumber: 'رقم التوكيل مستخدم بالفعل' });
    }

    const clientId = input.clientId?.trim() || null;
    const clientSnapshot = this.resolveClientName(clientId, input.clientName);
    const caseId = input.caseId?.trim() || null;
    if (caseId) {
      const caseExists = this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId);
      if (!caseExists) {
        throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
      }
    }

    const id = generateId('poa');
    const createdAt = todayIsoDate();
    const paperFileNumber = reservePaperFileNumber(this.db, 'poa', input.paperFileNumber);

    this.db
      .prepare(
        `INSERT INTO powers_of_attorney (
          id, paper_file_number, poa_number, poa_type, client_id, client_name_snapshot, attorney_name, notary_office,
          issue_date, expiry_date, status, case_id, physical_archive_location, electronic_doc_ref, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        paperFileNumber,
        input.poaNumber.trim(),
        input.poaType.trim(),
        clientId,
        clientSnapshot,
        input.attorneyName.trim(),
        input.notaryOffice.trim(),
        input.issueDate.trim(),
        input.expiryDate?.trim() ?? '',
        input.status,
        caseId,
        input.physicalArchiveLocation?.trim() ?? '',
        input.electronicDocRef?.trim() ?? '',
        input.notes?.trim() ?? '',
        createdAt
      );

    return this.getById(id)!;
  }

  update(id: string, input: PoaInput): PowerOfAttorney {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('التوكيل غير موجود', 404);
    }

    const validation = validatePoaInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات التوكيل المدخلة', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM powers_of_attorney WHERE poa_number = ? AND id != ?')
      .get(input.poaNumber.trim(), id);
    if (dup) {
      throw new AppError('رقم التوكيل مسجل لتوكيل آخر', 409, { poaNumber: 'رقم التوكيل مستخدم بالفعل' });
    }

    const clientId = input.clientId?.trim() || null;
    const clientSnapshot = this.resolveClientName(clientId, input.clientName);
    const caseId = input.caseId?.trim() || null;
    if (caseId) {
      const caseExists = this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId);
      if (!caseExists) {
        throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
      }
    }

    const paperFileNumber = validateAndSyncPaperFileOnUpdate(
      this.db,
      'poa',
      id,
      input.paperFileNumber,
      existing.paperFileNumber
    );

    this.db
      .prepare(
        `UPDATE powers_of_attorney
         SET paper_file_number = ?, poa_number = ?, poa_type = ?, client_id = ?, client_name_snapshot = ?, attorney_name = ?,
             notary_office = ?, issue_date = ?, expiry_date = ?, status = ?, case_id = ?,
             physical_archive_location = ?, electronic_doc_ref = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        paperFileNumber,
        input.poaNumber.trim(),
        input.poaType.trim(),
        clientId,
        clientSnapshot,
        input.attorneyName.trim(),
        input.notaryOffice.trim(),
        input.issueDate.trim(),
        input.expiryDate?.trim() ?? '',
        input.status,
        caseId,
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
      throw new AppError('التوكيل غير موجود', 404);
    }
    this.db.prepare('DELETE FROM powers_of_attorney WHERE id = ?').run(id);
  }
}

