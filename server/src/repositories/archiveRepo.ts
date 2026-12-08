import type { DatabaseSync } from 'node:sqlite';
import type {
  ArchiveCabinet,
  ArchiveDocument,
  ArchiveDrawer,
  ArchiveFolder,
  ArchiveHierarchy
} from '../../../shared/types.ts';
import {
  validateCabinetInput,
  validateDocumentInput,
  validateDrawerInput,
  validateFolderInput,
  type CabinetInput,
  type DocumentInput,
  type DrawerInput,
  type FolderInput
} from '../../../shared/validation.ts';
import { AppError, generateId, nowIsoDateTime, todayIsoDate } from './helpers.ts';

interface CabinetRow {
  id: string;
  code: string;
  name: string;
  location: string;
  description: string;
  created_at: string;
  drawers_count?: number;
  folders_count?: number;
}

interface DrawerRow {
  id: string;
  cabinet_id: string;
  cabinet_name?: string;
  cabinet_code?: string;
  code: string;
  name: string;
  capacity: number;
  description: string;
  created_at: string;
  folders_count?: number;
  documents_count?: number;
}

interface FolderRow {
  id: string;
  drawer_id: string;
  drawer_name?: string;
  cabinet_id?: string;
  cabinet_name?: string;
  folder_code: string;
  title: string;
  client_id: string | null;
  client_name?: string;
  case_id: string | null;
  case_number?: string;
  case_title?: string;
  notes: string;
  created_at: string;
  documents_count?: number;
}

interface DocumentRow {
  id: string;
  title: string;
  file_name: string;
  file_type: string;
  file_size_bytes: number;
  doc_category: string;
  case_id: string | null;
  case_number?: string;
  case_title?: string;
  client_id: string | null;
  client_name?: string;
  folder_id: string | null;
  folder_title?: string;
  folder_code?: string;
  drawer_id: string | null;
  drawer_name?: string;
  cabinet_name?: string;
  added_at: string;
  uploaded_by: string;
  demo_summary: string;
  is_demo_only: number;
}

function mapCabinetRow(row: CabinetRow): ArchiveCabinet {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    location: row.location,
    description: row.description,
    createdAt: row.created_at,
    drawersCount: row.drawers_count ?? 0,
    foldersCount: row.folders_count ?? 0
  };
}

function mapDrawerRow(row: DrawerRow): ArchiveDrawer {
  return {
    id: row.id,
    cabinetId: row.cabinet_id,
    cabinetName: row.cabinet_name ?? '',
    cabinetCode: row.cabinet_code ?? '',
    code: row.code,
    name: row.name,
    capacity: row.capacity,
    description: row.description,
    createdAt: row.created_at,
    foldersCount: row.folders_count ?? 0,
    documentsCount: row.documents_count ?? 0
  };
}

function mapFolderRow(row: FolderRow): ArchiveFolder {
  return {
    id: row.id,
    drawerId: row.drawer_id,
    drawerName: row.drawer_name ?? '',
    cabinetId: row.cabinet_id ?? '',
    cabinetName: row.cabinet_name ?? '',
    folderCode: row.folder_code,
    title: row.title,
    clientId: row.client_id,
    clientName: row.client_name ?? '',
    caseId: row.case_id,
    caseNumber: row.case_number ?? '',
    caseTitle: row.case_title ?? '',
    notes: row.notes,
    createdAt: row.created_at,
    documentsCount: row.documents_count ?? 0
  };
}

export function mapDocumentRow(row: DocumentRow): ArchiveDocument {
  return {
    id: row.id,
    title: row.title,
    fileName: row.file_name,
    fileType: row.file_type,
    fileSizeBytes: row.file_size_bytes,
    docCategory: row.doc_category,
    caseId: row.case_id,
    caseNumber: row.case_number ?? '',
    caseTitle: row.case_title ?? '',
    clientId: row.client_id,
    clientName: row.client_name ?? '',
    folderId: row.folder_id,
    folderTitle: row.folder_title ?? '',
    folderCode: row.folder_code ?? '',
    drawerId: row.drawer_id,
    drawerName: row.drawer_name ?? '',
    cabinetName: row.cabinet_name ?? '',
    addedAt: row.added_at,
    uploadedBy: row.uploaded_by,
    demoSummary: row.demo_summary,
    isDemoOnly: row.is_demo_only === 1
  };
}

export interface DocumentFilters {
  search?: string;
  caseId?: string;
  clientId?: string;
  docCategory?: string;
  folderId?: string;
  drawerId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export class ArchiveRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  getHierarchy(): ArchiveHierarchy {
    const cabinets = this.listCabinets();
    const drawers = this.listDrawers();
    const folders = this.listFolders();
    return { cabinets, drawers, folders };
  }

  listCabinets(): ArchiveCabinet[] {
    const rows = this.db
      .prepare(
        `SELECT
          c.*,
          (SELECT COUNT(*) FROM archive_drawers d WHERE d.cabinet_id = c.id) AS drawers_count,
          (SELECT COUNT(*) FROM archive_folders f
           JOIN archive_drawers d2 ON d2.id = f.drawer_id
           WHERE d2.cabinet_id = c.id) AS folders_count
        FROM archive_cabinets c
        ORDER BY c.code ASC`
      )
      .all() as unknown as CabinetRow[];

    return rows.map(mapCabinetRow);
  }

  createCabinet(input: CabinetInput): ArchiveCabinet {
    const validation = validateCabinetInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات الخزانة', 400, validation.errors);
    }

    const dup = this.db.prepare('SELECT id FROM archive_cabinets WHERE code = ?').get(input.code.trim());
    if (dup) {
      throw new AppError('رمز الخزانة مستخدم بالفعل', 409, { code: 'رمز الخزانة موجود مسبقًا' });
    }

    const id = generateId('cab');
    const createdAt = todayIsoDate();
    this.db
      .prepare(
        `INSERT INTO archive_cabinets (id, code, name, location, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.code.trim(), input.name.trim(), input.location.trim(), input.description?.trim() ?? '', createdAt);

    return this.listCabinets().find((c) => c.id === id)!;
  }

  updateCabinet(id: string, input: CabinetInput): ArchiveCabinet {
    const existing = this.db.prepare('SELECT id FROM archive_cabinets WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError('الخزانة غير موجودة', 404);
    }

    const validation = validateCabinetInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات الخزانة', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM archive_cabinets WHERE code = ? AND id != ?')
      .get(input.code.trim(), id);
    if (dup) {
      throw new AppError('رمز الخزانة مستخدم لخزانة أخرى', 409, { code: 'رمز الخزانة موجود مسبقًا' });
    }

    this.db
      .prepare('UPDATE archive_cabinets SET code = ?, name = ?, location = ?, description = ? WHERE id = ?')
      .run(input.code.trim(), input.name.trim(), input.location.trim(), input.description?.trim() ?? '', id);

    return this.listCabinets().find((c) => c.id === id)!;
  }

  deleteCabinet(id: string): void {
    const existing = this.db.prepare('SELECT id FROM archive_cabinets WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError('الخزانة غير موجودة', 404);
    }

    const drawersCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM archive_drawers WHERE cabinet_id = ?').get(id) as { count: number }
    ).count;

    if (drawersCount > 0) {
      throw new AppError(`لا يمكن حذف الخزانة لوجود ${drawersCount} أدراج داخلها. أزل الأدراج أولًا.`, 409);
    }

    this.db.prepare('DELETE FROM archive_cabinets WHERE id = ?').run(id);
  }

  listDrawers(cabinetId?: string): ArchiveDrawer[] {
    const whereClause = cabinetId ? 'WHERE d.cabinet_id = ?' : '';
    const stmt = this.db.prepare(
      `SELECT
        d.*,
        c.name AS cabinet_name,
        c.code AS cabinet_code,
        (SELECT COUNT(*) FROM archive_folders f WHERE f.drawer_id = d.id) AS folders_count,
        (SELECT COUNT(*) FROM documents doc WHERE doc.drawer_id = d.id) AS documents_count
       FROM archive_drawers d
       JOIN archive_cabinets c ON c.id = d.cabinet_id
       ${whereClause}
       ORDER BY d.code ASC`
    );

    const rows = (cabinetId ? stmt.all(cabinetId) : stmt.all()) as unknown as DrawerRow[];
    return rows.map(mapDrawerRow);
  }

  createDrawer(input: DrawerInput): ArchiveDrawer {
    const validation = validateDrawerInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات الدرج', 400, validation.errors);
    }

    const cabinetExists = this.db.prepare('SELECT id FROM archive_cabinets WHERE id = ?').get(input.cabinetId);
    if (!cabinetExists) {
      throw new AppError('الخزانة الأب غير موجودة', 404, { cabinetId: 'الخزانة غير موجودة' });
    }

    const id = generateId('drw');
    const createdAt = todayIsoDate();
    this.db
      .prepare(
        `INSERT INTO archive_drawers (id, cabinet_id, code, name, capacity, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.cabinetId,
        input.code.trim(),
        input.name.trim(),
        input.capacity ?? 50,
        input.description?.trim() ?? '',
        createdAt
      );

    return this.listDrawers().find((d) => d.id === id)!;
  }

  updateDrawer(id: string, input: DrawerInput): ArchiveDrawer {
    const existing = this.db.prepare('SELECT id FROM archive_drawers WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError('الدرج غير موجود', 404);
    }

    const validation = validateDrawerInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات الدرج', 400, validation.errors);
    }

    this.db
      .prepare(
        `UPDATE archive_drawers SET cabinet_id = ?, code = ?, name = ?, capacity = ?, description = ? WHERE id = ?`
      )
      .run(
        input.cabinetId,
        input.code.trim(),
        input.name.trim(),
        input.capacity ?? 50,
        input.description?.trim() ?? '',
        id
      );

    return this.listDrawers().find((d) => d.id === id)!;
  }

  deleteDrawer(id: string): void {
    const existing = this.db.prepare('SELECT id FROM archive_drawers WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError('الدرج غير موجود', 404);
    }

    const foldersCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM archive_folders WHERE drawer_id = ?').get(id) as { count: number }
    ).count;
    const docsCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM documents WHERE drawer_id = ?').get(id) as { count: number }
    ).count;

    if (foldersCount > 0 || docsCount > 0) {
      throw new AppError('لا يمكن حذف الدرج لوجود ملفات أو مستندات محفوظة داخله.', 409);
    }

    this.db.prepare('DELETE FROM archive_drawers WHERE id = ?').run(id);
  }

  listFolders(filters: { drawerId?: string; caseId?: string; clientId?: string } = {}): ArchiveFolder[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filters.drawerId) {
      conditions.push('f.drawer_id = ?');
      params.push(filters.drawerId);
    }
    if (filters.caseId) {
      conditions.push('f.case_id = ?');
      params.push(filters.caseId);
    }
    if (filters.clientId) {
      conditions.push('f.client_id = ?');
      params.push(filters.clientId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT
          f.*,
          d.name AS drawer_name,
          d.cabinet_id,
          c.name AS cabinet_name,
          cl.name AS client_name,
          cs.case_number,
          cs.title AS case_title,
          (SELECT COUNT(*) FROM documents doc WHERE doc.folder_id = f.id) AS documents_count
         FROM archive_folders f
         JOIN archive_drawers d ON d.id = f.drawer_id
         JOIN archive_cabinets c ON c.id = d.cabinet_id
         LEFT JOIN clients cl ON cl.id = f.client_id
         LEFT JOIN cases cs ON cs.id = f.case_id
         ${whereClause}
         ORDER BY f.folder_code ASC`
      )
      .all(...params) as unknown as FolderRow[];

    return rows.map(mapFolderRow);
  }

  createFolder(input: FolderInput): ArchiveFolder {
    const validation = validateFolderInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات ملف الأرشيف', 400, validation.errors);
    }

    const drawerExists = this.db.prepare('SELECT id FROM archive_drawers WHERE id = ?').get(input.drawerId);
    if (!drawerExists) {
      throw new AppError('الدرج المحدد غير موجود', 404, { drawerId: 'الدرج غير موجود' });
    }

    const dup = this.db
      .prepare('SELECT id FROM archive_folders WHERE folder_code = ?')
      .get(input.folderCode.trim());
    if (dup) {
      throw new AppError('رقم ملف الأرشيف مستخدم بالفعل', 409, { folderCode: 'رقم الملف موجود مسبقًا' });
    }

    const id = generateId('fld');
    const createdAt = todayIsoDate();
    this.db
      .prepare(
        `INSERT INTO archive_folders (id, drawer_id, folder_code, title, client_id, case_id, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.drawerId,
        input.folderCode.trim(),
        input.title.trim(),
        input.clientId?.trim() || null,
        input.caseId?.trim() || null,
        input.notes?.trim() ?? '',
        createdAt
      );

    return this.listFolders().find((f) => f.id === id)!;
  }

  updateFolder(id: string, input: FolderInput): ArchiveFolder {
    const existing = this.db.prepare('SELECT id FROM archive_folders WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError('ملف الأرشيف غير موجود', 404);
    }

    const validation = validateFolderInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات ملف الأرشيف', 400, validation.errors);
    }

    const dup = this.db
      .prepare('SELECT id FROM archive_folders WHERE folder_code = ? AND id != ?')
      .get(input.folderCode.trim(), id);
    if (dup) {
      throw new AppError('رقم ملف الأرشيف مستخدم لملف آخر', 409, { folderCode: 'رقم الملف موجود مسبقًا' });
    }

    this.db
      .prepare(
        `UPDATE archive_folders
         SET drawer_id = ?, folder_code = ?, title = ?, client_id = ?, case_id = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        input.drawerId,
        input.folderCode.trim(),
        input.title.trim(),
        input.clientId?.trim() || null,
        input.caseId?.trim() || null,
        input.notes?.trim() ?? '',
        id
      );

    return this.listFolders().find((f) => f.id === id)!;
  }

  deleteFolder(id: string): void {
    const existing = this.db.prepare('SELECT id FROM archive_folders WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError('ملف الأرشيف غير موجود', 404);
    }

    const docsCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM documents WHERE folder_id = ?').get(id) as { count: number }
    ).count;
    if (docsCount > 0) {
      throw new AppError(`لا يمكن حذف الملف لوجود ${docsCount} مستندات مرتبطة به.`, 409);
    }

    this.db.prepare('DELETE FROM archive_folders WHERE id = ?').run(id);
  }

  listDocuments(filters: DocumentFilters = {}): ArchiveDocument[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      conditions.push(
        '(doc.title LIKE ? OR doc.file_name LIKE ? OR doc.doc_category LIKE ? OR doc.demo_summary LIKE ? OR cl.name LIKE ? OR cs.case_number LIKE ?)'
      );
      params.push(q, q, q, q, q, q);
    }
    if (filters.caseId && filters.caseId !== 'all') {
      conditions.push('doc.case_id = ?');
      params.push(filters.caseId);
    }
    if (filters.clientId && filters.clientId !== 'all') {
      conditions.push('doc.client_id = ?');
      params.push(filters.clientId);
    }
    if (filters.docCategory && filters.docCategory !== 'all') {
      conditions.push('doc.doc_category = ?');
      params.push(filters.docCategory);
    }
    if (filters.folderId && filters.folderId !== 'all') {
      conditions.push('doc.folder_id = ?');
      params.push(filters.folderId);
    }
    if (filters.drawerId && filters.drawerId !== 'all') {
      conditions.push('doc.drawer_id = ?');
      params.push(filters.drawerId);
    }
    if (filters.dateFrom?.trim()) {
      conditions.push('doc.added_at >= ?');
      params.push(filters.dateFrom.trim());
    }
    if (filters.dateTo?.trim()) {
      conditions.push('doc.added_at <= ?');
      params.push(filters.dateTo.trim());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT
          doc.*,
          cs.case_number,
          cs.title AS case_title,
          cl.name AS client_name,
          f.title AS folder_title,
          f.folder_code,
          d.name AS drawer_name,
          cab.name AS cabinet_name
         FROM documents doc
         LEFT JOIN cases cs ON cs.id = doc.case_id
         LEFT JOIN clients cl ON cl.id = doc.client_id
         LEFT JOIN archive_folders f ON f.id = doc.folder_id
         LEFT JOIN archive_drawers d ON d.id = doc.drawer_id
         LEFT JOIN archive_cabinets cab ON cab.id = d.cabinet_id
         ${whereClause}
         ORDER BY doc.added_at DESC, doc.rowid DESC`
      )
      .all(...params) as unknown as DocumentRow[];

    return rows.map(mapDocumentRow);
  }

  getDocumentById(id: string): ArchiveDocument | null {
    const row = this.db
      .prepare(
        `SELECT
          doc.*,
          cs.case_number,
          cs.title AS case_title,
          cl.name AS client_name,
          f.title AS folder_title,
          f.folder_code,
          d.name AS drawer_name,
          cab.name AS cabinet_name
         FROM documents doc
         LEFT JOIN cases cs ON cs.id = doc.case_id
         LEFT JOIN clients cl ON cl.id = doc.client_id
         LEFT JOIN archive_folders f ON f.id = doc.folder_id
         LEFT JOIN archive_drawers d ON d.id = doc.drawer_id
         LEFT JOIN archive_cabinets cab ON cab.id = d.cabinet_id
         WHERE doc.id = ?`
      )
      .get(id) as unknown as DocumentRow | undefined;

    return row ? mapDocumentRow(row) : null;
  }

  createDocument(input: DocumentInput & { fileSizeBytes?: number; demoSummary?: string }): ArchiveDocument {
    const validation = validateDocumentInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات المستند', 400, validation.errors);
    }

    let folderId = input.folderId?.trim() || null;
    let drawerId = input.drawerId?.trim() || null;
    let caseId = input.caseId?.trim() || null;
    let clientId = input.clientId?.trim() || null;

    if (folderId) {
      const folder = this.db
        .prepare('SELECT drawer_id, case_id, client_id FROM archive_folders WHERE id = ?')
        .get(folderId) as { drawer_id: string; case_id: string | null; client_id: string | null } | undefined;
      if (!folder) {
        throw new AppError('ملف الأرشيف المحدد غير موجود', 404, { folderId: 'ملف الأرشيف غير موجود' });
      }
      if (!drawerId) drawerId = folder.drawer_id;
      if (!caseId && folder.case_id) caseId = folder.case_id;
      if (!clientId && folder.client_id) clientId = folder.client_id;
    }

    if (caseId && !clientId) {
      const caseRow = this.db.prepare('SELECT client_id FROM cases WHERE id = ?').get(caseId) as
        | { client_id: string }
        | undefined;
      if (caseRow) {
        clientId = caseRow.client_id;
      }
    }

    const id = generateId('doc');
    const addedAt = input.addedAt?.trim() || todayIsoDate();
    const uploadedBy = input.uploadedBy?.trim() || 'أ. سلمى بنت ناصر الحربي';

    this.db
      .prepare(
        `INSERT INTO documents (
          id, title, file_name, file_type, file_size_bytes, doc_category,
          case_id, client_id, folder_id, drawer_id, added_at, uploaded_by, demo_summary, is_demo_only
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        id,
        input.title.trim(),
        input.fileName.trim(),
        input.fileType.trim().toUpperCase(),
        input.fileSizeBytes ?? 0,
        input.docCategory.trim(),
        caseId,
        clientId,
        folderId,
        drawerId,
        addedAt,
        uploadedBy,
        input.demoSummary?.trim() || 'مستند تجريبي مضاف محليًا لأغراض العرض الأولي.'
      );

    if (caseId) {
      this.db
        .prepare(
          `INSERT INTO case_timeline (id, case_id, event_type, title, description, author_name, event_date)
           VALUES (?, ?, 'document', ?, ?, ?, ?)`
        )
        .run(
          generateId('tl'),
          caseId,
          `أرشفة مستند: ${input.title.trim()}`,
          `الملف: ${input.fileName.trim()} (${input.docCategory.trim()}) — سجل تجريبي.`,
          uploadedBy,
          nowIsoDateTime()
        );
    }

    return this.getDocumentById(id)!;
  }

  updateDocument(id: string, input: DocumentInput & { fileSizeBytes?: number; demoSummary?: string }): ArchiveDocument {
    const existing = this.getDocumentById(id);
    if (!existing) {
      throw new AppError('المستند غير موجود', 404);
    }

    const validation = validateDocumentInput(input);
    if (!validation.valid) {
      throw new AppError('يرجى التحقق من بيانات المستند', 400, validation.errors);
    }

    const folderId = input.folderId?.trim() || null;
    let drawerId = input.drawerId?.trim() || null;
    if (folderId && !drawerId) {
      const folder = this.db.prepare('SELECT drawer_id FROM archive_folders WHERE id = ?').get(folderId) as
        | { drawer_id: string }
        | undefined;
      drawerId = folder?.drawer_id ?? null;
    }

    this.db
      .prepare(
        `UPDATE documents
         SET title = ?, file_name = ?, file_type = ?, file_size_bytes = ?, doc_category = ?,
             case_id = ?, client_id = ?, folder_id = ?, drawer_id = ?, added_at = ?, uploaded_by = ?, demo_summary = ?
         WHERE id = ?`
      )
      .run(
        input.title.trim(),
        input.fileName.trim(),
        input.fileType.trim().toUpperCase(),
        input.fileSizeBytes ?? existing.fileSizeBytes,
        input.docCategory.trim(),
        input.caseId?.trim() || null,
        input.clientId?.trim() || null,
        folderId,
        drawerId,
        input.addedAt?.trim() || existing.addedAt,
        input.uploadedBy?.trim() || existing.uploadedBy,
        input.demoSummary?.trim() ?? existing.demoSummary,
        id
      );

    return this.getDocumentById(id)!;
  }

  deleteDocument(id: string): void {
    const existing = this.getDocumentById(id);
    if (!existing) {
      throw new AppError('المستند غير موجود', 404);
    }
    this.db.prepare('DELETE FROM documents WHERE id = ?').run(id);
  }
}
