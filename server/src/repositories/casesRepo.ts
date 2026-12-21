import type { DatabaseSync } from 'node:sqlite';
import {
  CASE_STATUS_LABELS,
  type CaseDetailData,
  type CaseStatus,
  type CaseTimelineEntry,
  type LegalCase,
  type LitigationDegree,
  type TimelineEventType
} from '../../../shared/types.ts';
import {
  computeDefaultAppealDeadline,
  validateCaseInput,
  type CaseInput
} from '../../../shared/validation.ts';
import {
  AppError,
  generateId,
  getNextPaperFileNumber,
  nowIsoDateTime,
  reservePaperFileNumber,
  todayIsoDate,
  validateAndSyncPaperFileOnUpdate
} from './helpers.ts';
import { ClientsRepository } from './clientsRepo.ts';
import { TermsRepository } from './termsRepo.ts';
import { HearingsRepository } from './hearingsRepo.ts';
import { TasksRepository } from './tasksRepo.ts';
import { ArchiveRepository } from './archiveRepo.ts';

interface CaseRow {
  id: string;
  paper_file_number: string;
  case_number: string;
  title: string;
  client_id: string;
  client_name?: string;
  case_type: string;
  litigation_degree?: string;
  court: string;
  circuit: string;
  opponent: string;
  assigned_lawyer_id: string | null;
  assigned_lawyer_name: string;
  status: CaseStatus;
  opened_at: string;
  next_hearing_date: string;
  judgment_date?: string;
  appeal_deadline?: string;
  physical_archive_location: string;
  notes: string;
  updated_at: string;
  documents_count?: number;
  electronic_folder_codes?: string | null;
}

interface TimelineRow {
  id: string;
  case_id: string;
  event_type: TimelineEventType;
  title: string;
  description: string;
  author_name: string;
  event_date: string;
}

export function mapCaseRow(row: CaseRow): LegalCase {
  return {
    id: row.id,
    paperFileNumber: row.paper_file_number ?? '',
    caseNumber: row.case_number,
    title: row.title,
    clientId: row.client_id,
    clientName: row.client_name ?? '',
    caseType: row.case_type,
    litigationDegree: (row.litigation_degree as LitigationDegree) || 'ابتدائي',
    court: row.court,
    circuit: row.circuit ?? '',
    opponent: row.opponent,
    assignedLawyerId: row.assigned_lawyer_id,
    assignedLawyerName: row.assigned_lawyer_name,
    status: row.status,
    openedAt: row.opened_at,
    nextHearingDate: row.next_hearing_date,
    judgmentDate: row.judgment_date ?? '',
    appealDeadline: row.appeal_deadline ?? '',
    physicalArchiveLocation: row.physical_archive_location ?? '',
    notes: row.notes,
    updatedAt: row.updated_at,
    documentsCount: row.documents_count ?? 0,
    electronicFolderCodes: row.electronic_folder_codes ?? ''
  };
}

function mapTimelineRow(row: TimelineRow): CaseTimelineEntry {
  return {
    id: row.id,
    caseId: row.case_id,
    eventType: row.event_type,
    title: row.title,
    description: row.description,
    authorName: row.author_name,
    eventDate: row.event_date
  };
}

export interface CaseFilters {
  search?: string;
  paperFileNumber?: string;
  caseNumber?: string;
  court?: string;
  circuit?: string;
  archiveLocation?: string;
  status?: string;
  caseType?: string;
  litigationDegree?: string;
  clientId?: string;
  lawyer?: string;
}

const CASE_SELECT_COLUMNS = `
  cs.*,
  cl.name AS client_name,
  (SELECT COUNT(*) FROM documents d WHERE d.case_id = cs.id) AS documents_count,
  (SELECT GROUP_CONCAT(af.folder_code, '، ') FROM archive_folders af WHERE af.case_id = cs.id) AS electronic_folder_codes
`;

export class CasesRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(filters: CaseFilters = {}): LegalCase[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push(
        '(cs.paper_file_number LIKE ? OR cs.case_number LIKE ? OR cs.title LIKE ? OR cs.opponent LIKE ? OR cs.court LIKE ? OR cs.circuit LIKE ? OR cs.physical_archive_location LIKE ? OR cl.name LIKE ?)'
      );
      params.push(q, q, q, q, q, q, q, q);
    }
    if (filters.paperFileNumber?.trim()) {
      conditions.push('cs.paper_file_number = ?');
      params.push(filters.paperFileNumber.trim());
    }
    if (filters.caseNumber?.trim()) {
      conditions.push('cs.case_number LIKE ?');
      params.push(`%${filters.caseNumber.trim()}%`);
    }
    if (filters.court?.trim()) {
      conditions.push('cs.court LIKE ?');
      params.push(`%${filters.court.trim()}%`);
    }
    if (filters.circuit?.trim()) {
      conditions.push('cs.circuit LIKE ?');
      params.push(`%${filters.circuit.trim()}%`);
    }
    if (filters.archiveLocation?.trim()) {
      const q = `%${filters.archiveLocation.trim()}%`;
      conditions.push(
        `(cs.physical_archive_location LIKE ? OR EXISTS (
          SELECT 1 FROM archive_folders af
          LEFT JOIN archive_drawers ad ON ad.id = af.drawer_id
          LEFT JOIN archive_cabinets ac ON ac.id = ad.cabinet_id
          WHERE af.case_id = cs.id
            AND (af.folder_code LIKE ? OR af.title LIKE ? OR ad.code LIKE ? OR ad.name LIKE ? OR ac.code LIKE ? OR ac.name LIKE ?)
        ))`
      );
      params.push(q, q, q, q, q, q, q);
    }
    if (filters.status && filters.status !== 'all') {
      conditions.push('cs.status = ?');
      params.push(filters.status);
    }
    if (filters.caseType && filters.caseType !== 'all') {
      if (filters.caseType === 'أحوال شخصية') {
        conditions.push("(cs.case_type = ? OR cs.case_type LIKE 'أحوال شخصية - %')");
        params.push(filters.caseType);
      } else {
        conditions.push('cs.case_type = ?');
        params.push(filters.caseType);
      }
    }
    if (filters.litigationDegree && filters.litigationDegree !== 'all') {
      conditions.push('cs.litigation_degree = ?');
      params.push(filters.litigationDegree);
    }
    if (filters.clientId && filters.clientId !== 'all') {
      conditions.push('cs.client_id = ?');
      params.push(filters.clientId);
    }
    if (filters.lawyer && filters.lawyer !== 'all') {
      conditions.push('cs.assigned_lawyer_name = ?');
      params.push(filters.lawyer);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT ${CASE_SELECT_COLUMNS}
      FROM cases cs
      LEFT JOIN clients cl ON cl.id = cs.client_id
      ${whereClause}
      ORDER BY cs.updated_at DESC, cs.opened_at DESC
    `;

    const rows = this.db.prepare(sql).all(...params) as unknown as CaseRow[];
    return rows.map(mapCaseRow);
  }

  getById(id: string): LegalCase | null {
    const row = this.db
      .prepare(
        `SELECT ${CASE_SELECT_COLUMNS}
         FROM cases cs
         LEFT JOIN clients cl ON cl.id = cs.client_id
         WHERE cs.id = ?`
      )
      .get(id) as unknown as CaseRow | undefined;

    return row ? mapCaseRow(row) : null;
  }

  getDetail(id: string): CaseDetailData | null {
    const legalCase = this.getById(id);
    if (!legalCase) {
      return null;
    }

    const clientsRepo = new ClientsRepository(this.db);
    const hearingsRepo = new HearingsRepository(this.db);
    const tasksRepo = new TasksRepository(this.db);
    const archiveRepo = new ArchiveRepository(this.db);

    const timelineRows = this.db
      .prepare('SELECT * FROM case_timeline WHERE case_id = ? ORDER BY event_date DESC, id DESC')
      .all(id) as unknown as TimelineRow[];

    return {
      legalCase,
      client: clientsRepo.getById(legalCase.clientId),
      timeline: timelineRows.map(mapTimelineRow),
      hearings: hearingsRepo.list({ caseId: id }),
      tasks: tasksRepo.list({ caseId: id }),
      documents: archiveRepo.listDocuments({ caseId: id }),
      folders: archiveRepo.listFolders({ caseId: id })
    };
  }

  getNextPaperNumber(): string {
    return getNextPaperFileNumber(this.db, 'cases');
  }

  create(input: CaseInput & { assignedLawyerId?: string | null }): LegalCase {
    const validation = validateCaseInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من الحقول المطلوبة للقضية', 400, validation.errors);
    }

    const clientExists = this.db.prepare('SELECT id FROM clients WHERE id = ?').get(input.clientId);
    if (!clientExists) {
      throw new AppError('العميل المختار غير موجود', 404, { clientId: 'العميل غير موجود' });
    }

    const duplicate = this.db
      .prepare('SELECT id FROM cases WHERE case_number = ?')
      .get(input.caseNumber.trim());
    if (duplicate) {
      throw new AppError('رقم القضية مسجل مسبقًا', 409, { caseNumber: 'رقم القضية مستخدم بالفعل' });
    }

    const id = generateId('case');
    const updatedAt = todayIsoDate();
    const paperFileNumber = reservePaperFileNumber(this.db, 'cases', input.paperFileNumber);
    const litigationDegree = (input.litigationDegree?.trim() as LitigationDegree) || 'ابتدائي';
    const judgmentDate = input.judgmentDate?.trim() ?? '';
    let appealDeadline = input.appealDeadline?.trim() ?? '';
    if (judgmentDate && !appealDeadline) {
      const appealDaysMap = new TermsRepository(this.db).getAppealDaysMap();
      appealDeadline = computeDefaultAppealDeadline(litigationDegree, judgmentDate, appealDaysMap);
    }

    this.db
      .prepare(
        `INSERT INTO cases (
          id, paper_file_number, case_number, title, client_id, case_type, litigation_degree, court, circuit, opponent,
          assigned_lawyer_id, assigned_lawyer_name, status, opened_at, next_hearing_date, judgment_date, appeal_deadline,
          physical_archive_location, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        paperFileNumber,
        input.caseNumber.trim(),
        input.title.trim(),
        input.clientId.trim(),
        input.caseType.trim(),
        litigationDegree,
        input.court.trim(),
        input.circuit?.trim() ?? '',
        input.opponent.trim(),
        input.assignedLawyerId ?? null,
        input.assignedLawyerName.trim(),
        input.status,
        input.openedAt.trim(),
        input.nextHearingDate?.trim() ?? '',
        judgmentDate,
        appealDeadline,
        input.physicalArchiveLocation?.trim() ?? '',
        input.notes?.trim() ?? '',
        updatedAt
      );

    this.addTimelineEntry(id, {
      eventType: 'opened',
      title: 'فتح ملف القضية',
      description: `تم إنشاء ملف القضية (${input.caseNumber.trim()}) وإسنادها إلى ${input.assignedLawyerName.trim()}.`,
      authorName: input.assignedLawyerName.trim()
    });

    return this.getById(id)!;
  }

  update(id: string, input: CaseInput & { assignedLawyerId?: string | null }): LegalCase {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('القضية غير موجودة', 404);
    }

    const validation = validateCaseInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات القضية المدخلة', 400, validation.errors);
    }

    const clientExists = this.db.prepare('SELECT id FROM clients WHERE id = ?').get(input.clientId);
    if (!clientExists) {
      throw new AppError('العميل المختار غير موجود', 404, { clientId: 'العميل غير موجود' });
    }

    const duplicate = this.db
      .prepare('SELECT id FROM cases WHERE case_number = ? AND id != ?')
      .get(input.caseNumber.trim(), id);
    if (duplicate) {
      throw new AppError('رقم القضية مسجل لقضية أخرى', 409, { caseNumber: 'رقم القضية مستخدم بالفعل' });
    }

    const updatedAt = todayIsoDate();
    const paperFileNumber = validateAndSyncPaperFileOnUpdate(
      this.db,
      'cases',
      id,
      input.paperFileNumber,
      existing.paperFileNumber
    );
    const litigationDegree = (input.litigationDegree?.trim() as LitigationDegree) || existing.litigationDegree || 'ابتدائي';
    const judgmentDate = input.judgmentDate?.trim() ?? '';
    let appealDeadline = input.appealDeadline?.trim() ?? '';
    if (judgmentDate && !appealDeadline) {
      const appealDaysMap = new TermsRepository(this.db).getAppealDaysMap();
      appealDeadline = computeDefaultAppealDeadline(litigationDegree, judgmentDate, appealDaysMap);
    }

    this.db
      .prepare(
        `UPDATE cases
         SET paper_file_number = ?, case_number = ?, title = ?, client_id = ?, case_type = ?, litigation_degree = ?, court = ?, circuit = ?, opponent = ?,
             assigned_lawyer_id = ?, assigned_lawyer_name = ?, status = ?, opened_at = ?,
             next_hearing_date = ?, judgment_date = ?, appeal_deadline = ?, physical_archive_location = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        paperFileNumber,
        input.caseNumber.trim(),
        input.title.trim(),
        input.clientId.trim(),
        input.caseType.trim(),
        litigationDegree,
        input.court.trim(),
        input.circuit?.trim() ?? '',
        input.opponent.trim(),
        input.assignedLawyerId ?? existing.assignedLawyerId,
        input.assignedLawyerName.trim(),
        input.status,
        input.openedAt.trim(),
        input.nextHearingDate?.trim() ?? '',
        judgmentDate,
        appealDeadline,
        input.physicalArchiveLocation?.trim() ?? '',
        input.notes?.trim() ?? '',
        updatedAt,
        id
      );

    if (existing.status !== input.status) {
      this.addTimelineEntry(id, {
        eventType: 'status_change',
        title: `تحديث حالة القضية إلى: ${CASE_STATUS_LABELS[input.status]}`,
        description: `تم تغيير الحالة من "${CASE_STATUS_LABELS[existing.status]}" إلى "${CASE_STATUS_LABELS[input.status]}".`,
        authorName: input.assignedLawyerName.trim()
      });
    }

    return this.getById(id)!;
  }

  addTimelineEntry(
    caseId: string,
    entry: { eventType?: TimelineEventType; title: string; description?: string; authorName?: string; eventDate?: string }
  ): CaseTimelineEntry {
    const caseExists = this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId);
    if (!caseExists) {
      throw new AppError('القضية غير موجودة', 404);
    }

    if (!entry.title || !entry.title.trim()) {
      throw new AppError('عنوان التحديث في السجل الزمني مطلوب', 400, { title: 'عنوان التحديث مطلوب' });
    }

    const id = generateId('tl');
    const eventType: TimelineEventType = entry.eventType ?? 'note';
    const eventDate = entry.eventDate?.trim() || nowIsoDateTime();
    const authorName = entry.authorName?.trim() || 'فريق المكتب (تجريبي)';

    this.db
      .prepare(
        `INSERT INTO case_timeline (id, case_id, event_type, title, description, author_name, event_date)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, caseId, eventType, entry.title.trim(), entry.description?.trim() ?? '', authorName, eventDate);

    this.db.prepare('UPDATE cases SET updated_at = ? WHERE id = ?').run(todayIsoDate(), caseId);

    const row = this.db.prepare('SELECT * FROM case_timeline WHERE id = ?').get(id) as unknown as TimelineRow;
    return mapTimelineRow(row);
  }

  delete(id: string): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('القضية غير موجودة', 404);
    }

    this.db.prepare('DELETE FROM cases WHERE id = ?').run(id);
  }
}
