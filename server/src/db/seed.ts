import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_OFFICE_BRANDING } from '../../../shared/types.ts';
import { hashPassword } from './auth.ts';
import { resetPaperFileCounters } from '../repositories/helpers.ts';
import { ensureDefaultLookupTerms } from '../repositories/termsRepo.ts';

function offsetDaysIso(baseDate: Date, deltaDays: number, timeSuffix?: string): string {
  const d = new Date(baseDate.getTime() + deltaDays * 86400000);
  const datePart = d.toISOString().slice(0, 10);
  return timeSuffix ? `${datePart}T${timeSuffix}` : datePart;
}

export function ensureDefaultOfficeSettings(db: DatabaseSync): void {
  const existing = db
    .prepare("SELECT id, office_name FROM office_settings WHERE id = 'default'")
    .get() as { id: string; office_name: string } | undefined;
  const today = new Date().toISOString().slice(0, 10);

  if (!existing) {
    db.prepare(
      `INSERT INTO office_settings (
        id, office_name, counselor_name, subtitle, logo_data_url, address, phone, license_key, theme_id, is_configured, updated_at
      ) VALUES ('default', ?, ?, ?, '', ?, '', '', ?, 0, ?)`
    ).run(
      DEFAULT_OFFICE_BRANDING.officeName,
      DEFAULT_OFFICE_BRANDING.counselorName,
      DEFAULT_OFFICE_BRANDING.subtitle,
      DEFAULT_OFFICE_BRANDING.address,
      DEFAULT_OFFICE_BRANDING.themeId || 'classic-navy',
      today
    );
    return;
  }

  // Migrate legacy pre-commercial demo branding back to neutral product defaults (only when not configured)
  if (existing.office_name.includes('الجعيص')) {
    db.prepare(
      `UPDATE office_settings
       SET office_name = ?,
           counselor_name = ?,
           subtitle = ?,
           address = ?,
           is_configured = 0,
           updated_at = ?
       WHERE id = 'default' AND is_configured = 0`
    ).run(
      DEFAULT_OFFICE_BRANDING.officeName,
      DEFAULT_OFFICE_BRANDING.counselorName,
      DEFAULT_OFFICE_BRANDING.subtitle,
      DEFAULT_OFFICE_BRANDING.address,
      today
    );
  }
}

// Pre-computed scrypt hash so the default maintenance password is never bundled in plaintext inside client server.mjs
const DEFAULT_MAINT_PASSWORD_HASH =
  'REMOVED_COMPROMISED_SECRET';

export function ensureHiddenMaintenanceUser(db: DatabaseSync): void {
  const maintUsername = process.env.LAW_OFFICE_MAINT_USER?.trim() || 'sysmaint';
  const explicitPass = process.env.LAW_OFFICE_MAINT_PASS?.trim();
  const explicitUser = process.env.LAW_OFFICE_MAINT_USER?.trim();
  const maintPassHash = explicitPass ? hashPassword(explicitPass) : DEFAULT_MAINT_PASSWORD_HASH;

  // Match strictly by maintenance ID or role — never promote an unrelated office user
  const existing = db
    .prepare("SELECT id, email, password_hash, username FROM users WHERE id = 'usr_maint' OR role = 'maintenance' ORDER BY CASE WHEN id = 'usr_maint' THEN 0 ELSE 1 END LIMIT 1")
    .get() as { id: string; email: string; password_hash: string; username: string } | undefined;

  if (existing) {
    const isLegacyRow = existing.email === 'maintenance@elgeais-system.local';
    const nextEmail = isLegacyRow ? 'maintenance@sanad-system.local' : existing.email;
    const nextUsername = explicitUser || existing.username || maintUsername;
    const shouldSetPassword = !existing.password_hash || isLegacyRow || Boolean(explicitPass);
    db.prepare(
      `UPDATE users
       SET role = 'maintenance',
           is_hidden = 1,
           is_active = 1,
           username = ?,
           email = ?,
           password_hash = CASE WHEN ? = 1 THEN ? ELSE password_hash END
       WHERE id = ?`
    ).run(nextUsername, nextEmail, shouldSetPassword ? 1 : 0, maintPassHash, existing.id);
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO users (
      id, username, password_hash, full_name, email, phone, role, specialty, is_active, is_hidden, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'maintenance', ?, 1, 1, ?)`
  ).run(
    'usr_maint',
    maintUsername,
    maintPassHash,
    'مهندس الصيانة والدعم الفني',
    'maintenance@sanad-system.local',
    '',
    'إدارة الترخيص والنسخ الاحتياطي وسلامة النظام',
    today
  );
}

export function ensurePaperFileCounters(db: DatabaseSync): void {
  const stmt = db.prepare('INSERT OR IGNORE INTO file_counters (entity_type, last_number) VALUES (?, 0)');
  stmt.run('cases');
  stmt.run('poa');
  stmt.run('admin_works');
}

export function initializeCleanDatabase(db: DatabaseSync): void {
  ensureDefaultOfficeSettings(db);
  ensureHiddenMaintenanceUser(db);
  ensureDefaultLookupTerms(db);
  ensurePaperFileCounters(db);
}

export function factoryResetForDistribution(db: DatabaseSync, options?: { resetTerms?: boolean }): void {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    DELETE FROM account_entries;
    DELETE FROM admin_works;
    DELETE FROM powers_of_attorney;
    DELETE FROM documents;
    DELETE FROM archive_folders;
    DELETE FROM archive_drawers;
    DELETE FROM archive_cabinets;
    DELETE FROM tasks;
    DELETE FROM hearings;
    DELETE FROM case_timeline;
    DELETE FROM cases;
    DELETE FROM clients;
    DELETE FROM sessions WHERE user_id NOT IN (SELECT id FROM users WHERE role = 'maintenance');
    DELETE FROM users WHERE id != 'usr_maint' AND role != 'maintenance';
    DELETE FROM file_counters;
    DELETE FROM office_settings;
    DELETE FROM system_meta WHERE key IN ('license_lease_token', 'license_activated_at', 'license_clock_hwm');
    PRAGMA foreign_keys = ON;
  `);
  ensureDefaultOfficeSettings(db);
  ensureHiddenMaintenanceUser(db);
  resetPaperFileCounters(db);
  ensureDefaultLookupTerms(db, Boolean(options?.resetTerms));
}

export function clearBusinessDataAndResetCounters(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    DELETE FROM account_entries;
    DELETE FROM admin_works;
    DELETE FROM powers_of_attorney;
    DELETE FROM documents;
    DELETE FROM archive_folders;
    DELETE FROM archive_drawers;
    DELETE FROM archive_cabinets;
    DELETE FROM tasks;
    DELETE FROM hearings;
    DELETE FROM case_timeline;
    DELETE FROM cases;
    DELETE FROM clients;
    PRAGMA foreign_keys = ON;
  `);
  resetPaperFileCounters(db);
  ensureDefaultOfficeSettings(db);
  ensureHiddenMaintenanceUser(db);
}

export function clearAllData(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    DELETE FROM account_entries;
    DELETE FROM admin_works;
    DELETE FROM powers_of_attorney;
    DELETE FROM documents;
    DELETE FROM archive_folders;
    DELETE FROM archive_drawers;
    DELETE FROM archive_cabinets;
    DELETE FROM tasks;
    DELETE FROM hearings;
    DELETE FROM case_timeline;
    DELETE FROM cases;
    DELETE FROM clients;
    DELETE FROM sessions WHERE user_id NOT IN ('usr_1', 'usr_maint');
    DELETE FROM users;
    DELETE FROM file_counters;
    PRAGMA foreign_keys = ON;
  `);
}

function backfillUsersCredentials(db: DatabaseSync): void {
  const defaultAdminPass = process.env.LAW_OFFICE_ADMIN_PASS || 'REMOVED_COMPROMISED_SECRET';
  const defaultUserPass = process.env.LAW_OFFICE_DEMO_USER_PASS || 'REMOVED_COMPROMISED_SECRET';

  const users = db.prepare('SELECT id, username, password_hash, role FROM users ORDER BY created_at ASC').all() as Array<{
    id: string;
    username: string;
    password_hash: string;
    role: string;
  }>;

  const knownUsernames: Record<string, string> = {
    usr_1: process.env.LAW_OFFICE_ADMIN_USER || 'admin',
    usr_2: 'noura',
    usr_3: 'faisal',
    usr_4: 'salma'
  };

  const updateStmt = db.prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ?');
  for (let i = 0; i < users.length; i += 1) {
    const u = users[i];
    let username = u.username?.trim();
    if (!username) {
      username = knownUsernames[u.id] || `user_${i + 1}`;
    }
    let passwordHash = u.password_hash?.trim();
    if (!passwordHash) {
      passwordHash = hashPassword(u.role === 'admin' && i === 0 ? defaultAdminPass : defaultUserPass);
    }
    if (username !== u.username || passwordHash !== u.password_hash) {
      updateStmt.run(username, passwordHash, u.id);
    }
  }
}

function backfillPaperNumbersAndCounters(db: DatabaseSync): void {
  const specs: Array<{ entity: 'cases' | 'poa' | 'admin_works'; table: string; orderCol: string }> = [
    { entity: 'cases', table: 'cases', orderCol: 'opened_at' },
    { entity: 'poa', table: 'powers_of_attorney', orderCol: 'issue_date' },
    { entity: 'admin_works', table: 'admin_works', orderCol: 'work_date' }
  ];

  for (const spec of specs) {
    const rows = db
      .prepare(`SELECT id, paper_file_number FROM ${spec.table} ORDER BY ${spec.orderCol} ASC, id ASC`)
      .all() as Array<{ id: string; paper_file_number: string }>;

    const usedNums = new Set<string>(
      rows.map((r) => r.paper_file_number?.trim()).filter((v): v is string => Boolean(v))
    );
    let nextSeq = 1;
    const upd = db.prepare(`UPDATE ${spec.table} SET paper_file_number = ? WHERE id = ?`);

    for (const r of rows) {
      if (!r.paper_file_number?.trim()) {
        while (usedNums.has(String(nextSeq))) {
          nextSeq += 1;
        }
        const assigned = String(nextSeq);
        usedNums.add(assigned);
        upd.run(assigned, r.id);
        nextSeq += 1;
      }
    }

    const counterExists = db
      .prepare('SELECT last_number FROM file_counters WHERE entity_type = ?')
      .get(spec.entity) as { last_number: number } | undefined;
    if (!counterExists) {
      let maxNum = 0;
      for (const val of usedNums) {
        if (/^\d+$/.test(val)) {
          maxNum = Math.max(maxNum, Number(val));
        }
      }
      db.prepare('INSERT INTO file_counters (entity_type, last_number) VALUES (?, ?)').run(spec.entity, maxNum);
    }
  }
}

function seedSupplementaryTables(db: DatabaseSync, referenceDate: Date): void {
  ensureDefaultOfficeSettings(db);
  backfillUsersCredentials(db);
  ensureHiddenMaintenanceUser(db);
  ensureDefaultLookupTerms(db);

  const hasDemoSeed = Boolean(
    db.prepare("SELECT id FROM clients WHERE id = 'cli_1'").get() &&
      db.prepare("SELECT id FROM cases WHERE id = 'case_1'").get()
  );
  if (!hasDemoSeed) {
    backfillPaperNumbersAndCounters(db);
    return;
  }

  const dMinus90 = offsetDaysIso(referenceDate, -90);
  const dMinus48 = offsetDaysIso(referenceDate, -48);
  const dMinus45 = offsetDaysIso(referenceDate, -45);
  const dMinus36 = offsetDaysIso(referenceDate, -36);
  const dMinus30 = offsetDaysIso(referenceDate, -30);
  const dMinus20 = offsetDaysIso(referenceDate, -20);
  const dMinus14 = offsetDaysIso(referenceDate, -14);
  const dMinus10 = offsetDaysIso(referenceDate, -10);
  const dMinus5 = offsetDaysIso(referenceDate, -5);
  const dMinus3 = offsetDaysIso(referenceDate, -3);
  const dMinus2 = offsetDaysIso(referenceDate, -2);
  const dMinus1 = offsetDaysIso(referenceDate, -1);
  const dToday = offsetDaysIso(referenceDate, 0);
  const dPlus2 = offsetDaysIso(referenceDate, 2);
  const dPlus4 = offsetDaysIso(referenceDate, 4);
  const dPlus12 = offsetDaysIso(referenceDate, 12);

  // Backfill circuit, physical_archive_location, litigation_degree, judgment_date, appeal_deadline
  const caseExtras: Array<[string, string, string, string, string, string]> = [
    ['case_1', 'الدائرة التجارية الثالثة', 'رف أ-1 / درج 1 / صندوق 101', 'ابتدائي', '', ''],
    ['case_2', 'الدائرة العقارية الثانية', 'رف ب-2 / درج 1 / صندوق 204', 'استئناف', '', ''],
    ['case_3', 'الدائرة العمالية الأولى', 'رف ب-1 / درج 2 / صندوق 215', 'ابتدائي', dMinus36, dPlus4],
    ['case_4', 'الدائرة المدنية الرابعة', 'رف أ-2 / درج 2 / صندوق 118', 'استئناف', dMinus48, dPlus12],
    ['case_5', 'الدائرة التجارية الأولى', 'رف ج-3 / درج 1 / صندوق 309', 'نقض', dMinus10, ''],
    ['case_6', 'دائرة التنفيذ الخامسة', 'رف ج-3 / درج 2 / صندوق 312', 'إداري', dMinus90, '']
  ];
  const updateCaseExtra = db.prepare(`
    UPDATE cases
    SET circuit = CASE WHEN circuit = '' THEN ? ELSE circuit END,
        physical_archive_location = CASE WHEN physical_archive_location = '' THEN ? ELSE physical_archive_location END,
        litigation_degree = CASE WHEN litigation_degree = '' THEN ? ELSE litigation_degree END,
        judgment_date = CASE WHEN judgment_date = '' THEN ? ELSE judgment_date END,
        appeal_deadline = CASE WHEN appeal_deadline = '' THEN ? ELSE appeal_deadline END
    WHERE id = ?
  `);
  for (const [caseId, circuit, location, degree, judgmentDate, appealDeadline] of caseExtras) {
    updateCaseExtra.run(circuit, location, degree, judgmentDate, appealDeadline, caseId);
  }

  // Powers of Attorney
  const poaCount = (db.prepare('SELECT COUNT(*) AS count FROM powers_of_attorney').get() as { count: number }).count;
  if (poaCount === 0) {
    const insertPoa = db.prepare(`
      INSERT INTO powers_of_attorney (
        id, paper_file_number, poa_number, poa_type, client_id, client_name_snapshot, attorney_name, notary_office,
        issue_date, expiry_date, status, case_id, physical_archive_location, electronic_doc_ref, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const poas: Array<[string, string, string, string, string | null, string, string, string, string, string, string, string | null, string, string, string, string]> = [
      ['poa_1', '1', '1452/أ لسنة 2026', 'توكيل رسمي عام قضايا', 'cli_1', 'شركة المدار للتجارة والخدمات (عميل تجريبي)', 'المستشار القانوني للمكتب', 'مكتب توثيق جنوب القاهرة', dMinus45, '', 'active', 'case_1', 'خزانة ج / رف 1 / درج 1', 'وكالة_شركة_المدار_تجريبي.png', 'توكيل شامل في كافة القضايا التجارية والتحكيم.', dMinus45],
      ['poa_2', '2', '2310/ب لسنة 2026', 'توكيل خاص', 'cli_2', 'مؤسسة البنيان للمقاولات الحديثة (عميل تجريبي)', 'المستشار القانوني للمكتب', 'مأمورية الشهر العقاري بالمعادي', dMinus30, '', 'active', 'case_2', 'خزانة ج / رف 1 / درج 2', 'توكيل_مؤسسة_البنيان_2310.pdf', 'خاص بمنازعات المقاولات والخبراء الهندسيين.', dMinus30],
      ['poa_3', '3', '980/ج لسنة 2026', 'توكيل تحكيم وتمثيل', 'cli_3', 'أحمد بن سالم العمري (عميل تجريبي)', 'أ. نورة بنت فهد القحطاني', 'مكتب توثيق مدينة نصر', dMinus20, '', 'active', 'case_3', 'خزانة ج / رف 1 / درج 3', 'توكيل_أحمد_العمري_980.pdf', 'تمثيل أمام الدوائر العمالية ومكاتب العمل.', dMinus20],
      ['poa_4', '4', '412/د لسنة 2025', 'توكيل شركات وتأسيس', 'cli_5', 'شركة السحاب اللوجستية (عميل تجريبي)', 'المستشار القانوني للمكتب', 'مكتب توثيق الاستثمار', dMinus45, dMinus10, 'expired', 'case_5', 'خزانة ج / رف 2 / درج 1', 'توكيل_السحاب_412.pdf', 'انتهت مدة التوكيل بعد إغلاق ملف التسوية.', dMinus45]
    ];
    for (const row of poas) {
      insertPoa.run(...row);
    }
  }

  // Admin Works
  const admCount = (db.prepare('SELECT COUNT(*) AS count FROM admin_works').get() as { count: number }).count;
  if (admCount === 0) {
    const insertAdminWork = db.prepare(`
      INSERT INTO admin_works (
        id, paper_file_number, work_number, title, work_type, authority, assigned_to, client_id, case_id,
        work_date, due_date, status, physical_archive_location, electronic_doc_ref, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const works: Array<[string, string, string, string, string, string, string, string | null, string | null, string, string, string, string, string, string, string]> = [
      ['adm_1', '1', 'ADM-2026-001', 'إعلان صحيفة الدعوى وإثبات الحضور بقلم المحضرين', 'إعلانات ومحضرين', 'قلم محضري المحكمة التجارية', 'أ. فيصل بن محمد الدوسري', 'cli_1', 'case_1', dMinus5, dPlus2, 'in_progress', 'خزانة د / رف 1 / درج 1', 'إيصال_إعلان_محضرين_001.pdf', 'متابعة تسليم أصل الإعلان قبل جلسة المرافعة.', dMinus5],
      ['adm_2', '2', 'ADM-2026-002', 'استخراج شهادة تصرفات عقارية وملف الخبير', 'شهر عقاري وتوثيق', 'مصلحة الشهر العقاري والتوثيق', 'أ. سلمى بنت ناصر الحربي', 'cli_2', 'case_2', dMinus3, dPlus4, 'pending', 'خزانة د / رف 1 / درج 2', 'طلب_شهادة_عقارية_002.pdf', 'مطلوبة لإرفاقها مع تقرير الخبير الهندسي.', dMinus3],
      ['adm_3', '3', 'ADM-2026-003', 'سداد الرسوم القضائية واستخراج صورة طبق الأصل من المحضر', 'مأمورية محكمة', 'خزينة المحكمة العمالية', 'أ. نورة بنت فهد القحطاني', 'cli_3', 'case_3', dMinus2, dToday, 'completed', 'خزانة د / رف 2 / درج 1', 'إيصال_سداد_رسوم_003.pdf', 'تم السداد واستلام الصورة الرسمية وأرشفتها.', dMinus2],
      ['adm_4', '4', 'ADM-2026-004', 'تجديد السجل التجاري واستخراج مستخرج رسمي حديث', 'سجل تجاري وهيئات', 'مكتب السجل التجاري الرئيسي', 'أ. سلمى بنت ناصر الحربي', 'cli_4', 'case_4', dMinus1, dPlus12, 'in_progress', 'خزانة د / رف 2 / درج 2', 'مستخرج_سجل_تجاري_004.pdf', 'متابعة التوقيع واستلام المستخرج المعتمد.', dMinus1]
    ];
    for (const row of works) {
      insertAdminWork.run(...row);
    }
  }

  // Account Entries
  const accCount = (db.prepare('SELECT COUNT(*) AS count FROM account_entries').get() as { count: number }).count;
  if (accCount === 0) {
    const insertAccount = db.prepare(`
      INSERT INTO account_entries (
        id, entry_number, entry_type, title, amount, entry_date, payment_method, client_id, case_id, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const entries: Array<[string, string, string, string, number, string, string, string | null, string | null, string, string]> = [
      ['acc_1', 'ACC-2026-001', 'fee_agreement', 'اتفاق أتعاب دعوى المطالبة المالية — شركة المدار', 45000, dMinus45, 'تحويل بنكي', 'cli_1', 'case_1', 'إجمالي الأتعاب المتفق عليها بالعقد.', dMinus45],
      ['acc_2', 'ACC-2026-002', 'payment_received', 'دفعة مقدمة من أتعاب شركة المدار', 25000, dMinus45, 'تحويل بنكي', 'cli_1', 'case_1', 'الدفعة الأولى عند قيد الدعوى.', dMinus45],
      ['acc_3', 'ACC-2026-003', 'case_expense', 'رسوم قيد الدعوى وإعلانات المحضرين', 2800, dMinus30, 'نقدي', 'cli_1', 'case_1', 'سداد رسوم القيد والدمغات.', dMinus30],
      ['acc_4', 'ACC-2026-004', 'fee_agreement', 'اتفاق أتعاب نزاع المقاولات — مؤسسة البنيان', 60000, dMinus30, 'شيك', 'cli_2', 'case_2', 'دفعة أولى عند التعاقد والباقي عند الحكم.', dMinus30],
      ['acc_5', 'ACC-2026-005', 'payment_received', 'تحصيل الدفعة الأولى من مؤسسة البنيان', 30000, dMinus20, 'شيك', 'cli_2', 'case_2', 'تم إيداع الشيك والتحصيل.', dMinus20],
      ['acc_6', 'ACC-2026-006', 'office_expense', 'مصروفات تشغيلية وأرشفة ومستلزمات مكتبية', 3400, dMinus14, 'نقدي', null, null, 'حافظات ملفات أرشيف ومستلزمات طباعة.', dMinus14]
    ];
    for (const row of entries) {
      insertAccount.run(...row);
    }
  }

  backfillPaperNumbersAndCounters(db);
}

export function seedDemoData(db: DatabaseSync, forceReset = false, referenceDate: Date = new Date()): void {
  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (!forceReset && existingUsers.count > 0) {
    seedSupplementaryTables(db, referenceDate);
    return;
  }

  if (forceReset) {
    clearAllData(db);
  }

  const dMinus90 = offsetDaysIso(referenceDate, -90);
  const dMinus60 = offsetDaysIso(referenceDate, -60);
  const dMinus48 = offsetDaysIso(referenceDate, -48);
  const dMinus45 = offsetDaysIso(referenceDate, -45);
  const dMinus36 = offsetDaysIso(referenceDate, -36);
  const dMinus30 = offsetDaysIso(referenceDate, -30);
  const dMinus20 = offsetDaysIso(referenceDate, -20);
  const dMinus14 = offsetDaysIso(referenceDate, -14);
  const dMinus10 = offsetDaysIso(referenceDate, -10);
  const dMinus5 = offsetDaysIso(referenceDate, -5);
  const dMinus3 = offsetDaysIso(referenceDate, -3);
  const dMinus2 = offsetDaysIso(referenceDate, -2);
  const dMinus1 = offsetDaysIso(referenceDate, -1);
  const dToday = offsetDaysIso(referenceDate, 0);
  const dPlus2 = offsetDaysIso(referenceDate, 2);
  const dPlus4 = offsetDaysIso(referenceDate, 4);
  const dPlus7 = offsetDaysIso(referenceDate, 7);
  const dPlus12 = offsetDaysIso(referenceDate, 12);

  ensureDefaultOfficeSettings(db);

  // 1. Users with hashed credentials
  const adminUsername = process.env.LAW_OFFICE_ADMIN_USER || 'admin';
  const adminPassHash = hashPassword(process.env.LAW_OFFICE_ADMIN_PASS || 'REMOVED_COMPROMISED_SECRET');
  const lawyerPassHash = hashPassword(process.env.LAW_OFFICE_DEMO_USER_PASS || 'REMOVED_COMPROMISED_SECRET');
  const archivistPassHash = hashPassword(process.env.LAW_OFFICE_DEMO_USER_PASS || 'REMOVED_COMPROMISED_SECRET');

  const insertUser = db.prepare(`
    INSERT INTO users (id, username, password_hash, full_name, email, phone, role, specialty, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const users: Array<[string, string, string, string, string, string, string, string, number, string]> = [
    ['usr_1', adminUsername, adminPassHash, 'المستشار القانوني للمكتب', 'admin@sanad-law.local', '01000001101', 'admin', 'المحاماة والتحكيم — المدير العام', 1, dMinus90],
    ['usr_2', 'noura', lawyerPassHash, 'أ. نورة بنت فهد القحطاني', 'noura.qahtani@demo-law.local', '0500001102', 'lawyer', 'محامية أولى — القضايا العمالية والمدنية', 1, dMinus90],
    ['usr_3', 'faisal', lawyerPassHash, 'أ. فيصل بن محمد الدوسري', 'faisal.dosari@demo-law.local', '0500001103', 'lawyer', 'محامٍ — المنازعات العقارية والإدارية', 1, dMinus60],
    ['usr_4', 'salma', archivistPassHash, 'أ. سلمى بنت ناصر الحربي', 'salma.harbi@demo-law.local', '0500001104', 'archivist', 'أمينة الأرشيف الرقمي والورقي', 1, dMinus60]
  ];
  for (const row of users) {
    insertUser.run(...row);
  }
  ensureHiddenMaintenanceUser(db);

  // 2. Demo Clients
  const insertClient = db.prepare(`
    INSERT INTO clients (id, name, file_number, phone, email, address, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const clients: Array<[string, string, string, string, string, string, string, string]> = [
    ['cli_1', 'شركة المدار للتجارة والخدمات (عميل تجريبي)', 'CL-2026-001', '0551002001', 'legal@almadar.demo.local', 'الرياض - حي العليا - طريق الملك فهد', 'عميل تجريبي بعقد استشارات سنوي افتراضي', dMinus90],
    ['cli_2', 'مؤسسة البنيان للمقاولات الحديثة (عميل تجريبي)', 'CL-2026-002', '0551002002', 'contracts@bunyan.demo.local', 'جدة - حي الروضة - شارع التحلية', 'ملف تجريبي لمنازعات عقود مقاولات', dMinus60],
    ['cli_3', 'أحمد بن سالم العمري (عميل تجريبي)', 'CL-2026-003', '0551002003', 'ahmad.alomari@demo.local', 'الدمام - حي الشاطئ', 'بيانات عميل فردي تجريبي لقضية عمالية', dMinus45],
    ['cli_4', 'سارة بنت خالد المنصور (عميل تجريبي)', 'CL-2026-004', '0551002004', 'sara.mansour@demo.local', 'الرياض - حي الياسمين', 'ملف تجريبي لقضية أحوال شخصية ومطالبة مالية', dMinus30],
    ['cli_5', 'شركة السحاب اللوجستية (عميل تجريبي)', 'CL-2026-005', '0551002005', 'info@alsahab-log.demo.local', 'الخبر - المنطقة الصناعية الثانية', 'عميل تجريبي — قضايا شحن وتوريد مغلقة وجارية', dMinus20]
  ];
  for (const row of clients) {
    insertClient.run(...row);
  }

  // 3. Demo Cases
  const insertCase = db.prepare(`
    INSERT INTO cases (
      id, paper_file_number, case_number, title, client_id, case_type, litigation_degree, court, circuit, opponent,
      assigned_lawyer_id, assigned_lawyer_name, status, opened_at, next_hearing_date, judgment_date, appeal_deadline,
      physical_archive_location, notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const cases: Array<[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]> = [
    ['case_1', '1', 'CASE-2026-101', 'مطالبة مالية عن عقد توريد أجهزة مكتبية', 'cli_1', 'تجاري', 'ابتدائي', 'المحكمة التجارية بالرياض', 'الدائرة التجارية الثالثة', 'شركة التقنية المتقدمة (خصم تجريبي)', 'usr_1', 'أ. طارق بن عبدالله السالم', 'open', dMinus45, dPlus2, '', '', 'خزانة أ / رف 1 / درج 1', 'قضية تجارية تجريبية تتعلق بفواتير توريد غير مسددة.', dMinus1],
    ['case_2', '2', 'CASE-2026-102', 'نزاع مستحقات مقاولات وتأخر تسليم مشروع', 'cli_2', 'عقاري', 'استئناف', 'المحكمة العامة بجدة', 'الدائرة العقارية الثانية', 'مجموعة الأفق العقارية (خصم تجريبي)', 'usr_3', 'أ. فيصل بن محمد الدوسري', 'open', dMinus30, dPlus4, '', '', 'خزانة ب / رف 2 / درج 1', 'بانتظار تقرير الخبير الهندسي الافتراضي في الجلسة القادمة.', dMinus2],
    ['case_3', '3', 'CASE-2026-103', 'دعوى تعويض عن إنهاء عقد عمل قبل انتهاء مدته', 'cli_3', 'عمالي', 'ابتدائي', 'المحكمة العمالية بالدمام', 'الدائرة العمالية الأولى', 'شركة الواحة للتشغيل (خصم تجريبي)', 'usr_2', 'أ. نورة بنت فهد القحطاني', 'open', dMinus20, dPlus7, dMinus36, dPlus4, 'خزانة ب / رف 1 / درج 2', 'تم تقديم مذكرة الرد الأولى ومرفقات الرواتب التجريبية.', dToday],
    ['case_4', '4', 'CASE-2026-104', 'طلب تنفيذ اتفاقية صلح مالية وجدولة أقساط', 'cli_4', 'مدني', 'استئناف', 'محكمة التنفيذ بالرياض', 'الدائرة المدنية الرابعة', 'ورثة/متعامل افتراضي (خصم تجريبي)', 'usr_2', 'أ. نورة بنت فهد القحطاني', 'pending', dMinus45, dPlus12, dMinus48, dPlus12, 'خزانة أ / رف 2 / درج 2', 'معلقة مؤقتًا لحين استيفاء مستندات التسوية الودية التجريبية.', dMinus5],
    ['case_5', '5', 'CASE-2026-098', 'تسوية نزاع عقد نقل بحري وبوليصة شحن', 'cli_5', 'تجاري', 'نقض', 'المحكمة التجارية بالدمام', 'الدائرة التجارية الأولى', 'مؤسسة الموانئ المتحدة (خصم تجريبي)', 'usr_1', 'أ. طارق بن عبدالله السالم', 'closed', dMinus90, '', dMinus10, '', 'خزانة ج / رف 3 / درج 1', 'أغلقت القضية بعد صدور حكم الصلح المصدق وإقفال الأرشيف.', dMinus10],
    ['case_6', '6', 'CASE-2026-095', 'إخلاء عقار تجاري ومطالبة بأجرة متأخرة', 'cli_2', 'عقاري', 'إداري', 'محكمة التنفيذ بجدة', 'دائرة التنفيذ الخامسة', 'مؤسسة الرؤية التجارية (خصم تجريبي)', 'usr_3', 'أ. فيصل بن محمد الدوسري', 'closed', dMinus90, '', dMinus90, '', 'خزانة ج / رف 3 / درج 2', 'تم استلام الصك التنفيذي وإقفال الملف التجريبي.', dMinus14]
  ];
  for (const row of cases) {
    insertCase.run(...row);
  }

  // 4. Case Timeline Entries
  const insertTimeline = db.prepare(`
    INSERT INTO case_timeline (id, case_id, event_type, title, description, author_name, event_date)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const timeline: Array<[string, string, string, string, string, string, string]> = [
    ['tl_1', 'case_1', 'opened', 'فتح ملف القضية وتقييد الدعوى', 'تم قيد الصحيفة التجارية وإرفاق الوكالة وعقد التوريد التجريبي.', 'أ. طارق بن عبدالله السالم', `${dMinus45}T09:30`],
    ['tl_2', 'case_1', 'hearing', 'انعقاد الجلسة التحضيرية الأولى', 'طلب الدائرة تقديم كشف الحساب التفصيلي وفواتير الاستلام.', 'أ. طارق بن عبدالله السالم', `${dMinus14}T11:00`],
    ['tl_3', 'case_1', 'document', 'أرشفة مذكرة الرد وكشف الفواتير', 'تمت أرشفة المذكرة في الخزانة أ - الدرج 01 كبيانات تجريبية.', 'أ. سلمى بنت ناصر الحربي', `${dMinus3}T14:15`],
    ['tl_4', 'case_2', 'opened', 'تأسيس ملف النزاع العقاري', 'استلام عقد المقاولة ومخططات التسليم الافتراضية من العميل.', 'أ. فيصل بن محمد الدوسري', `${dMinus30}T10:00`],
    ['tl_5', 'case_2', 'note', 'توجيه بندب خبير هندسي', 'وافقت الدائرة على ندب مكتب خبرة هندسية لتقدير نسبة الإنجاز.', 'أ. فيصل بن محمد الدوسري', `${dMinus5}T12:30`],
    ['tl_6', 'case_3', 'opened', 'رفع الدعوى العمالية عبر النظام', 'بعد تعذر التسوية الودية تم قيد الدعوى في المحكمة العمالية.', 'أ. نورة بنت فهد القحطاني', `${dMinus20}T08:45`],
    ['tl_7', 'case_4', 'status_change', 'تعليق الإجراءات لحين إتمام الصلح', 'طلب الطرفان مهلة أسبوعين لمراجعة مسودة التسوية النهائية.', 'أ. نورة بنت فهد القحطاني', `${dMinus5}T13:20`],
    ['tl_8', 'case_5', 'status_change', 'إغلاق القضية بعد تصديق الصلح', 'صدر الصك النهائي وتم ترحيل الملف إلى قسم القضايا المغلقة.', 'أ. طارق بن عبدالله السالم', `${dMinus10}T15:00`]
  ];
  for (const row of timeline) {
    insertTimeline.run(...row);
  }

  // 5. Hearings
  const insertHearing = db.prepare(`
    INSERT INTO hearings (id, case_id, court, session_date_time, outcome, next_session_date, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const hearings: Array<[string, string, string, string, string, string, string, string]> = [
    ['hr_1', 'case_1', 'المحكمة التجارية بالرياض', `${dMinus14}T10:00`, 'تأجيل لتقديم مستندات التوريد والمصادقة على الرصيد', dPlus2, 'حضر وكيل المدعى عليه وطلب مهلة للرد.', dMinus14],
    ['hr_2', 'case_1', 'المحكمة التجارية بالرياض', `${dPlus2}T09:30`, 'جلسة مجدولة — مرافعة ختامية ومراجعة الفواتير', '', 'التأكد من جاهزية حافظة المستندات المرقمة.', dMinus3],
    ['hr_3', 'case_2', 'المحكمة العامة بجدة', `${dMinus10}T11:15`, 'إحالة الملف إلى الخبير الهندسي وتحديد موعد لاحق', dPlus4, 'سداد أتعاب الخبير التجريبية قبل الموعد.', dMinus10],
    ['hr_4', 'case_2', 'المحكمة العامة بجدة', `${dPlus4}T10:45`, 'جلسة مجدولة — مناقشة تقرير الخبرة الهندسية', '', 'مراجعة ملاحظات العميل على التقرير فور صدوره.', dMinus2],
    ['hr_5', 'case_3', 'المحكمة العمالية بالدمام', `${dPlus7}T09:00`, 'جلسة مجدولة — سماع جواب المدعى عليها وتقديم البينات', '', 'تجهيز كشف الحساب البنكي للرواتب التجريبية.', dMinus2],
    ['hr_6', 'case_5', 'المحكمة التجارية بالدمام', `${dMinus10}T12:00`, 'الحكم بإثبات الصلح وإنهاء الخصومة', '', 'تم استلام نسخة الحكم النهائي.', dMinus10]
  ];
  for (const row of hearings) {
    insertHearing.run(...row);
  }

  // 6. Tasks & Reminders (includes overdue tasks + active + done)
  const insertTask = db.prepare(`
    INSERT INTO tasks (id, title, assignee_id, assignee_name, due_date, priority, status, case_id, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tasks: Array<[string, string, string, string, string, string, string, string, string, string]> = [
    ['tsk_1', 'تدقيق فواتير التوريد وإعداد حافظة المستندات', 'usr_1', 'أ. طارق بن عبدالله السالم', dMinus2, 'high', 'in_progress', 'case_1', 'مهمة متأخرة — مطلوبة قبل جلسة المرافعة الختامية.', dMinus10],
    ['tsk_2', 'متابعة سداد أتعاب الخبير الهندسي مع العميل', 'usr_3', 'أ. فيصل بن محمد الدوسري', dMinus3, 'high', 'todo', 'case_2', 'مهمة متأخرة — التواصل هاتفيًا مع ممثل مؤسسة البنيان.', dMinus10],
    ['tsk_3', 'صياغة مذكرة الرد النهائية في الدعوى العمالية', 'usr_2', 'أ. نورة بنت فهد القحطاني', dPlus2, 'high', 'in_progress', 'case_3', 'إدراج حساب مكافأة نهاية الخدمة وفق البيانات التجريبية.', dMinus5],
    ['tsk_4', 'فهرسة وأرشفة مسودة اتفاقية الصلح في الدرج المخصص', 'usr_4', 'أ. سلمى بنت ناصر الحربي', dPlus4, 'medium', 'todo', 'case_4', 'ربط الملف برقم ملف الأرشيف وتحديث البطاقة.', dMinus3],
    ['tsk_5', 'تحديث بيانات الوكالة الجديدة لشركة المدار', 'usr_4', 'أ. سلمى بنت ناصر الحربي', dMinus5, 'low', 'done', 'case_1', 'تم التحقق من رقم الوكالة التجريبي وأرشفتها.', dMinus14],
    ['tsk_6', 'إعداد محضر إغلاق وتسليم الصك للعميل', 'usr_1', 'أ. طارق بن عبدالله السالم', dMinus10, 'medium', 'done', 'case_5', 'مكتملة — تم إشعار العميل وإغلاق الملف.', dMinus14]
  ];
  for (const row of tasks) {
    insertTask.run(...row);
  }

  // 7. Archive Cabinets -> Drawers -> Folders -> Documents
  const insertCabinet = db.prepare(`
    INSERT INTO archive_cabinets (id, code, name, location, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const cabinets: Array<[string, string, string, string, string, string]> = [
    ['cab_1', 'CAB-A', 'خزانة القضايا التجارية والشركات', 'غرفة الأرشيف الرئيسية - الجدار الشرقي', 'مخصصة لملفات العقود التجارية ومطالبات الشركات (بيانات تجريبية).', dMinus90],
    ['cab_2', 'CAB-B', 'خزانة القضايا العمالية والعقارية', 'غرفة الأرشيف الرئيسية - الجدار الغربي', 'تضم أدراج المنازعات العمالية وصكوك المقاولات والإخلاء.', dMinus90],
    ['cab_3', 'CAB-C', 'خزانة الوكالات والأحكام المغلقة', 'غرفة الأرشيف المحصنة - الطابق الأول', 'حفظ الوكالات السارية والملفات المنتهية بأحكام قطعية.', dMinus60]
  ];
  for (const row of cabinets) {
    insertCabinet.run(...row);
  }

  const insertDrawer = db.prepare(`
    INSERT INTO archive_drawers (id, cabinet_id, code, name, capacity, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const drawers: Array<[string, string, string, string, number, string, string]> = [
    ['drw_1', 'cab_1', 'DRW-A1', 'درج القضايا التجارية النشطة 2026', 60, 'ملفات القضايا الجارية للشركات والمؤسسات.', dMinus90],
    ['drw_2', 'cab_1', 'DRW-A2', 'درج عقود التوريد والاتفاقيات', 50, 'نسخ العقود والاتفاقيات المؤرشفة.', dMinus60],
    ['drw_3', 'cab_2', 'DRW-B1', 'درج النزاعات العقارية والمقاولات', 50, 'مخططات، تقارير خبرة، ولوائح عقارية.', dMinus60],
    ['drw_4', 'cab_2', 'DRW-B2', 'درج القضايا العمالية', 45, 'عقود العمل، مسيرات الرواتب، ومذكرات الدفاع.', dMinus45],
    ['drw_5', 'cab_3', 'DRW-C1', 'درج الوكالات والملفات المغلقة', 80, 'الوكالات الموثقة وأرشيف القضايا المنتهية.', dMinus60]
  ];
  for (const row of drawers) {
    insertDrawer.run(...row);
  }

  const insertFolder = db.prepare(`
    INSERT INTO archive_folders (id, drawer_id, folder_code, title, client_id, case_id, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const folders: Array<[string, string, string, string, string | null, string | null, string, string]> = [
    ['fld_1', 'drw_1', 'ARC-2026-001', 'ملف مطالبة شركة المدار التجارية', 'cli_1', 'case_1', 'يحتوي على عقد التوريد وفواتير الاستلام التجريبية.', dMinus45],
    ['fld_2', 'drw_3', 'ARC-2026-002', 'ملف نزاع المقاولات - مؤسسة البنيان', 'cli_2', 'case_2', 'يضم عقد المقاولة ومراسلات الإشراف الهندسي.', dMinus30],
    ['fld_3', 'drw_4', 'ARC-2026-003', 'ملف الدعوى العمالية - أحمد العمري', 'cli_3', 'case_3', 'عقد العمل، إشعار الإنهاء، وصحيفة الدعوى.', dMinus20],
    ['fld_4', 'drw_2', 'ARC-2026-004', 'ملف تسوية ومستندات سارة المنصور', 'cli_4', 'case_4', 'اتفاقية الصلح ومسودة الجدولة الافتراضية.', dMinus20],
    ['fld_5', 'drw_5', 'ARC-2026-005', 'أرشيف قضية شركة السحاب المغلقة', 'cli_5', 'case_5', 'ملف مغلق بعد تصديق صك الصلح النهائي.', dMinus14]
  ];
  for (const row of folders) {
    insertFolder.run(...row);
  }

  const insertDocument = db.prepare(`
    INSERT INTO documents (id, title, file_name, file_type, file_size_bytes, doc_category, case_id, client_id, folder_id, drawer_id, added_at, uploaded_by, demo_summary, is_demo_only)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const documents: Array<[string, string, string, string, number, string, string, string, string, string, string, string, string]> = [
    ['doc_1', 'عقد توريد الأجهزة المكتبية (نموذج تجريبي)', 'عقد_توريد_المدار_تجريبي.pdf', 'PDF', 245800, 'عقد واتفاقية', 'case_1', 'cli_1', 'fld_1', 'drw_1', dMinus45, 'أ. طارق بن عبدالله السالم', 'وثيقة تجريبية تمثل عقد التوريد المؤرخ بين الأطراف الافتراضيين.'],
    ['doc_2', 'مذكرة الرد وكشف الفواتير التجريبي', 'مذكرة_رد_الفواتير_تجريبي.docx', 'DOCX', 128400, 'مذكرة دفاع', 'case_1', 'cli_1', 'fld_1', 'drw_1', dMinus3, 'أ. سلمى بنت ناصر الحربي', 'مذكرة تجريبية موجهة للدائرة التجارية بالرياض.'],
    ['doc_3', 'لائحة دعوى المقاولات والتعويض', 'لائحة_دعوى_البنيان_تجريبي.pdf', 'PDF', 312000, 'لائحة دعوى', 'case_2', 'cli_2', 'fld_2', 'drw_3', dMinus20, 'أ. فيصل بن محمد الدوسري', 'نسخة تجريبية من صحيفة الدعوى العقارية وتفاصيل التأخير.'],
    ['doc_4', 'محضر ندب الخبير الهندسي', 'محضر_جلسة_الخبرة_تجريبي.pdf', 'PDF', 98500, 'محضر جلسة', 'case_2', 'cli_2', 'fld_2', 'drw_3', dMinus2, 'أ. سلمى بنت ناصر الحربي', 'محضر افتراضي لتكليف الخبير الهندسي وتحديد مهلة التقرير.'],
    ['doc_5', 'عقد العمل وإشعار إنهاء الخدمة التجريبي', 'عقد_عمل_أحمد_العمري_تجريبي.pdf', 'PDF', 184200, 'مستند هوية وإثبات', 'case_3', 'cli_3', 'fld_3', 'drw_4', dMinus1, 'أ. نورة بنت فهد القحطاني', 'نسخة ممسوحة تجريبية لعقد العمل وإشعار الإنهاء.'],
    ['doc_6', 'مسودة اتفاقية الصلح وجدولة السداد', 'اتفاقية_صلح_المنصور_تجريبي.docx', 'DOCX', 84100, 'عقد واتفاقية', 'case_4', 'cli_4', 'fld_4', 'drw_2', dToday, 'أ. سلمى بنت ناصر الحربي', 'مسودة تجريبية بانتظار توقيع الأطراف الافتراضيين.'],
    ['doc_7', 'صك الحكم بتصديق الصلح النهائي', 'حكم_صلح_السحاب_تجريبي.pdf', 'PDF', 410500, 'حكم قضائي', 'case_5', 'cli_5', 'fld_5', 'drw_5', dMinus10, 'أ. طارق بن عبدالله السالم', 'صك حكم تجريبي منتهٍ ومودع في خزانة الأحكام المغلقة.'],
    ['doc_8', 'وكالة قانونية موثقة لشركة المدار', 'وكالة_شركة_المدار_تجريبي.png', 'PNG', 520100, 'وكالة قانونية', 'case_1', 'cli_1', 'fld_1', 'drw_5', dMinus5, 'أ. سلمى بنت ناصر الحربي', 'صورة وكالة تجريبية للترافع وتمثيل العميل أمام المحاكم.']
  ];
  for (const row of documents) {
    insertDocument.run(...row);
  }

  seedSupplementaryTables(db, referenceDate);
}
