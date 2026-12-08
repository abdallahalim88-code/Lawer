import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import { generateLicenseKey } from '../../scripts/keygen.ts';
import { createApiRouter } from '../../server/src/app.ts';
import { createDatabase } from '../../server/src/db/connection.ts';
import { getMachineId, verifyLicenseKey } from '../../server/src/db/license.ts';

let db: DatabaseSync;
let dispatch: ReturnType<typeof createApiRouter>;
let adminToken = '';

function callApi<T>(
  method: string,
  path: string,
  body?: Record<string, unknown>,
  token: string = adminToken
): { status: number; data: T } {
  const result = dispatch(method, path, body ?? {}, { sessionToken: token });
  return { status: result.statusCode, data: result.data as T };
}

function activateValidTestLicense(days = 365): string {
  const machineId = getMachineId();
  const { serialKey } = generateLicenseKey({ machineId, days, plan: 'PRO' });
  const res = dispatch('POST', '/api/license/activate', { serialKey });
  assert.equal(res.statusCode, 200);
  return serialKey;
}

beforeEach(() => {
  db = createDatabase(':memory:');
  dispatch = createApiRouter(db);
  activateValidTestLicense();
  const loginRes = dispatch('POST', '/api/auth/login', {
    username: 'admin',
    password: process.env.LAW_OFFICE_ADMIN_PASS || 'REMOVED_COMPROMISED_SECRET'
  });
  adminToken = (loginRes.data as { token: string }).token;
});

afterEach(() => {
  db.close();
});

describe('Law Office Demo API & SQLite Data Layer', () => {
  it('returns seeded dashboard counts, upcoming hearings, overdue tasks, and recent documents', () => {
    const { status, data } = callApi<{
      stats: {
        openCases: number;
        closedCases: number;
        pendingCases: number;
        totalClients: number;
        upcomingHearingsCount: number;
        overdueTasksCount: number;
        totalDocuments: number;
      };
      upcomingHearings: Array<{ id: string }>;
      overdueTasks: Array<{ id: string; isOverdue: boolean }>;
      recentDocuments: Array<{ id: string }>;
    }>('GET', '/api/dashboard');

    assert.equal(status, 200);
    assert.equal(data.stats.openCases, 3);
    assert.equal(data.stats.closedCases, 2);
    assert.equal(data.stats.pendingCases, 1);
    assert.equal(data.stats.totalClients, 5);
    assert.ok(data.stats.upcomingHearingsCount >= 3);
    assert.ok(data.stats.overdueTasksCount >= 2);
    assert.equal(data.stats.totalDocuments, 8);
    assert.ok(data.overdueTasks.every((t) => t.isOverdue));
  });

  it('validates and executes client CRUD and blocks deleting clients with linked cases', () => {
    const badRes = callApi<{ error: string; fieldErrors: Record<string, string> }>('POST', '/api/clients', {
      name: '',
      fileNumber: '',
      phone: '12'
    });
    assert.equal(badRes.status, 400);
    assert.ok(badRes.data.fieldErrors.name);
    assert.ok(badRes.data.fieldErrors.phone);

    const created = callApi<{ id: string; name: string; fileNumber: string }>('POST', '/api/clients', {
      name: 'مؤسسة الاختبار التجريبية',
      fileNumber: 'CL-TEST-999',
      phone: '0559998887',
      email: 'test@demo.local',
      address: 'الرياض'
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.fileNumber, 'CL-TEST-999');

    const updated = callApi<{ id: string; name: string }>('PUT', `/api/clients/${created.data.id}`, {
      name: 'مؤسسة الاختبار المعدلة',
      fileNumber: 'CL-TEST-999',
      phone: '0559998887',
      email: 'test@demo.local'
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.name, 'مؤسسة الاختبار المعدلة');

    const conflict = callApi<{ error: string }>('DELETE', '/api/clients/cli_1');
    assert.equal(conflict.status, 409);

    const deleted = callApi<{ ok: boolean }>('DELETE', `/api/clients/${created.data.id}`);
    assert.equal(deleted.status, 200);
  });

  it('supports case creation, timeline updates, status logging, hearings, and tasks', () => {
    const createdCase = callApi<{ id: string; caseNumber: string }>('POST', '/api/cases', {
      caseNumber: 'CASE-TEST-500',
      title: 'دعوى اختبارية شاملة',
      clientId: 'cli_1',
      caseType: 'تجاري',
      court: 'المحكمة التجارية بالرياض',
      opponent: 'شركة خصم افتراضية',
      assignedLawyerName: 'أ. طارق بن عبدالله السالم',
      status: 'open',
      openedAt: '2026-12-01'
    });
    assert.equal(createdCase.status, 201);

    const tl = callApi<{ id: string }>('POST', `/api/cases/${createdCase.data.id}/timeline`, {
      title: 'استلام مستندات مبدئية',
      description: 'ملاحظة اختبارية'
    });
    assert.equal(tl.status, 201);

    const hr = callApi<{ id: string }>('POST', '/api/hearings', {
      caseId: createdCase.data.id,
      court: 'المحكمة التجارية بالرياض',
      sessionDateTime: '2026-12-20T10:00',
      outcome: 'مجدولة'
    });
    assert.equal(hr.status, 201);

    const task = callApi<{ id: string }>('POST', '/api/tasks', {
      title: 'مراجعة العقد قبل الجلسة',
      assigneeName: 'أ. طارق بن عبدالله السالم',
      dueDate: '2026-12-18',
      priority: 'high',
      status: 'todo',
      caseId: createdCase.data.id
    });
    assert.equal(task.status, 201);

    const detail = callApi<{
      legalCase: { id: string };
      timeline: Array<{ title: string }>;
      hearings: Array<{ id: string }>;
      tasks: Array<{ id: string }>;
    }>('GET', `/api/cases/${createdCase.data.id}`);

    assert.equal(detail.status, 200);
    assert.equal(detail.data.hearings.length, 1);
    assert.equal(detail.data.tasks.length, 1);
    assert.ok(detail.data.timeline.length >= 4);
  });

  it('manages 3-level archive hierarchy (cabinets -> drawers -> folders -> documents) and search filters', () => {
    const cab = callApi<{ id: string }>('POST', '/api/archive/cabinets', {
      code: 'CAB-Z',
      name: 'خزانة اختبار',
      location: 'طابق 2'
    });
    assert.equal(cab.status, 201);

    const drw = callApi<{ id: string }>('POST', '/api/archive/drawers', {
      cabinetId: cab.data.id,
      code: 'DRW-Z1',
      name: 'درج اختبار',
      capacity: 30
    });
    assert.equal(drw.status, 201);

    const fld = callApi<{ id: string }>('POST', '/api/archive/folders', {
      drawerId: drw.data.id,
      folderCode: 'ARC-TEST-01',
      title: 'ملف تجريبي مرتبط بقضية',
      clientId: 'cli_1',
      caseId: 'case_1'
    });
    assert.equal(fld.status, 201);

    const cabConflict = callApi<{ error: string }>('DELETE', `/api/archive/cabinets/${cab.data.id}`);
    assert.equal(cabConflict.status, 409);

    const doc = callApi<{ id: string; drawerId: string; caseId: string }>('POST', '/api/documents', {
      title: 'مذكرة اختبار أرشيفي',
      fileName: 'memo_test.pdf',
      fileType: 'PDF',
      docCategory: 'مذكرة دفاع',
      folderId: fld.data.id,
      addedAt: '2026-12-03'
    });
    assert.equal(doc.status, 201);
    assert.equal(doc.data.drawerId, drw.data.id);
    assert.equal(doc.data.caseId, 'case_1');

    const filtered = callApi<Array<{ id: string }>>(
      'GET',
      '/api/documents?caseId=case_1&docCategory=' + encodeURIComponent('مذكرة دفاع')
    );
    assert.equal(filtered.status, 200);
    assert.ok(filtered.data.some((d) => d.id === doc.data.id));

    const searchRes = callApi<{
      clients: Array<{ id: string }>;
      cases: Array<{ id: string }>;
      documents: Array<{ id: string }>;
    }>('GET', '/api/search?q=' + encodeURIComponent('المدار'));
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.data.clients.length >= 1);
    assert.ok(searchRes.data.documents.length >= 1);
  });

  it('protects last active admin and resets demo data cleanly', () => {
    const delLastAdmin = callApi<{ error: string }>('DELETE', '/api/users/usr_1');
    assert.equal(delLastAdmin.status, 409);

    const newArchivist = callApi<{ id: string; role: string }>('POST', '/api/users', {
      username: 'archivist_test',
      password: 'Password@123',
      fullName: 'أ. موظف أرشيف اختباري',
      email: 'archivist.test@demo.local',
      role: 'archivist'
    });
    assert.equal(newArchivist.status, 201);

    const reset = callApi<{ ok: boolean }>('POST', '/api/demo/reset');
    assert.equal(reset.status, 200);

    const usersAfterReset = callApi<Array<{ id: string }>>('GET', '/api/users');
    assert.equal(usersAfterReset.data.length, 4);
  });

  it('filters cases by caseNumber, court, circuit, and physical archive location', () => {
    const created = callApi<{ id: string; circuit: string; physicalArchiveLocation: string }>('POST', '/api/cases', {
      caseNumber: 'CASE-2026-777',
      title: 'دعوى تحكيم تجاري دولي',
      clientId: 'cli_1',
      caseType: 'تجاري',
      court: 'محكمة القاهرة الاقتصادية',
      circuit: 'الدائرة السابعة تحكيم',
      opponent: 'شركة النيل التجارية',
      assignedLawyerName: 'أ. طارق بن عبدالله السالم',
      status: 'open',
      openedAt: '2026-12-01',
      physicalArchiveLocation: 'رف 9 / درج 4 / صندوق 55'
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.circuit, 'الدائرة السابعة تحكيم');
    assert.equal(created.data.physicalArchiveLocation, 'رف 9 / درج 4 / صندوق 55');

    const byCircuit = callApi<Array<{ id: string }>>(
      'GET',
      '/api/cases?circuit=' + encodeURIComponent('السابعة تحكيم')
    );
    assert.equal(byCircuit.status, 200);
    assert.ok(byCircuit.data.some((c) => c.id === created.data.id));

    const byArchive = callApi<Array<{ id: string }>>(
      'GET',
      '/api/cases?archiveLocation=' + encodeURIComponent('صندوق 55')
    );
    assert.equal(byArchive.status, 200);
    assert.ok(byArchive.data.some((c) => c.id === created.data.id));
  });

  it('supports Powers of Attorney, Administrative Works, and Accounts CRUD + search', () => {
    const poa = callApi<{ id: string; poaNumber: string }>('POST', '/api/poa', {
      poaNumber: '3300/أ لسنة 2026',
      poaType: 'توكيل رسمي عام قضايا',
      clientId: 'cli_1',
      attorneyName: 'المستشار محمود أحمد الجعيص',
      notaryOffice: 'مكتب توثيق جنوب القاهرة',
      issueDate: '2026-12-01',
      status: 'active',
      physicalArchiveLocation: 'رف ج-1 / درج 2 / صندوق 09'
    });
    assert.equal(poa.status, 201);

    const poaSearch = callApi<Array<{ id: string }>>(
      'GET',
      '/api/poa?search=' + encodeURIComponent('3300/أ')
    );
    assert.equal(poaSearch.status, 200);
    assert.ok(poaSearch.data.some((p) => p.id === poa.data.id));

    const work = callApi<{ id: string; workNumber: string }>('POST', '/api/admin-works', {
      workNumber: 'ADM-TEST-99',
      title: 'استخراج شهادة سجل تجاري رسمية',
      workType: 'سجل تجاري وهيئات',
      authority: 'مكتب السجل التجاري',
      assignedTo: 'أ. سلمى بنت ناصر الحربي',
      workDate: '2026-12-02',
      status: 'in_progress',
      physicalArchiveLocation: 'رف د-2 / درج 1 / صندوق 04'
    });
    assert.equal(work.status, 201);

    const acc = callApi<{ id: string; amount: number }>('POST', '/api/accounts', {
      entryNumber: 'ACC-TEST-100',
      entryType: 'payment_received',
      title: 'دفعة أتعاب اختبارية',
      amount: 15000,
      entryDate: '2026-12-03',
      paymentMethod: 'تحويل بنكي',
      clientId: 'cli_1'
    });
    assert.equal(acc.status, 201);

    const accSummary = callApi<{ summary: { totalCollected: number }; entries: Array<{ id: string }> }>(
      'GET',
      '/api/accounts'
    );
    assert.equal(accSummary.status, 200);
    assert.ok(accSummary.data.summary.totalCollected >= 15000);
    assert.ok(accSummary.data.entries.some((e) => e.id === acc.data.id));
  });

  it('enforces mandatory authentication, role checks, auto-increment paper file numbers, and clear-demo reset to 1', () => {
    // 1. Unauthenticated access must fail with 401
    for (const protectedPath of ['/api/dashboard', '/api/cases', '/api/poa', '/api/admin-works', '/api/accounts']) {
      const unauth = callApi<{ code: string }>('GET', protectedPath, undefined, '');
      assert.equal(unauth.status, 401);
    }

    // 2. Non-admin cannot clear demo data or create users (403)
    const lawyerLogin = callApi<{ token: string }>('POST', '/api/auth/login', {
      username: 'noura',
      password: process.env.LAW_OFFICE_DEMO_USER_PASS || 'REMOVED_COMPROMISED_SECRET'
    }, '');
    assert.equal(lawyerLogin.status, 200);
    const forbiddenClear = callApi<{ error: string }>('POST', '/api/system/clear-demo', {}, lawyerLogin.data.token);
    assert.equal(forbiddenClear.status, 403);

    // 3. Auto-increment paper file numbers start after seeded items (6 cases -> next is 7)
    const nextCaseNum = callApi<{ nextNumber: string }>('GET', '/api/cases/next-paper-number');
    assert.equal(nextCaseNum.data.nextNumber, '7');

    // 4. Clear demo data & reset counters
    const cleared = callApi<{ ok: boolean }>('POST', '/api/system/clear-demo');
    assert.equal(cleared.status, 200);

    // All business tables empty, users preserved
    assert.equal(callApi<Array<unknown>>('GET', '/api/clients').data.length, 0);
    assert.equal(callApi<Array<unknown>>('GET', '/api/cases').data.length, 0);
    assert.equal(callApi<Array<unknown>>('GET', '/api/poa').data.length, 0);
    assert.equal(callApi<Array<unknown>>('GET', '/api/admin-works').data.length, 0);
    assert.ok(callApi<Array<unknown>>('GET', '/api/users').data.length >= 1);

    // Next paper numbers restart cleanly from 1
    assert.equal(callApi<{ nextNumber: string }>('GET', '/api/cases/next-paper-number').data.nextNumber, '1');
    assert.equal(callApi<{ nextNumber: string }>('GET', '/api/poa/next-paper-number').data.nextNumber, '1');
    assert.equal(callApi<{ nextNumber: string }>('GET', '/api/admin-works/next-paper-number').data.nextNumber, '1');

    // Create client #1, then case #1 (auto), case #2 (auto), and case #25 (manual override)
    const client = callApi<{ id: string }>('POST', '/api/clients', {
      name: 'شركة النور الجديدة',
      fileNumber: 'CL-1',
      phone: '01012345678'
    });
    assert.equal(client.status, 201);

    const case1 = callApi<{ id: string; paperFileNumber: string }>('POST', '/api/cases', {
      caseNumber: '101/2026',
      title: 'أول قضية بعد التصفير',
      clientId: client.data.id,
      caseType: 'تجاري',
      court: 'محكمة القاهرة',
      opponent: 'شركة س',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-12-03',
      physicalArchiveLocation: 'خزانة 1 / رف 1'
    });
    assert.equal(case1.status, 201);
    assert.equal(case1.data.paperFileNumber, '1');

    const case2 = callApi<{ id: string; paperFileNumber: string }>('POST', '/api/cases', {
      caseNumber: '102/2026',
      title: 'ثاني قضية',
      clientId: client.data.id,
      caseType: 'مدني',
      court: 'محكمة الجيزة',
      opponent: 'شركة ص',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-12-03'
    });
    assert.equal(case2.status, 201);
    assert.equal(case2.data.paperFileNumber, '2');

    // Manual override to 25 leaves next sequential number at 3
    const caseManual = callApi<{ id: string; paperFileNumber: string }>('POST', '/api/cases', {
      paperFileNumber: '25',
      caseNumber: '25/2024',
      title: 'دوسيه قديم مرقم يدوياً',
      clientId: client.data.id,
      caseType: 'مدني',
      court: 'محكمة القاهرة',
      opponent: 'خصم',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-12-03'
    });
    assert.equal(caseManual.status, 201);
    assert.equal(caseManual.data.paperFileNumber, '25');
    assert.equal(callApi<{ nextNumber: string }>('GET', '/api/cases/next-paper-number').data.nextNumber, '3');

    // Duplicate paperFileNumber rejected with 409
    const dupPaper = callApi<{ error: string }>('POST', '/api/cases', {
      paperFileNumber: '25',
      caseNumber: '103/2026',
      title: 'مكرر',
      clientId: client.data.id,
      caseType: 'مدني',
      court: 'محكمة القاهرة',
      opponent: 'خصم',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-12-03'
    });
    assert.equal(dupPaper.status, 409);

    // POA & AdminWork also start at 1
    const poa1 = callApi<{ id: string; paperFileNumber: string }>('POST', '/api/poa', {
      poaNumber: '500/أ',
      poaType: 'توكيل رسمي عام قضايا',
      clientId: client.data.id,
      attorneyName: 'المستشار محمود أحمد الجعيص',
      notaryOffice: 'الشهر العقاري',
      issueDate: '2026-12-03',
      status: 'active'
    });
    assert.equal(poa1.status, 201);
    assert.equal(poa1.data.paperFileNumber, '1');

    const work1 = callApi<{ id: string; paperFileNumber: string }>('POST', '/api/admin-works', {
      workNumber: 'ADM-1',
      title: 'إعلان صحيفة',
      workType: 'إعلانات ومحضرين',
      authority: 'قلم المحضرين',
      assignedTo: 'المستشار محمود أحمد الجعيص',
      workDate: '2026-12-03',
      status: 'pending'
    });
    assert.equal(work1.status, 201);
    assert.equal(work1.data.paperFileNumber, '1');
  });

  it('produces a valid SQLite backup file for admins and blocks non-admins / unauthenticated users', () => {
    const unauthBackup = dispatch('GET', '/api/system/backup', {}, { sessionToken: '' });
    assert.equal(unauthBackup.statusCode, 401);

    const lawyerLogin = callApi<{ token: string }>(
      'POST',
      '/api/auth/login',
      {
        username: 'noura',
        password: process.env.LAW_OFFICE_DEMO_USER_PASS || 'REMOVED_COMPROMISED_SECRET'
      },
      ''
    );
    assert.equal(lawyerLogin.status, 200);

    const forbiddenBackup = dispatch('GET', '/api/system/backup', {}, { sessionToken: lawyerLogin.data.token });
    assert.equal(forbiddenBackup.statusCode, 403);

    const adminBackup = dispatch('GET', '/api/system/backup', {}, { sessionToken: adminToken });
    assert.equal(adminBackup.statusCode, 200);
    assert.ok(adminBackup.binary);
    assert.equal(adminBackup.binary.contentType, 'application/x-sqlite3');
    assert.match(adminBackup.binary.filename, /^law_office_backup_.*\.sqlite$/);
    assert.equal(adminBackup.binary.buffer.subarray(0, 15).toString('utf8'), 'SQLite format 3');
  });

  it('supports White-Label branding settings stored in SQLite', () => {
    const publicBrand = callApi<{ officeName: string; counselorName: string }>('GET', '/api/branding', undefined, '');
    assert.equal(publicBrand.status, 200);
    assert.equal(publicBrand.data.officeName, 'مكتب المحاماة والاستشارات القانونية');

    const lawyerLogin = callApi<{ token: string }>(
      'POST',
      '/api/auth/login',
      { username: 'noura', password: process.env.LAW_OFFICE_DEMO_USER_PASS || 'REMOVED_COMPROMISED_SECRET' },
      ''
    );
    const forbiddenUpdate = callApi(
      'PUT',
      '/api/settings/branding',
      {
        officeName: 'مكتب غير مصرح',
        counselorName: 'أ. نورة'
      },
      lawyerLogin.data.token
    );
    assert.equal(forbiddenUpdate.status, 403);

    const updated = callApi<{ officeName: string; counselorName: string; address: string; phone: string; logoDataUrl: string }>(
      'PUT',
      '/api/settings/branding',
      {
        officeName: 'مكتب النخبة للمحاماة والتحكيم الدولي',
        counselorName: 'المستشار كريم عبد الله',
        subtitle: 'استشارات شركات وتحكيم تجاري',
        address: 'الإسكندرية — كورنيش سيدي جابر',
        phone: '01200009999',
        logoDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      }
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.data.officeName, 'مكتب النخبة للمحاماة والتحكيم الدولي');
    assert.equal(updated.data.counselorName, 'المستشار كريم عبد الله');

    const afterBrand = callApi<{ officeName: string; logoDataUrl: string }>('GET', '/api/branding', undefined, '');
    assert.equal(afterBrand.status, 200);
    assert.equal(afterBrand.data.officeName, 'مكتب النخبة للمحاماة والتحكيم الدولي');
    assert.ok(afterBrand.data.logoDataUrl.startsWith('data:image/png;base64,'));
  });

  it('enforces hardware-locked Ed25519 licensing and lets hidden maintenance admin operate even when unlicensed', () => {
    const freshDb = createDatabase(':memory:');
    const freshDispatch = createApiRouter(freshDb);

    try {
      const licStatus = freshDispatch('GET', '/api/license/status');
      assert.equal(licStatus.statusCode, 200);
      const licData = licStatus.data as { valid: boolean; reason: string; machineId: string };
      assert.equal(licData.valid, false);
      assert.equal(licData.reason, 'unlicensed');
      assert.ok(licData.machineId.length >= 8);

      const adminLogin = freshDispatch('POST', '/api/auth/login', {
        username: 'admin',
        password: process.env.LAW_OFFICE_ADMIN_PASS || 'REMOVED_COMPROMISED_SECRET'
      });
      assert.equal(adminLogin.statusCode, 200);
      const localAdminToken = (adminLogin.data as { token: string }).token;

      // Regular admin is blocked by license gate (402)
      const blockedCases = freshDispatch('GET', '/api/cases', {}, { sessionToken: localAdminToken });
      assert.equal(blockedCases.statusCode, 402);

      // Hidden maintenance user IS excluded from /api/users, and can log in while unlicensed
      const maintLogin = freshDispatch('POST', '/api/auth/login', {
        username: process.env.LAW_OFFICE_MAINT_USER || 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS || 'REMOVED_COMPROMISED_SECRET'
      });
      assert.equal(maintLogin.statusCode, 200);
      const maintUser = (maintLogin.data as { user: { id: string; role: string } }).user;
      const maintToken = (maintLogin.data as { token: string }).token;
      assert.equal(maintUser.role, 'maintenance');

      // Maintenance user can inspect DB health, update branding, and activate license while unlicensed
      const healthRes = freshDispatch('GET', '/api/maintenance/db-health', {}, { sessionToken: maintToken });
      assert.equal(healthRes.statusCode, 200);
      const health = healthRes.data as { integrityOk: boolean; foreignKeyViolations: number; tableCounts: Record<string, number> };
      assert.equal(health.integrityOk, true);
      assert.equal(health.foreignKeyViolations, 0);
      assert.equal(health.tableCounts.cases, 6);

      // Wrong machine ID serial must be rejected
      const wrongMachineKey = generateLicenseKey({ machineId: 'AAAA-BBBB-CCCC-DDDD', days: 90 }).serialKey;
      const badAct = freshDispatch('POST', '/api/license/activate', { serialKey: wrongMachineKey });
      assert.equal(badAct.statusCode, 400);

      // Tampered signature must be rejected
      const goodKey = generateLicenseKey({ machineId: licData.machineId, days: 90, plan: 'pro' }).serialKey;
      const tamperedKey = `${goodKey.slice(0, -2)}zz`;
      const tamperedAct = freshDispatch('POST', '/api/license/activate', { serialKey: tamperedKey });
      assert.equal(tamperedAct.statusCode, 400);

      // Valid key unlocks regular users immediately
      const goodAct = freshDispatch('POST', '/api/license/activate', { serialKey: goodKey });
      assert.equal(goodAct.statusCode, 200);
      assert.equal((goodAct.data as { valid: boolean }).valid, true);

      const unlockedCases = freshDispatch('GET', '/api/cases', {}, { sessionToken: localAdminToken });
      assert.equal(unlockedCases.statusCode, 200);

      // Hidden maintenance user never leaks into GET /api/users and cannot be mutated/deleted by regular admin
      const listedUsers = freshDispatch('GET', '/api/users', {}, { sessionToken: localAdminToken });
      assert.equal(listedUsers.statusCode, 200);
      const usersArr = listedUsers.data as Array<{ id: string; role: string; username: string }>;
      assert.equal(usersArr.some((u) => u.role === 'maintenance' || u.username === 'sysmaint'), false);

      const delMaintByAdmin = freshDispatch('DELETE', `/api/users/${maintUser.id}`, {}, { sessionToken: localAdminToken });
      assert.equal(delMaintByAdmin.statusCode, 404);

      // Regular admin is blocked from maintenance console endpoints
      const adminHealthBlocked = freshDispatch('GET', '/api/maintenance/db-health', {}, { sessionToken: localAdminToken });
      assert.equal(adminHealthBlocked.statusCode, 403);

      // Maintenance backup export & restore works and validates input
      const badRestore = freshDispatch(
        'POST',
        '/api/maintenance/restore',
        { base64Data: Buffer.from('not-sqlite').toString('base64') },
        { sessionToken: maintToken }
      );
      assert.equal(badRestore.statusCode, 400);

      const backupExport = freshDispatch('GET', '/api/system/backup', {}, { sessionToken: maintToken });
      assert.equal(backupExport.statusCode, 200);
      assert.ok(backupExport.binary);

      const okRestore = freshDispatch(
        'POST',
        '/api/maintenance/restore',
        { base64Data: backupExport.binary.buffer.toString('base64') },
        { sessionToken: maintToken }
      );
      assert.equal(okRestore.statusCode, 200);
      assert.equal((okRestore.data as { ok: boolean }).ok, true);

      // Maintenance can revoke license
      const revokeRes = freshDispatch('POST', '/api/license/revoke', {}, { sessionToken: maintToken });
      assert.equal(revokeRes.statusCode, 200);
      assert.equal((revokeRes.data as { valid: boolean }).valid, false);
    } finally {
      freshDb.close();
    }
  });

  it('stores litigationDegree, auto-computes statutory appealDeadline, and filters cases by degree', () => {
    const createdFirstInstance = callApi<{
      id: string;
      litigationDegree: string;
      judgmentDate: string;
      appealDeadline: string;
    }>('POST', '/api/cases', {
      caseNumber: 'CASE-DEG-40',
      title: 'دعوى ابتدائي مع حكم',
      clientId: 'cli_1',
      caseType: 'تجاري',
      litigationDegree: 'ابتدائي',
      court: 'المحكمة الاقتصادية',
      opponent: 'شركة خصم',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-11-01',
      judgmentDate: '2026-12-01'
    });
    assert.equal(createdFirstInstance.status, 201);
    assert.equal(createdFirstInstance.data.litigationDegree, 'ابتدائي');
    assert.equal(createdFirstInstance.data.appealDeadline, '2027-01-10'); // +40 days

    const createdAppeal = callApi<{
      id: string;
      litigationDegree: string;
      appealDeadline: string;
    }>('POST', '/api/cases', {
      caseNumber: 'CASE-DEG-60',
      title: 'دعوى استئناف مع حكم',
      clientId: 'cli_2',
      caseType: 'مدني',
      litigationDegree: 'استئناف',
      court: 'محكمة استئناف القاهرة',
      opponent: 'خصم استئناف',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-11-01',
      judgmentDate: '2026-12-01'
    });
    assert.equal(createdAppeal.status, 201);
    assert.equal(createdAppeal.data.appealDeadline, '2027-01-30'); // +60 days

    const appealFiltered = callApi<Array<{ caseNumber: string; litigationDegree: string }>>(
      'GET',
      '/api/cases?litigationDegree=%D8%A7%D8%B3%D8%AA%D8%A6%D9%86%D8%A7%D9%81'
    );
    assert.equal(appealFiltered.status, 200);
    assert.ok(appealFiltered.data.length >= 2);
    assert.ok(appealFiltered.data.every((c) => c.litigationDegree === 'استئناف'));
  });

  it('enforces TRIAL quotas (10 records per section & 1 user) and unlocks unlimited creation on PRO upgrade', () => {
    const trialKey = generateLicenseKey({ machineId: getMachineId(), days: 7, plan: 'TRIAL' }).serialKey;
    const trialAct = callApi<{ valid: boolean; plan: string }>('POST', '/api/license/activate', { serialKey: trialKey });
    assert.equal(trialAct.status, 200);
    assert.equal(trialAct.data.plan, 'TRIAL');

    const cleared = callApi<{ ok: boolean }>('POST', '/api/system/clear-demo');
    assert.equal(cleared.status, 200);

    // 1 user limit: demo already has >= 1 user, adding another must fail with developer contact
    const extraUserBlocked = callApi<{ error: string }>('POST', '/api/users', {
      username: 'trial_extra',
      password: 'Password@1',
      fullName: 'مستخدم إضافي',
      email: 'extra@trial.local',
      role: 'lawyer'
    });
    assert.equal(extraUserBlocked.status, 403);
    assert.match(extraUserBlocked.data.error, /م\. عبدالله علي محمد/);
    assert.match(extraUserBlocked.data.error, /01030318154/);

    // Clients quota: 1..10 succeed, 11th blocked
    let firstClientId = '';
    for (let i = 1; i <= 10; i += 1) {
      const res = callApi<{ id: string }>('POST', '/api/clients', {
        name: `عميل تجريبي ${i}`,
        fileNumber: `TR-CL-${i}`,
        phone: `010000010${String(i).padStart(2, '0')}`
      });
      assert.equal(res.status, 201);
      if (i === 1) firstClientId = res.data.id;
    }
    const client11 = callApi<{ error: string }>('POST', '/api/clients', {
      name: 'عميل 11',
      fileNumber: 'TR-CL-11',
      phone: '01000001099'
    });
    assert.equal(client11.status, 403);
    assert.match(client11.data.error, /TRIAL/);
    assert.match(client11.data.error, /01030318154/);

    // Cases quota: 1..10 succeed, 11th blocked
    for (let i = 1; i <= 10; i += 1) {
      const res = callApi<{ id: string }>('POST', '/api/cases', {
        caseNumber: `TR-CASE-${i}`,
        title: `قضية ${i}`,
        clientId: firstClientId,
        caseType: 'تجاري',
        court: 'المحكمة التجارية',
        opponent: `خصم ${i}`,
        assignedLawyerName: 'المستشار محمود أحمد الجعيص',
        status: 'open',
        openedAt: '2026-12-01'
      });
      assert.equal(res.status, 201);
    }
    const case11 = callApi<{ error: string }>('POST', '/api/cases', {
      caseNumber: 'TR-CASE-11',
      title: 'قضية 11',
      clientId: firstClientId,
      caseType: 'تجاري',
      court: 'المحكمة التجارية',
      opponent: 'خصم 11',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-12-01'
    });
    assert.equal(case11.status, 403);
    assert.match(case11.data.error, /م\. عبدالله علي محمد/);

    // POAs quota: 1..10 succeed, 11th blocked
    for (let i = 1; i <= 10; i += 1) {
      const res = callApi('POST', '/api/poa', {
        poaNumber: `TR-POA-${i}`,
        poaType: 'توكيل رسمي عام قضايا',
        clientName: 'عميل 1',
        attorneyName: 'المستشار محمود',
        notaryOffice: 'الشهر العقاري',
        issueDate: '2026-12-01',
        status: 'active'
      });
      assert.equal(res.status, 201);
    }
    const poa11 = callApi<{ error: string }>('POST', '/api/poa', {
      poaNumber: 'TR-POA-11',
      poaType: 'توكيل رسمي عام قضايا',
      clientName: 'عميل 1',
      attorneyName: 'المستشار محمود',
      notaryOffice: 'الشهر العقاري',
      issueDate: '2026-12-01',
      status: 'active'
    });
    assert.equal(poa11.status, 403);

    // Admin Works quota: 1..10 succeed, 11th blocked
    for (let i = 1; i <= 10; i += 1) {
      const res = callApi('POST', '/api/admin-works', {
        workNumber: `TR-ADM-${i}`,
        title: `عمل إداري ${i}`,
        workType: 'مأمورية محكمة',
        authority: 'قلم المحضرين',
        assignedTo: 'أ. سلمى',
        workDate: '2026-12-01',
        status: 'pending'
      });
      assert.equal(res.status, 201);
    }
    const adm11 = callApi<{ error: string }>('POST', '/api/admin-works', {
      workNumber: 'TR-ADM-11',
      title: 'عمل إداري 11',
      workType: 'مأمورية محكمة',
      authority: 'قلم المحضرين',
      assignedTo: 'أ. سلمى',
      workDate: '2026-12-01',
      status: 'pending'
    });
    assert.equal(adm11.status, 403);

    // Upgrade to PRO Lifetime unlocks everything immediately
    const proKey = generateLicenseKey({ machineId: getMachineId(), lifetime: true, plan: 'PRO' }).serialKey;
    const proAct = callApi<{ valid: boolean; plan: string; expiresAt: string }>('POST', '/api/license/activate', {
      serialKey: proKey
    });
    assert.equal(proAct.status, 200);
    assert.equal(proAct.data.plan, 'PRO');
    assert.equal(proAct.data.expiresAt, '9999-12-31');

    assert.equal(
      callApi('POST', '/api/clients', { name: 'عميل 11', fileNumber: 'PRO-CL-11', phone: '01000001099' }).status,
      201
    );
    assert.equal(
      callApi('POST', '/api/cases', {
        caseNumber: 'PRO-CASE-11',
        title: 'قضية 11',
        clientId: firstClientId,
        caseType: 'تجاري',
        court: 'المحكمة التجارية',
        opponent: 'خصم 11',
        assignedLawyerName: 'المستشار محمود أحمد الجعيص',
        status: 'open',
        openedAt: '2026-12-01'
      }).status,
      201
    );
    assert.equal(
      callApi('POST', '/api/users', {
        username: 'pro_lawyer',
        password: 'Password@1',
        fullName: 'محامٍ غير محدود',
        email: 'pro@office.local',
        role: 'lawyer'
      }).status,
      201
    );
  });

  it('supports numbered English interactive menus in scripts/keygen.ts', () => {
    const trialRun = spawnSync('node', ['--experimental-strip-types', 'scripts/keygen.ts'], {
      input: 'ABCD-1234-EFGH-5678\n1\n1\n',
      encoding: 'utf8'
    });
    assert.equal(trialRun.status, 0);
    assert.match(trialRun.stdout, /Select Plan Type:/);
    assert.match(trialRun.stdout, /1 = TRIAL/);
    assert.match(trialRun.stdout, /2 = PRO/);
    assert.match(trialRun.stdout, /Select License Duration:/);
    assert.match(trialRun.stdout, /Plan Type  : TRIAL/);
    const trialMatch = trialRun.stdout.match(/(ELG1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/);
    assert.ok(trialMatch?.[1]);
    const verifiedTrial = verifyLicenseKey(trialMatch[1], { expectedMachineId: 'ABCD-1234-EFGH-5678' });
    assert.equal(verifiedTrial.valid, true);
    assert.equal(verifiedTrial.plan, 'TRIAL');
    assert.equal(verifiedTrial.daysRemaining, 7);

    const proRun = spawnSync('node', ['--experimental-strip-types', 'scripts/keygen.ts'], {
      input: 'ABCD-1234-EFGH-5678\n2\n4\n',
      encoding: 'utf8'
    });
    assert.equal(proRun.status, 0);
    assert.match(proRun.stdout, /Plan Type  : PRO/);
    assert.match(proRun.stdout, /Expires At : Lifetime/);
    const proMatch = proRun.stdout.match(/(ELG1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/);
    assert.ok(proMatch?.[1]);
    const verifiedPro = verifyLicenseKey(proMatch[1], { expectedMachineId: 'ABCD-1234-EFGH-5678' });
    assert.equal(verifiedPro.valid, true);
    assert.equal(verifiedPro.plan, 'PRO');
    assert.equal(verifiedPro.expiresAt, '9999-12-31');
    assert.equal(verifiedPro.daysRemaining, null);
  });

  it('supports one-time First-Time Office Setup Wizard (POST /api/setup) and locks out duplicate setup', () => {
    const freshDb = createDatabase(':memory:');
    const freshDispatch = createApiRouter(freshDb);
    try {
      // Blocked before license activation
      const beforeLic = freshDispatch('POST', '/api/setup', {
        officeName: 'مكتب الريادة للمحاماة',
        counselorName: 'المستشار شريف حسن',
        adminUsername: 'sherif_admin',
        adminPassword: 'Password@99'
      });
      assert.equal(beforeLic.statusCode, 402);

      // Activate license first
      const serial = generateLicenseKey({ machineId: getMachineId(), days: 365, plan: 'PRO' }).serialKey;
      assert.equal(freshDispatch('POST', '/api/license/activate', { serialKey: serial }).statusCode, 200);

      // Initial branding reports isConfigured: false
      const initialBrand = freshDispatch('GET', '/api/branding');
      assert.equal((initialBrand.data as { isConfigured?: boolean }).isConfigured, false);

      // Complete first-time setup with custom logo and admin credentials
      const setupRes = freshDispatch('POST', '/api/setup', {
        officeName: 'مكتب الريادة للمحاماة والتحكيم',
        counselorName: 'المستشار شريف حسن',
        subtitle: 'استشارات شركات وتقاضي',
        address: 'القاهرة — المعادي',
        phone: '01099887766',
        logoDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        adminUsername: 'sherif_admin',
        adminPassword: 'Password@99',
        adminEmail: 'sherif@riyada-law.local'
      });
      assert.equal(setupRes.statusCode, 200);
      const setupData = setupRes.data as {
        ok: boolean;
        branding: { officeName: string; isConfigured: boolean; logoDataUrl: string };
        user: { username: string; role: string; fullName: string };
        token: string;
      };
      assert.equal(setupData.ok, true);
      assert.equal(setupData.branding.officeName, 'مكتب الريادة للمحاماة والتحكيم');
      assert.equal(setupData.branding.isConfigured, true);
      assert.ok(setupData.branding.logoDataUrl.startsWith('data:image/png;base64,'));
      assert.equal(setupData.user.username, 'sherif_admin');
      assert.equal(setupData.user.role, 'admin');
      assert.ok(setupData.token);

      // New admin credentials work immediately for login
      const loginNew = freshDispatch('POST', '/api/auth/login', {
        username: 'sherif_admin',
        password: 'Password@99'
      });
      assert.equal(loginNew.statusCode, 200);

      // Re-running setup again is blocked (409 Conflict)
      const secondAttempt = freshDispatch('POST', '/api/setup', {
        officeName: 'محاولة استبدال',
        counselorName: 'شخص آخر',
        adminUsername: 'hacker',
        adminPassword: 'Password@99'
      });
      assert.equal(secondAttempt.statusCode, 409);
    } finally {
      freshDb.close();
    }
  });
});
