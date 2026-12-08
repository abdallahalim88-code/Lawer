import type { DatabaseSync } from 'node:sqlite';
import type { Hearing } from '../../../shared/types.ts';
import { validateHearingInput, type HearingInput } from '../../../shared/validation.ts';
import { AppError, generateId, nowIsoDateTime, todayIsoDate } from './helpers.ts';

interface HearingRow {
  id: string;
  case_id: string;
  case_number?: string;
  case_title?: string;
  court: string;
  session_date_time: string;
  outcome: string;
  next_session_date: string;
  notes: string;
  created_at: string;
}

export function mapHearingRow(row: HearingRow): Hearing {
  return {
    id: row.id,
    caseId: row.case_id,
    caseNumber: row.case_number ?? '',
    caseTitle: row.case_title ?? '',
    court: row.court,
    sessionDateTime: row.session_date_time,
    outcome: row.outcome,
    nextSessionDate: row.next_session_date,
    notes: row.notes,
    createdAt: row.created_at
  };
}

export interface HearingFilters {
  caseId?: string;
  search?: string;
  timeFilter?: 'all' | 'upcoming' | 'past';
  referenceDate?: Date;
}

export class HearingsRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(filters: HearingFilters = {}): Hearing[] {
    const conditions: string[] = [];
    const params: string[] = [];
    const todayStr = todayIsoDate(filters.referenceDate);

    if (filters.caseId && filters.caseId !== 'all') {
      conditions.push('h.case_id = ?');
      params.push(filters.caseId);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push('(h.court LIKE ? OR h.outcome LIKE ? OR cs.case_number LIKE ? OR cs.title LIKE ?)');
      params.push(q, q, q, q);
    }
    if (filters.timeFilter === 'upcoming') {
      conditions.push('substr(h.session_date_time, 1, 10) >= ?');
      params.push(todayStr);
    } else if (filters.timeFilter === 'past') {
      conditions.push('substr(h.session_date_time, 1, 10) < ?');
      params.push(todayStr);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderDirection = filters.timeFilter === 'upcoming' ? 'ASC' : 'DESC';

    const rows = this.db
      .prepare(
        `SELECT h.*, cs.case_number, cs.title AS case_title
         FROM hearings h
         LEFT JOIN cases cs ON cs.id = h.case_id
         ${whereClause}
         ORDER BY h.session_date_time ${orderDirection}`
      )
      .all(...params) as unknown as HearingRow[];

    return rows.map(mapHearingRow);
  }

  getById(id: string): Hearing | null {
    const row = this.db
      .prepare(
        `SELECT h.*, cs.case_number, cs.title AS case_title
         FROM hearings h
         LEFT JOIN cases cs ON cs.id = h.case_id
         WHERE h.id = ?`
      )
      .get(id) as unknown as HearingRow | undefined;

    return row ? mapHearingRow(row) : null;
  }

  create(input: HearingInput): Hearing {
    const validation = validateHearingInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من الحقول المطلوبة للجلسة', 400, validation.errors);
    }

    const caseRow = this.db
      .prepare('SELECT id, assigned_lawyer_name, next_hearing_date FROM cases WHERE id = ?')
      .get(input.caseId) as { id: string; assigned_lawyer_name: string; next_hearing_date: string } | undefined;

    if (!caseRow) {
      throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
    }

    const id = generateId('hr');
    const createdAt = todayIsoDate();

    this.db
      .prepare(
        `INSERT INTO hearings (id, case_id, court, session_date_time, outcome, next_session_date, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.caseId,
        input.court.trim(),
        input.sessionDateTime.trim(),
        input.outcome?.trim() ?? '',
        input.nextSessionDate?.trim() ?? '',
        input.notes?.trim() ?? '',
        createdAt
      );

    // Keep parent case next_hearing_date updated if nextSessionDate or future sessionDateTime is supplied
    const nextDate = input.nextSessionDate?.trim() || input.sessionDateTime.trim().slice(0, 10);
    if (nextDate >= todayIsoDate()) {
      this.db
        .prepare('UPDATE cases SET next_hearing_date = ?, updated_at = ? WHERE id = ?')
        .run(nextDate, todayIsoDate(), input.caseId);
    }

    this.db
      .prepare(
        `INSERT INTO case_timeline (id, case_id, event_type, title, description, author_name, event_date)
         VALUES (?, ?, 'hearing', ?, ?, ?, ?)`
      )
      .run(
        generateId('tl'),
        input.caseId,
        `تسجيل جلسة في ${input.court.trim()}`,
        input.outcome?.trim() || `موعد الجلسة: ${input.sessionDateTime.trim().replace('T', ' ')}`,
        caseRow.assigned_lawyer_name || 'فريق المكتب (تجريبي)',
        nowIsoDateTime()
      );

    return this.getById(id)!;
  }

  update(id: string, input: HearingInput): Hearing {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('الجلسة غير موجودة', 404);
    }

    const validation = validateHearingInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات الجلسة المدخلة', 400, validation.errors);
    }

    const caseExists = this.db.prepare('SELECT id FROM cases WHERE id = ?').get(input.caseId);
    if (!caseExists) {
      throw new AppError('القضية المختارة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
    }

    this.db
      .prepare(
        `UPDATE hearings
         SET case_id = ?, court = ?, session_date_time = ?, outcome = ?, next_session_date = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        input.caseId,
        input.court.trim(),
        input.sessionDateTime.trim(),
        input.outcome?.trim() ?? '',
        input.nextSessionDate?.trim() ?? '',
        input.notes?.trim() ?? '',
        id
      );

    if (input.nextSessionDate?.trim()) {
      this.db
        .prepare('UPDATE cases SET next_hearing_date = ?, updated_at = ? WHERE id = ?')
        .run(input.nextSessionDate.trim(), todayIsoDate(), input.caseId);
    }

    return this.getById(id)!;
  }

  delete(id: string): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('الجلسة غير موجودة', 404);
    }

    this.db.prepare('DELETE FROM hearings WHERE id = ?').run(id);
  }
}
