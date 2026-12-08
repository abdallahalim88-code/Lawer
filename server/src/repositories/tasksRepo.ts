import type { DatabaseSync } from 'node:sqlite';
import type { TaskItem, TaskPriority, TaskStatus } from '../../../shared/types.ts';
import { isTaskOverdue, validateTaskInput, type TaskInput } from '../../../shared/validation.ts';
import { AppError, generateId, nowIsoDateTime, todayIsoDate } from './helpers.ts';

interface TaskRow {
  id: string;
  title: string;
  assignee_id: string | null;
  assignee_name: string;
  due_date: string;
  priority: TaskPriority;
  status: TaskStatus;
  case_id: string | null;
  case_number?: string;
  case_title?: string;
  notes: string;
  created_at: string;
}

export function mapTaskRow(row: TaskRow, referenceDate: Date = new Date()): TaskItem {
  return {
    id: row.id,
    title: row.title,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    dueDate: row.due_date,
    priority: row.priority,
    status: row.status,
    caseId: row.case_id,
    caseNumber: row.case_number ?? '',
    caseTitle: row.case_title ?? '',
    notes: row.notes,
    createdAt: row.created_at,
    isOverdue: isTaskOverdue(row.status, row.due_date, referenceDate)
  };
}

export interface TaskFilters {
  caseId?: string;
  status?: string;
  priority?: string;
  assignee?: string;
  search?: string;
  referenceDate?: Date;
}

export class TasksRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(filters: TaskFilters = {}): TaskItem[] {
    const conditions: string[] = [];
    const params: string[] = [];
    const refDate = filters.referenceDate ?? new Date();
    const todayStr = todayIsoDate(refDate);

    if (filters.caseId && filters.caseId !== 'all') {
      conditions.push('t.case_id = ?');
      params.push(filters.caseId);
    }
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'overdue') {
        conditions.push("t.status != 'done' AND substr(t.due_date, 1, 10) < ?");
        params.push(todayStr);
      } else {
        conditions.push('t.status = ?');
        params.push(filters.status);
      }
    }
    if (filters.priority && filters.priority !== 'all') {
      conditions.push('t.priority = ?');
      params.push(filters.priority);
    }
    if (filters.assignee && filters.assignee !== 'all') {
      conditions.push('t.assignee_name = ?');
      params.push(filters.assignee);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push('(t.title LIKE ? OR t.assignee_name LIKE ? OR t.notes LIKE ? OR cs.case_number LIKE ?)');
      params.push(q, q, q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT t.*, cs.case_number, cs.title AS case_title
         FROM tasks t
         LEFT JOIN cases cs ON cs.id = t.case_id
         ${whereClause}
         ORDER BY CASE WHEN t.status = 'done' THEN 1 ELSE 0 END ASC, t.due_date ASC`
      )
      .all(...params) as unknown as TaskRow[];

    return rows.map((row) => mapTaskRow(row, refDate));
  }

  getById(id: string, referenceDate: Date = new Date()): TaskItem | null {
    const row = this.db
      .prepare(
        `SELECT t.*, cs.case_number, cs.title AS case_title
         FROM tasks t
         LEFT JOIN cases cs ON cs.id = t.case_id
         WHERE t.id = ?`
      )
      .get(id) as unknown as TaskRow | undefined;

    return row ? mapTaskRow(row, referenceDate) : null;
  }

  create(input: TaskInput & { assigneeId?: string | null }): TaskItem {
    const validation = validateTaskInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من الحقول المطلوبة للمهمة', 400, validation.errors);
    }

    const caseId = input.caseId && input.caseId.trim() ? input.caseId.trim() : null;
    if (caseId) {
      const caseExists = this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId);
      if (!caseExists) {
        throw new AppError('القضية المرتبطة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
      }
    }

    const id = generateId('tsk');
    const createdAt = todayIsoDate();

    this.db
      .prepare(
        `INSERT INTO tasks (id, title, assignee_id, assignee_name, due_date, priority, status, case_id, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.title.trim(),
        input.assigneeId ?? null,
        input.assigneeName.trim(),
        input.dueDate.trim(),
        input.priority,
        input.status,
        caseId,
        input.notes?.trim() ?? '',
        createdAt
      );

    if (caseId) {
      this.db
        .prepare(
          `INSERT INTO case_timeline (id, case_id, event_type, title, description, author_name, event_date)
           VALUES (?, ?, 'task', ?, ?, ?, ?)`
        )
        .run(
          generateId('tl'),
          caseId,
          `إضافة مهمة: ${input.title.trim()}`,
          `المسؤول: ${input.assigneeName.trim()} — تاريخ الاستحقاق: ${input.dueDate.trim()}`,
          input.assigneeName.trim(),
          nowIsoDateTime()
        );
    }

    return this.getById(id)!;
  }

  update(id: string, input: TaskInput & { assigneeId?: string | null }): TaskItem {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('المهمة غير موجودة', 404);
    }

    const validation = validateTaskInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات المهمة المدخلة', 400, validation.errors);
    }

    const caseId = input.caseId && input.caseId.trim() ? input.caseId.trim() : null;
    if (caseId) {
      const caseExists = this.db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId);
      if (!caseExists) {
        throw new AppError('القضية المرتبطة غير موجودة', 404, { caseId: 'القضية غير موجودة' });
      }
    }

    this.db
      .prepare(
        `UPDATE tasks
         SET title = ?, assignee_id = ?, assignee_name = ?, due_date = ?, priority = ?, status = ?, case_id = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        input.title.trim(),
        input.assigneeId ?? existing.assigneeId,
        input.assigneeName.trim(),
        input.dueDate.trim(),
        input.priority,
        input.status,
        caseId,
        input.notes?.trim() ?? '',
        id
      );

    return this.getById(id)!;
  }

  delete(id: string): void {
    const existing = this.getById(id);
    if (!existing) {
      throw new AppError('المهمة غير موجودة', 404);
    }
    this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  }
}
