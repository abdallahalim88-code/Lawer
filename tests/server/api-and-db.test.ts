import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import { generateLicenseKey, signLeaseToken } from '../../scripts/keygen.ts';
import { createApiRouter } from '../../server/src/app.ts';
import { createDatabase } from '../../server/src/db/connection.ts';
import { getMachineId, signClockHwm, verifyLicenseKey } from '../../server/src/db/license.ts';
import { BackupManager } from '../../server/src/repositories/backupManager.ts';

const testKeyPair = crypto.generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' }
});
process.env.LAW_OFFICE_SIGNING_KEY = testKeyPair.privateKey;
process.env.LAW_OFFICE_PUBLIC_KEY = testKeyPair.publicKey;
process.env.LAW_OFFICE_ADMIN_PASS = crypto.randomBytes(24).toString('base64url');
process.env.LAW_OFFICE_DEMO_USER_PASS = crypto.randomBytes(24).toString('base64url');
process.env.LAW_OFFICE_MAINT_PASS = crypto.randomBytes(24).toString('base64url');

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
    password: process.env.LAW_OFFICE_ADMIN_PASS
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

  it('protects last active admin for office admins and restricts demo reset to maintenance only', () => {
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

    // Office admin cannot reset demo data (403)
    const adminForbiddenReset = callApi<{ error: string }>('POST', '/api/demo/reset');
    assert.equal(adminForbiddenReset.status, 403);

    // Maintenance engineer CAN reset demo data
    const maintLogin = callApi<{ token: string }>(
      'POST',
      '/api/auth/login',
      {
        username: process.env.LAW_OFFICE_MAINT_USER || 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS
      },
      ''
    );
    assert.equal(maintLogin.status, 200);

    const reset = callApi<{ ok: boolean }>('POST', '/api/demo/reset', {}, maintLogin.data.token);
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

    // 2. Neither lawyer NOR office admin can clear business data (403 — exclusive to maintenance)
    const lawyerLogin = callApi<{ token: string }>('POST', '/api/auth/login', {
      username: 'noura',
      password: process.env.LAW_OFFICE_DEMO_USER_PASS
    }, '');
    assert.equal(lawyerLogin.status, 200);
    const forbiddenClearLawyer = callApi<{ error: string }>('POST', '/api/system/clear-demo', {}, lawyerLogin.data.token);
    assert.equal(forbiddenClearLawyer.status, 403);

    const forbiddenClearAdmin = callApi<{ error: string }>('POST', '/api/system/clear-demo', {});
    assert.equal(forbiddenClearAdmin.status, 403);

    // 3. Auto-increment paper file numbers start after seeded items (6 cases -> next is 7)
    const nextCaseNum = callApi<{ nextNumber: string }>('GET', '/api/cases/next-paper-number');
    assert.equal(nextCaseNum.data.nextNumber, '7');

    // 4. Maintenance engineer clears business data & resets counters
    const maintLogin = callApi<{ token: string }>(
      'POST',
      '/api/auth/login',
      {
        username: process.env.LAW_OFFICE_MAINT_USER || 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS
      },
      ''
    );
    assert.equal(maintLogin.status, 200);

    const cleared = callApi<{ ok: boolean }>('POST', '/api/system/clear-demo', {}, maintLogin.data.token);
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
        password: process.env.LAW_OFFICE_DEMO_USER_PASS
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
      { username: 'noura', password: process.env.LAW_OFFICE_DEMO_USER_PASS },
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
        password: process.env.LAW_OFFICE_ADMIN_PASS
      });
      assert.equal(adminLogin.statusCode, 200);
      const localAdminToken = (adminLogin.data as { token: string }).token;

      // Regular admin is blocked by license gate (402)
      const blockedCases = freshDispatch('GET', '/api/cases', {}, { sessionToken: localAdminToken });
      assert.equal(blockedCases.statusCode, 402);

      // Hidden maintenance user IS excluded from /api/users, and can log in while unlicensed
      const maintLogin = freshDispatch('POST', '/api/auth/login', {
        username: process.env.LAW_OFFICE_MAINT_USER || 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS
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

    const createdPartialFamily = callApi<{ id: string; caseType: string; litigationDegree: string; appealDeadline: string }>(
      'POST',
      '/api/cases',
      {
        caseNumber: 'CASE-DEG-PARTIAL',
        title: 'دعوى أسرة جزئي',
        clientId: 'cli_1',
        caseType: 'أحوال شخصية - أسرة',
        litigationDegree: 'جزئي',
        court: 'محكمة الأسرة',
        opponent: 'خصم تجريبي',
        assignedLawyerName: 'المستشار محمود أحمد الجعيص',
        status: 'open',
        openedAt: '2026-11-01',
        judgmentDate: '2026-12-01'
      }
    );
    assert.equal(createdPartialFamily.status, 201);
    assert.equal(createdPartialFamily.data.litigationDegree, 'جزئي');
    assert.equal(createdPartialFamily.data.appealDeadline, '2027-01-10');

    const createdFullEconomic = callApi<{ id: string; caseType: string; litigationDegree: string; appealDeadline: string }>(
      'POST',
      '/api/cases',
      {
        caseNumber: 'CASE-DEG-FULL',
        title: 'دعوى اقتصادية كلي',
        clientId: 'cli_2',
        caseType: 'اقتصادي',
        litigationDegree: 'كلي',
        court: 'المحكمة الاقتصادية',
        opponent: 'شركة تجريبية',
        assignedLawyerName: 'المستشار محمود أحمد الجعيص',
        status: 'open',
        openedAt: '2026-11-01',
        judgmentDate: '2026-12-01'
      }
    );
    assert.equal(createdFullEconomic.status, 201);
    assert.equal(createdFullEconomic.data.litigationDegree, 'كلي');
    assert.equal(createdFullEconomic.data.appealDeadline, '2027-01-10');

    const createdPersonalImprisonment = callApi<{ id: string; caseType: string }>(
      'POST',
      '/api/cases',
      {
        caseNumber: 'CASE-PS-HABS',
        title: 'دعوى حبس متجمد نفقة',
        clientId: 'cli_2',
        caseType: 'أحوال شخصية - حبس',
        litigationDegree: 'جزئي',
        court: 'محكمة الأسرة',
        opponent: 'خصم تجريبي',
        assignedLawyerName: 'المستشار محمود أحمد الجعيص',
        status: 'open',
        openedAt: '2026-11-01'
      }
    );
    assert.equal(createdPersonalImprisonment.status, 201);

    const allPersonalStatus = callApi<Array<{ caseNumber: string; caseType: string }>>(
      'GET',
      `/api/cases?caseType=${encodeURIComponent('أحوال شخصية')}`
    );
    assert.equal(allPersonalStatus.status, 200);
    assert.ok(allPersonalStatus.data.some((c) => c.caseNumber === 'CASE-DEG-PARTIAL'));
    assert.ok(allPersonalStatus.data.some((c) => c.caseNumber === 'CASE-PS-HABS'));
  });

  it('enforces TRIAL quotas (10 records per section & 1 user) and unlocks unlimited creation on PRO upgrade', () => {
    const trialKey = generateLicenseKey({ machineId: getMachineId(), days: 7, plan: 'TRIAL' }).serialKey;
    const trialAct = callApi<{ valid: boolean; plan: string }>('POST', '/api/license/activate', { serialKey: trialKey });
    assert.equal(trialAct.status, 200);
    assert.equal(trialAct.data.plan, 'TRIAL');

    const maintLogin = callApi<{ token: string }>(
      'POST',
      '/api/auth/login',
      {
        username: process.env.LAW_OFFICE_MAINT_USER || 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS
      },
      ''
    );
    assert.equal(maintLogin.status, 200);
    const cleared = callApi<{ ok: boolean }>('POST', '/api/system/clear-demo', {}, maintLogin.data.token);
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

  it('safely reopens database after clearing demo data and adding real clients without re-seeding demo rows', async () => {
    const { seedDemoData } = await import('../../server/src/db/seed.ts');
    const maintLogin = callApi<{ token: string }>(
      'POST',
      '/api/auth/login',
      {
        username: process.env.LAW_OFFICE_MAINT_USER || 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS
      },
      ''
    );
    assert.equal(maintLogin.status, 200);
    const cleared = callApi<{ ok: boolean }>('POST', '/api/system/clear-demo', {}, maintLogin.data.token);
    assert.equal(cleared.status, 200);

    const realClient = callApi<{ id: string }>('POST', '/api/clients', {
      name: 'عميل حقيقي بعد التفريغ',
      fileNumber: 'REAL-1',
      phone: '01011223344'
    });
    assert.equal(realClient.status, 201);

    // Simulate server restart running seedDemoData(db, false) on existing real DB
    assert.doesNotThrow(() => seedDemoData(db, false));

    const poas = callApi<Array<unknown>>('GET', '/api/poa');
    assert.equal(poas.status, 200);
    assert.equal(poas.data.length, 0);
  });

  it('initializes clean zero-data database for distribution with hidden maintenance user and default terms', () => {
    const cleanDb = createDatabase(':memory:', { mode: 'clean' });
    try {
      const counts = {
        clients: (cleanDb.prepare('SELECT COUNT(*) AS c FROM clients').get() as { c: number }).c,
        cases: (cleanDb.prepare('SELECT COUNT(*) AS c FROM cases').get() as { c: number }).c,
        hearings: (cleanDb.prepare('SELECT COUNT(*) AS c FROM hearings').get() as { c: number }).c,
        poas: (cleanDb.prepare('SELECT COUNT(*) AS c FROM powers_of_attorney').get() as { c: number }).c,
        adminWorks: (cleanDb.prepare('SELECT COUNT(*) AS c FROM admin_works').get() as { c: number }).c,
        accounts: (cleanDb.prepare('SELECT COUNT(*) AS c FROM account_entries').get() as { c: number }).c,
        nonMaintUsers: (
          cleanDb.prepare("SELECT COUNT(*) AS c FROM users WHERE role != 'maintenance'").get() as { c: number }
        ).c,
        maintUsers: (
          cleanDb.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'maintenance'").get() as { c: number }
        ).c,
        terms: (cleanDb.prepare('SELECT COUNT(*) AS c FROM lookup_terms').get() as { c: number }).c
      };

      assert.equal(counts.clients, 0);
      assert.equal(counts.cases, 0);
      assert.equal(counts.hearings, 0);
      assert.equal(counts.poas, 0);
      assert.equal(counts.adminWorks, 0);
      assert.equal(counts.accounts, 0);
      assert.equal(counts.nonMaintUsers, 0);
      assert.equal(counts.maintUsers, 1);
      assert.ok(counts.terms >= 20);

      const cleanRouter = createApiRouter(cleanDb);
      const brandingRes = cleanRouter('GET', '/api/branding', {});
      assert.equal(brandingRes.statusCode, 200);
      assert.equal((brandingRes.data as { isConfigured: boolean }).isConfigured, false);
    } finally {
      cleanDb.close();
    }
  });

  it('lets maintenance engineer manage custom lookup terms, apply custom appeal days, and run zero-data factory reset', () => {
    // Normal admin can read terms but cannot mutate terms or run factory reset
    const readTermsRes = callApi<{ caseTypes: string[]; litigationDegrees: string[] }>('GET', '/api/terms');
    assert.equal(readTermsRes.status, 200);
    assert.ok(readTermsRes.data.caseTypes.includes('اقتصادي'));
    assert.ok(readTermsRes.data.caseTypes.includes('أحوال شخصية - أسرة'));
    assert.ok(readTermsRes.data.caseTypes.includes('أحوال شخصية - حبس'));

    const forbiddenCreate = callApi<{ error: string }>('POST', '/api/maintenance/terms', {
      category: 'case_types',
      label: 'تحكيم دولي'
    });
    assert.equal(forbiddenCreate.status, 403);

    const forbiddenReset = callApi<{ error: string }>('POST', '/api/maintenance/factory-reset', {});
    assert.equal(forbiddenReset.status, 403);

    // Log in as hidden maintenance engineer (sysmaint)
    const maintLogin = dispatch('POST', '/api/auth/login', {
      username: 'sysmaint',
      password: process.env.LAW_OFFICE_MAINT_PASS
    });
    assert.equal(maintLogin.statusCode, 200);
    const maintToken = (maintLogin.data as { token: string }).token;

    const addCaseType = dispatch(
      'POST',
      '/api/maintenance/terms',
      { category: 'case_types', label: 'تحكيم دولي' },
      { sessionToken: maintToken }
    );
    assert.equal(addCaseType.statusCode, 201);
    const createdTermId = (addCaseType.data as { id: string }).id;

    const addDegree = dispatch(
      'POST',
      '/api/maintenance/terms',
      { category: 'litigation_degrees', label: 'مستعجل', appealDays: 15 },
      { sessionToken: maintToken }
    );
    assert.equal(addDegree.statusCode, 201);

    const updateCaseType = dispatch(
      'PUT',
      `/api/maintenance/terms/${createdTermId}`,
      { label: 'تحكيم تجاري دولي' },
      { sessionToken: maintToken }
    );
    assert.equal(updateCaseType.statusCode, 200);

    // Custom litigation degree computes custom 15-day appeal deadline
    const customCase = callApi<{ id: string; appealDeadline: string }>('POST', '/api/cases', {
      caseNumber: 'CASE-URGENT-15',
      title: 'دعوى مستعجلة مخصصة',
      clientId: 'cli_1',
      caseType: 'تحكيم تجاري دولي',
      litigationDegree: 'مستعجل',
      court: 'محكمة الأمور المستعجلة',
      opponent: 'خصم',
      assignedLawyerName: 'أ. طارق',
      status: 'open',
      openedAt: '2026-11-01',
      judgmentDate: '2026-12-01'
    });
    assert.equal(customCase.status, 201);
    assert.equal(customCase.data.appealDeadline, '2026-12-16');

    // Zero-data factory reset preserving custom terms
    const factoryRes = dispatch(
      'POST',
      '/api/maintenance/factory-reset',
      { resetTerms: false },
      { sessionToken: maintToken }
    );
    assert.equal(factoryRes.statusCode, 200);
    const factoryPayload = factoryRes.data as {
      ok: boolean;
      branding: { isConfigured: boolean };
      license: { valid: boolean };
      health: { tableCounts: Record<string, number> };
    };
    assert.equal(factoryPayload.ok, true);
    assert.equal(factoryPayload.branding.isConfigured, false);
    assert.equal(factoryPayload.license.valid, false);
    assert.equal(factoryPayload.health.tableCounts.clients, 0);
    assert.equal(factoryPayload.health.tableCounts.cases, 0);
    assert.equal(factoryPayload.health.tableCounts.users, 1);

    const termsAfterReset = dispatch('GET', '/api/terms', {}, { sessionToken: maintToken });
    assert.equal(termsAfterReset.statusCode, 200);
    assert.ok((termsAfterReset.data as { caseTypes: string[] }).caseTypes.includes('تحكيم تجاري دولي'));
  });

  it('creates rotating daily auto-backups, instant snapshots, and preserves current machine license on restore', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sanad_bk_test_'));
    try {
      const cleanDb = createDatabase(':memory:', { mode: 'clean' });
      const manager = new BackupManager(cleanDb, tempDir, 3);

      // Untouched 0-data unconfigured DB should not create auto-backup yet
      assert.equal(manager.ensureDailyAutoBackup(new Date('2026-12-01T10:00:00Z')), null);

      // Once configured / data exists, daily auto-backups rotate keeping max 3 auto snapshots
      cleanDb.prepare("UPDATE office_settings SET is_configured = 1 WHERE id = 'default'").run();
      for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) {
        const created = manager.ensureDailyAutoBackup(new Date(`${day}T10:00:00Z`));
        assert.ok(created);
      }
      const autoList = manager.listBackups().filter((b) => b.kind === 'auto');
      assert.equal(autoList.length, 3);
      assert.ok(autoList.some((b) => b.filename === 'sanad_auto_2026-12-04.sqlite'));
      assert.ok(!autoList.some((b) => b.filename === 'sanad_auto_2026-12-01.sqlite'));

      cleanDb.close();

      // Test API backup list/create/download and restoring old-PC backup onto a newly activated PC
      const apiBackupRouter = createApiRouter(db, { backupDir: tempDir });
      const createdRes = apiBackupRouter('POST', '/api/system/backups', {}, { sessionToken: adminToken });
      assert.equal(createdRes.statusCode, 201);
      const createdFilename = (createdRes.data as { created: { filename: string } }).created.filename;

      const listRes = apiBackupRouter('GET', '/api/system/backups', {}, { sessionToken: adminToken });
      assert.equal(listRes.statusCode, 200);
      assert.ok((listRes.data as { items: Array<{ filename: string }> }).items.some((i) => i.filename === createdFilename));

      const dlRes = apiBackupRouter('GET', `/api/system/backups/${createdFilename}`, {}, { sessionToken: adminToken });
      assert.equal(dlRes.statusCode, 200);
      assert.ok(dlRes.binary && dlRes.binary.buffer.subarray(0, 15).toString('utf8') === 'SQLite format 3');

      // Simulate backup coming from an OLD machine with a mismatched license key
      const oldPcDb = createDatabase(':memory:', { mode: 'demo' });
      const oldPcKey = generateLicenseKey({ machineId: 'OLD-PC-9999-8888', days: 365, plan: 'PRO' }).serialKey;
      oldPcDb.prepare("UPDATE office_settings SET license_key = ?, office_name = 'مكتب من جهاز قديم' WHERE id = 'default'").run(oldPcKey);
      const oldBackupPath = path.join(tempDir, 'sanad_manual_2026-12-13_00-00-00.sqlite');
      oldPcDb.prepare('VACUUM INTO ?').run(oldBackupPath);
      oldPcDb.close();

      // Maint user restores old-PC backup onto current newly activated PC
      const maintLogin = apiBackupRouter('POST', '/api/auth/login', {
        username: 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS
      });
      assert.equal(maintLogin.statusCode, 200);
      const maintToken = (maintLogin.data as { token: string }).token;

      const restoreOldRes = apiBackupRouter(
        'POST',
        '/api/maintenance/backups/sanad_manual_2026-12-13_00-00-00.sqlite/restore',
        {},
        { sessionToken: maintToken }
      );
      assert.equal(restoreOldRes.statusCode, 200);

      // Verify old PC's data/branding was restored AND current PC stayed validly licensed!
      const licAfter = apiBackupRouter('GET', '/api/license/status', {}, { sessionToken: maintToken });
      assert.equal((licAfter.data as { valid: boolean }).valid, true);
      const brandAfter = apiBackupRouter('GET', '/api/branding', {});
      assert.equal((brandAfter.data as { officeName: string }).officeName, 'مكتب من جهاز قديم');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('includes updated Egyptian case types and litigation degrees and migrates legacy databases', () => {
    const termsRes = callApi<{ caseTypes: string[]; litigationDegrees: string[] }>('GET', '/api/terms');
    assert.equal(termsRes.status, 200);
    assert.ok(termsRes.data.caseTypes.includes('جزئي'));
    assert.ok(!termsRes.data.caseTypes.includes('جزائي'));
    assert.ok(termsRes.data.caseTypes.includes('جنح'));
    assert.ok(termsRes.data.caseTypes.includes('جنح جزئي'));
    assert.ok(termsRes.data.caseTypes.includes('جنح مستأنف'));
    assert.ok(termsRes.data.litigationDegrees.includes('مستأنف عادي'));
    assert.ok(termsRes.data.litigationDegrees.includes('مستأنف مستعجل'));

    const normalAppeal = callApi<{ appealDeadline: string }>('POST', '/api/cases', {
      paperFileNumber: '401',
      caseNumber: 'CASE-EG-201',
      title: 'استئناف عادي اختباري',
      clientId: 'cli_1',
      caseType: 'جنح مستأنف',
      litigationDegree: 'مستأنف عادي',
      court: 'محكمة جنوب القاهرة الابتدائية',
      opponent: 'خصم اختباري',
      assignedLawyerName: 'د. فهد القحطاني',
      status: 'open',
      openedAt: '2026-03-01',
      judgmentDate: '2026-03-01'
    });
    assert.equal(normalAppeal.status, 201);
    assert.equal(normalAppeal.data.appealDeadline, '2026-04-30');

    const urgentAppeal = callApi<{ appealDeadline: string }>('POST', '/api/cases', {
      paperFileNumber: '402',
      caseNumber: 'CASE-EG-202',
      title: 'استئناف مستعجل اختباري',
      clientId: 'cli_1',
      caseType: 'جنح جزئي',
      litigationDegree: 'مستأنف مستعجل',
      court: 'محكمة القاهرة للأمور المستعجلة',
      opponent: 'خصم مستعجل',
      assignedLawyerName: 'د. فهد القحطاني',
      status: 'open',
      openedAt: '2026-03-01',
      judgmentDate: '2026-03-01'
    });
    assert.equal(urgentAppeal.status, 201);
    assert.equal(urgentAppeal.data.appealDeadline, '2026-03-16');

    // Simulate an older DB before v2 Egyptian terms migration and verify reopen migrates cleanly
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sanad-terms-v2-'));
    try {
      const legacyPath = path.join(legacyDir, 'legacy.sqlite');
      const legacyDb1 = createDatabase(legacyPath);
      legacyDb1.prepare("DELETE FROM system_meta WHERE key = 'terms_v2_eg_migrated'").run();
      legacyDb1
        .prepare("DELETE FROM lookup_terms WHERE label IN ('جزئي', 'جنح جزئي', 'جنح مستأنف', 'مستأنف عادي', 'مستأنف مستعجل')")
        .run();
      legacyDb1
        .prepare(
          "INSERT INTO lookup_terms (id, category, label, appeal_days, sort_order, is_system, created_at) VALUES ('legacy_term_1', 'case_types', 'جزائي', NULL, 30, 1, '2026-01-01')"
        )
        .run();
      legacyDb1.close();

      const legacyDb2 = createDatabase(legacyPath);
      const legacyRouter = createApiRouter(legacyDb2);
      const { serialKey } = generateLicenseKey({ machineId: getMachineId(), days: 30, plan: 'PRO' });
      assert.equal(legacyRouter('POST', '/api/license/activate', { serialKey }).statusCode, 200);
      const legacyLogin = legacyRouter('POST', '/api/auth/login', {
        username: 'admin',
        password: process.env.LAW_OFFICE_ADMIN_PASS
      });
      assert.equal(legacyLogin.statusCode, 200);
      const legacyToken = (legacyLogin.data as { token: string }).token;
      const migTermsRes = legacyRouter('GET', '/api/terms', undefined, { sessionToken: legacyToken });
      assert.equal(migTermsRes.statusCode, 200);
      const migTerms = migTermsRes.data as {
        caseTypes: string[];
        litigationDegrees: string[];
      };
      assert.ok(migTerms.caseTypes.includes('جزئي'));
      assert.ok(!migTerms.caseTypes.includes('جزائي'));
      assert.ok(migTerms.caseTypes.includes('جنح جزئي'));
      assert.ok(migTerms.caseTypes.includes('جنح مستأنف'));
      assert.ok(migTerms.litigationDegrees.includes('مستأنف عادي'));
      assert.ok(migTerms.litigationDegrees.includes('مستأنف مستعجل'));
      legacyDb2.close();
    } finally {
      try {
        fs.rmSync(legacyDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // Ignore transient Windows temp folder lock after SQLite close
      }
    }
  });

  it('enforces granular employee permissions added and revoked by admin across API endpoints', () => {
    const createEmp = callApi<{
      id: string;
      username: string;
      permissions: {
        canAdd: boolean;
        canEdit: boolean;
        canDelete: boolean;
        canSearch: boolean;
        canPrint: boolean;
        canDownload: boolean;
      };
    }>('POST', '/api/users', {
      username: 'emp_restricted',
      password: 'EmpPass@2026',
      fullName: 'أ. موظف مقيد',
      email: 'emp@sanad.local',
      role: 'lawyer'
    });
    assert.equal(createEmp.status, 201);
    assert.deepEqual(createEmp.data.permissions, {
      canAdd: false,
      canEdit: false,
      canDelete: false,
      canSearch: false,
      canPrint: false,
      canDownload: false
    });

    const empLogin = dispatch('POST', '/api/auth/login', {
      username: 'emp_restricted',
      password: 'EmpPass@2026'
    });
    assert.equal(empLogin.statusCode, 200);
    const empToken = (empLogin.data as { token: string }).token;
    const empOpts = { sessionToken: empToken };

    // Without granted permissions, search, add, edit, delete, and backup download are blocked
    assert.equal(dispatch('GET', '/api/cases', undefined, empOpts).statusCode, 200);
    assert.equal(dispatch('GET', '/api/search?type=cases&q=CASE', undefined, empOpts).statusCode, 403);
    assert.equal(dispatch('GET', '/api/cases?search=CASE', undefined, empOpts).statusCode, 403);
    assert.equal(dispatch('GET', '/api/clients?search=أ', undefined, empOpts).statusCode, 403);
    assert.equal(
      dispatch('POST', '/api/clients', { name: 'عميل مرفوض', fileNumber: 'C-900', phone: '01012345678' }, empOpts).statusCode,
      403
    );
    assert.equal(dispatch('PUT', '/api/cases/case_1', { status: 'closed' }, empOpts).statusCode, 403);
    assert.equal(dispatch('DELETE', '/api/tasks/tsk_1', undefined, empOpts).statusCode, 403);
    assert.equal(dispatch('GET', '/api/system/backup', undefined, empOpts).statusCode, 403);

    // Admin grants Search + Add permissions
    const grantAddSearch = callApi<{ permissions: Record<string, boolean> }>('PUT', `/api/users/${createEmp.data.id}`, {
      username: 'emp_restricted',
      fullName: 'أ. موظف مقيد',
      email: 'emp@sanad.local',
      role: 'lawyer',
      isActive: true,
      permissions: {
        canAdd: true,
        canEdit: false,
        canDelete: false,
        canSearch: true,
        canPrint: false,
        canDownload: false
      }
    });
    assert.equal(grantAddSearch.status, 200);
    assert.equal(grantAddSearch.data.permissions.canAdd, true);
    assert.equal(grantAddSearch.data.permissions.canSearch, true);

    assert.equal(dispatch('GET', '/api/search?type=cases&q=CASE', undefined, empOpts).statusCode, 200);
    assert.equal(dispatch('GET', '/api/cases?search=CASE', undefined, empOpts).statusCode, 200);

    const addedClient = dispatch(
      'POST',
      '/api/clients',
      { name: 'عميل مصرح بإضافته', fileNumber: 'C-EMP-1', phone: '01099887766' },
      empOpts
    );
    assert.equal(addedClient.statusCode, 201);
    const createdClientId = (addedClient.data as { id: string }).id;

    // Edit & Delete remain blocked until explicitly granted
    assert.equal(
      dispatch(
        'PUT',
        `/api/clients/${createdClientId}`,
        { name: 'تعديل مرفوض', fileNumber: 'C-EMP-1', phone: '01099887766' },
        empOpts
      ).statusCode,
      403
    );
    assert.equal(dispatch('DELETE', `/api/clients/${createdClientId}`, undefined, empOpts).statusCode, 403);

    // Admin grants Edit + Delete + Print + Download, and revokes Search
    const grantEditDeleteRevokeSearch = callApi<{ permissions: Record<string, boolean> }>(
      'PUT',
      `/api/users/${createEmp.data.id}`,
      {
        username: 'emp_restricted',
        fullName: 'أ. موظف مقيد',
        email: 'emp@sanad.local',
        role: 'lawyer',
        isActive: true,
        permissions: {
          canAdd: true,
          canEdit: true,
          canDelete: true,
          canSearch: false,
          canPrint: true,
          canDownload: true
        }
      }
    );
    assert.equal(grantEditDeleteRevokeSearch.status, 200);

    assert.equal(dispatch('GET', '/api/search?type=cases&q=CASE', undefined, empOpts).statusCode, 403);
    assert.equal(
      dispatch(
        'PUT',
        `/api/clients/${createdClientId}`,
        { name: 'تعديل مسموح الآن', fileNumber: 'C-EMP-1', phone: '01099887766' },
        empOpts
      ).statusCode,
      200
    );
    assert.equal(dispatch('DELETE', `/api/clients/${createdClientId}`, undefined, empOpts).statusCode, 200);

    const meRes = dispatch('GET', '/api/auth/me', undefined, empOpts);
    assert.equal(meRes.statusCode, 200);
    assert.deepEqual((meRes.data as { user: { permissions: Record<string, boolean> } }).user.permissions, {
      canAdd: true,
      canEdit: true,
      canDelete: true,
      canSearch: false,
      canPrint: true,
      canDownload: true
    });
  });

  it('lets maintenance engineer suspend, reactivate, reset password, and delete any user including sole admin', () => {
    const maintLogin = dispatch('POST', '/api/auth/login', {
      username: process.env.LAW_OFFICE_MAINT_USER || 'sysmaint',
      password: process.env.LAW_OFFICE_MAINT_PASS
    });
    assert.equal(maintLogin.statusCode, 200);
    const maintOpts = { sessionToken: (maintLogin.data as { token: string }).token };

    // Non-maintenance user (including office admin) cannot call maintenance toggle-active endpoint
    assert.equal(
      dispatch('POST', '/api/maintenance/users/usr_1/toggle-active', { isActive: false }, { sessionToken: adminToken }).statusCode,
      403
    );

    // Maintenance suspends sole active office admin (usr_1) and immediately revokes active sessions
    const suspendRes = dispatch('POST', '/api/maintenance/users/usr_1/toggle-active', { isActive: false }, maintOpts);
    assert.equal(suspendRes.statusCode, 200);
    assert.equal((suspendRes.data as { isActive: boolean }).isActive, false);

    // Existing admin session is immediately invalidated (401) and re-login is blocked (403)
    assert.equal(dispatch('GET', '/api/cases', undefined, { sessionToken: adminToken }).statusCode, 401);
    assert.equal(
      dispatch('POST', '/api/auth/login', {
        username: 'admin',
        password: process.env.LAW_OFFICE_ADMIN_PASS
      }).statusCode,
      403
    );

    // Maintenance reactivates usr_1 and resets password without needing old password
    const activateRes = dispatch('POST', '/api/maintenance/users/usr_1/toggle-active', { isActive: true }, maintOpts);
    assert.equal(activateRes.statusCode, 200);
    assert.equal((activateRes.data as { isActive: boolean }).isActive, true);

    const resetPassRes = dispatch(
      'PUT',
      '/api/users/usr_1',
      {
        username: 'admin',
        password: 'NewAdminPass@2027',
        fullName: 'المستشار القانوني للمكتب',
        email: 'admin@demo.local',
        role: 'admin',
        isActive: true
      },
      maintOpts
    );
    assert.equal(resetPassRes.statusCode, 200);

    const reloginAdmin = dispatch('POST', '/api/auth/login', {
      username: 'admin',
      password: 'NewAdminPass@2027'
    });
    assert.equal(reloginAdmin.statusCode, 200);

    // Maintenance can even delete the sole active admin and create a replacement admin
    const deleteSoleAdmin = dispatch('DELETE', '/api/users/usr_1', undefined, maintOpts);
    assert.equal(deleteSoleAdmin.statusCode, 200);

    const createNewAdmin = dispatch(
      'POST',
      '/api/users',
      {
        username: 'new_office_owner',
        password: 'OwnerPass@2027',
        fullName: 'المستشار المالك الجديد',
        email: 'owner@sanad.local',
        role: 'admin',
        isActive: true
      },
      maintOpts
    );
    assert.equal(createNewAdmin.statusCode, 201);
    assert.equal((createNewAdmin.data as { role: string }).role, 'admin');
  });

  it('persists office color theme changes and enforces admin/maintenance access', () => {
    const lawyerLogin = dispatch('POST', '/api/auth/login', {
      username: 'noura',
      password: process.env.LAW_OFFICE_DEMO_USER_PASS
    });
    assert.equal(lawyerLogin.statusCode, 200);
    const lawyerOpts = { sessionToken: (lawyerLogin.data as { token: string }).token };

    // Lawyer cannot change global office theme
    assert.equal(dispatch('PUT', '/api/settings/theme', { themeId: 'emerald-court' }, lawyerOpts).statusCode, 403);

    // Invalid theme rejected with 400
    assert.equal(dispatch('PUT', '/api/settings/theme', { themeId: 'non-existent' }, { sessionToken: adminToken }).statusCode, 400);

    // Admin updates theme and it persists in GET /api/branding
    const updateRes = dispatch('PUT', '/api/settings/theme', { themeId: 'emerald-court' }, { sessionToken: adminToken });
    assert.equal(updateRes.statusCode, 200);
    assert.equal((updateRes.data as { themeId: string }).themeId, 'emerald-court');

    const brandRes = dispatch('GET', '/api/branding');
    assert.equal(brandRes.statusCode, 200);
    assert.equal((brandRes.data as { themeId: string }).themeId, 'emerald-court');
  });

  it('generates separate client report, full office overview report, and enforces canPrint', () => {
    // Admin has full print access
    const clientReportRes = callApi<{
      client: { id: string; name: string };
      cases: Array<{ id: string }>;
      poas: Array<unknown>;
      accountsSummary: { totalFeesAgreed: number };
      documents: Array<unknown>;
    }>('GET', '/api/clients/cli_1/report');
    assert.equal(clientReportRes.status, 200);
    assert.equal(clientReportRes.data.client.id, 'cli_1');
    assert.ok(clientReportRes.data.cases.length >= 1);
    assert.ok(typeof clientReportRes.data.accountsSummary.totalFeesAgreed === 'number');

    const overviewRes = callApi<{
      stats: { totalClients: number; totalCases: number };
      clients: Array<{ id: string }>;
      cases: Array<{ id: string }>;
    }>('GET', '/api/reports/overview');
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.data.stats.totalClients >= 5);
    assert.ok(overviewRes.data.stats.totalCases >= 6);
    assert.equal(overviewRes.data.clients.length, overviewRes.data.stats.totalClients);
    assert.equal(overviewRes.data.cases.length, overviewRes.data.stats.totalCases);

    // Missing client returns 404
    assert.equal(callApi('GET', '/api/clients/does_not_exist/report').status, 404);

    // Restricted employee without canPrint gets 403
    const lawyerLogin = dispatch('POST', '/api/auth/login', {
      username: 'noura',
      password: process.env.LAW_OFFICE_DEMO_USER_PASS
    });
    const lawyerOpts = { sessionToken: (lawyerLogin.data as { token: string }).token };
    assert.equal(dispatch('GET', '/api/clients/cli_1/report', undefined, lawyerOpts).statusCode, 403);
    assert.equal(dispatch('GET', '/api/reports/overview', undefined, lawyerOpts).statusCode, 403);
  });

  it('enforces per-subscriber maxUsers, maxDesktopDevices, maxMobileDevices, anti-clock-rollback, online lease, and active sessions API', () => {
    const machineId = getMachineId();
    const freshDb = createDatabase(':memory:', { mode: 'clean' });
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sanad-quotas-'));
    const tunnelFile = path.join(tmpDir, '.tunnel-url');
    fs.writeFileSync(tunnelFile, 'https://demo-office.trycloudflare.com', 'utf8');
    const router = createApiRouter(freshDb, { port: 3001, tunnelUrlFile: tunnelFile });

    try {
      // Activate key with: 2 users, 1 PC, 0 mobile, 3 offline days
      const key = generateLicenseKey({
        machineId,
        plan: 'PRO',
        days: 365,
        maxUsers: 2,
        maxDesktopDevices: 1,
        maxMobileDevices: 0,
        maxOfflineDays: 3,
        onlineCheckUrl: 'https://vendor.example.com',
        subscriberId: 'sub_test_1'
      }).serialKey;
      const actRes = router('POST', '/api/license/activate', { serialKey: key });
      assert.equal(actRes.statusCode, 200);
      assert.equal((actRes.data as { maxUsers: number }).maxUsers, 2);
      assert.equal((actRes.data as { maxDesktopDevices: number }).maxDesktopDevices, 1);
      assert.equal((actRes.data as { maxMobileDevices: number }).maxMobileDevices, 0);
      assert.equal((actRes.data as { maxOfflineDays: number }).maxOfflineDays, 3);

      // Complete setup creates 1 active admin user (owner1) and occupies 1 desktop session slot
      const setupRes = router('POST', '/api/setup', {
        officeName: 'مكتب الاختبار',
        counselorName: 'المستشار أ',
        adminUsername: 'owner1',
        adminPassword: 'Password@1'
      });
      assert.equal(setupRes.statusCode, 200);
      const ownerToken = (setupRes.data as { token: string }).token;

      // Mobile login blocked when maxMobileDevices = 0
      const mobileBlocked = router(
        'POST',
        '/api/auth/login',
        { username: 'owner1', password: 'Password@1' },
        { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15', deviceId: 'mob-1' }
      );
      assert.equal(mobileBlocked.statusCode, 403);

      // Creating 2nd user allowed (2/2), 3rd active user blocked
      const user2 = router(
        'POST',
        '/api/users',
        {
          username: 'emp2',
          password: 'Password@2',
          fullName: 'موظف ٢',
          email: 'emp2@test.local',
          role: 'lawyer',
          isActive: true
        },
        { sessionToken: ownerToken }
      );
      assert.equal(user2.statusCode, 201);

      const user3 = router(
        'POST',
        '/api/users',
        {
          username: 'emp3',
          password: 'Password@3',
          fullName: 'موظف ٣',
          email: 'emp3@test.local',
          role: 'lawyer',
          isActive: true
        },
        { sessionToken: ownerToken }
      );
      assert.equal(user3.statusCode, 403);

      // Access info & active sessions API
      const accessRes = router('GET', '/api/system/access-info', {}, { sessionToken: ownerToken });
      assert.equal(accessRes.statusCode, 200);
      assert.equal((accessRes.data as { tunnelUrl: string }).tunnelUrl, 'https://demo-office.trycloudflare.com');
      assert.equal((accessRes.data as { usage: { activeUsers: number } }).usage.activeUsers, 2);

      // Second distinct PC blocked because maxDesktopDevices = 1 (setup session holds the 1 slot)
      const secondPc = router(
        'POST',
        '/api/auth/login',
        { username: 'emp2', password: 'Password@2' },
        { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0', deviceId: 'pc-second' }
      );
      assert.equal(secondPc.statusCode, 403);

      // Revoking the setup session via DELETE /api/sessions/:id frees the desktop slot
      const initialSessions = router('GET', '/api/sessions', {}, { sessionToken: ownerToken });
      assert.equal(initialSessions.statusCode, 200);
      const initialItems = (initialSessions.data as { items: Array<{ id: string }> }).items;
      assert.equal(initialItems.length, 1);
      assert.equal(router('DELETE', `/api/sessions/${initialItems[0].id}`, {}, { sessionToken: ownerToken }).statusCode, 200);

      // Now pc-1 can log in and take the 1 desktop slot
      const samePc = router(
        'POST',
        '/api/auth/login',
        { username: 'owner1', password: 'Password@1' },
        { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0', deviceId: 'pc-1' }
      );
      assert.equal(samePc.statusCode, 200);
      const pc1Token = (samePc.data as { token: string }).token;

      // Different PC still blocked
      const blockedAgain = router(
        'POST',
        '/api/auth/login',
        { username: 'emp2', password: 'Password@2' },
        { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0', deviceId: 'pc-second' }
      );
      assert.equal(blockedAgain.statusCode, 403);

      // Re-login with SAME deviceId succeeds immediately (reuses slot, no double counting)
      const samePcAgain = router(
        'POST',
        '/api/auth/login',
        { username: 'owner1', password: 'Password@1' },
        { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0', deviceId: 'pc-1' }
      );
      assert.equal(samePcAgain.statusCode, 200);
      const activeToken = (samePcAgain.data as { token: string }).token;
      assert.ok(activeToken);
      assert.ok(pc1Token);

      const tok = activeToken;

      // Expired lease triggers offline_grace_exceeded
      const pastIso = new Date(Date.now() - 2 * 86400000).toISOString();
      const expiredLease = signLeaseToken({
        m: machineId,
        s: 'active',
        e: '2028-12-31',
        p: 'PRO',
        v: pastIso,
        u: new Date(Date.now() - 86400000).toISOString(),
        od: 1
      });
      freshDb
        .prepare("INSERT INTO system_meta (key, value) VALUES ('license_lease_token', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(expiredLease);
      const offlineStatus = router('GET', '/api/license/status');
      assert.equal((offlineStatus.data as { valid: boolean; reason: string }).valid, false);
      assert.equal((offlineStatus.data as { reason: string }).reason, 'offline_grace_exceeded');
      assert.equal(router('GET', '/api/cases', {}, { sessionToken: tok }).statusCode, 402);

      // Suspended lease triggers revoked_remote
      const suspendedLease = signLeaseToken({
        m: machineId,
        s: 'suspended',
        e: '2028-12-31',
        p: 'PRO',
        v: new Date().toISOString(),
        u: new Date(Date.now() + 86400000).toISOString(),
        od: 3
      });
      freshDb
        .prepare("UPDATE system_meta SET value = ? WHERE key = 'license_lease_token'")
        .run(suspendedLease);
      const revokedStatus = router('GET', '/api/license/status');
      assert.equal((revokedStatus.data as { valid: boolean; reason: string }).valid, false);
      assert.equal((revokedStatus.data as { reason: string }).reason, 'revoked_remote');

      // Anti-clock-rollback triggers clock_tampered
      const validLease = signLeaseToken({
        m: machineId,
        s: 'active',
        e: '2028-12-31',
        p: 'PRO',
        v: new Date().toISOString(),
        u: new Date(Date.now() + 86400000).toISOString(),
        od: 3
      });
      freshDb
        .prepare("UPDATE system_meta SET value = ? WHERE key = 'license_lease_token'")
        .run(validLease);
      const futureHwm = signClockHwm(machineId, Date.now() + 2 * 86400000);
      freshDb
        .prepare("INSERT INTO system_meta (key, value) VALUES ('license_clock_hwm', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(futureHwm);
      const tamperedStatus = router('GET', '/api/license/status');
      assert.equal((tamperedStatus.data as { valid: boolean; reason: string }).valid, false);
      assert.equal((tamperedStatus.data as { reason: string }).reason, 'clock_tampered');
    } finally {
      freshDb.close();
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore transient Windows lock
      }
    }
  });

  it('prevents re-activation from clearing suspended lease/HWM, forwards setup deviceId, clears sessions on restore, and rejects invalid expiry', () => {
    // Invalid calendar expiry date rejected by keygen
    assert.throws(() =>
      generateLicenseKey({ machineId: getMachineId(), expiresAt: '2026-99-99', plan: 'PRO' })
    );

    const freshDb = createDatabase(':memory:', { mode: 'clean' });
    const router = createApiRouter(freshDb);
    try {
      const machineId = getMachineId();
      const serial = generateLicenseKey({
        machineId,
        days: 120,
        plan: 'PRO',
        maxOfflineDays: 2,
        onlineCheckUrl: 'https://vendor.sanad.test'
      }).serialKey;

      assert.equal(router('POST', '/api/license/activate', { serialKey: serial }).statusCode, 200);

      // Setup forwards deviceId onto the created admin session
      const setupRes = router(
        'POST',
        '/api/setup',
        {
          officeName: 'مكتب اختبار التدقيق',
          counselorName: 'أ. أحمد',
          adminUsername: 'audit_admin',
          adminPassword: 'Password@123',
          adminEmail: 'audit@office.local'
        },
        { deviceId: 'pc-audit-device-01', userAgent: 'Mozilla/5.0 Windows NT 10.0' }
      );
      assert.equal(setupRes.statusCode, 200);
      const adminTok = (setupRes.data as { token: string }).token;
      const sessionsRow = freshDb
        .prepare('SELECT device_id FROM sessions WHERE token = ?')
        .get(adminTok) as { device_id?: string } | undefined;
      assert.equal(sessionsRow?.device_id, 'pc-audit-device-01');

      // Inject suspended lease and future HWM, then re-activate the exact same key
      const suspendedLease = signLeaseToken({
        m: machineId,
        s: 'suspended',
        e: '2028-12-31',
        p: 'PRO',
        v: new Date().toISOString(),
        u: new Date(Date.now() + 86400000).toISOString(),
        od: 2
      });
      const futureHwm = signClockHwm(machineId, Date.now() + 3 * 86400000);
      freshDb
        .prepare("INSERT INTO system_meta (key, value) VALUES ('license_lease_token', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(suspendedLease);
      freshDb
        .prepare("INSERT INTO system_meta (key, value) VALUES ('license_clock_hwm', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(futureHwm);

      const reactivateRes = router('POST', '/api/license/activate', { serialKey: serial });
      assert.equal(reactivateRes.statusCode, 400);

      // Lease must still remain suspended in system_meta
      const leaseAfter = freshDb
        .prepare("SELECT value FROM system_meta WHERE key = 'license_lease_token'")
        .get() as { value?: string } | undefined;
      assert.equal(leaseAfter?.value, suspendedLease);

      // Maintenance backup & restore clears non-maintenance sessions and returns health
      const maintLogin = router('POST', '/api/auth/login', {
        username: 'sysmaint',
        password: process.env.LAW_OFFICE_MAINT_PASS
      });
      assert.equal(maintLogin.statusCode, 200);
      const maintTok = (maintLogin.data as { token: string }).token;

      const bkRes = router('GET', '/api/system/backup', {}, { sessionToken: maintTok });
      assert.equal(bkRes.statusCode, 200);
      assert.ok(bkRes.binary);

      const restoreRes = router(
        'POST',
        '/api/maintenance/restore',
        { base64Data: bkRes.binary.buffer.toString('base64') },
        { sessionToken: maintTok }
      );
      assert.equal(restoreRes.statusCode, 200);
      const restoreData = restoreRes.data as { ok: boolean; health: { integrityOk: boolean } };
      assert.equal(restoreData.ok, true);
      assert.equal(restoreData.health.integrityOk, true);

      const oldAdminStillExists = freshDb
        .prepare('SELECT token FROM sessions WHERE token = ?')
        .get(adminTok) as { token?: string } | undefined;
      assert.equal(oldAdminStillExists, undefined);
      const maintStillExists = freshDb
        .prepare('SELECT token FROM sessions WHERE token = ?')
        .get(maintTok) as { token?: string } | undefined;
      assert.equal(maintStillExists?.token, maintTok);
    } finally {
      freshDb.close();
    }
  });
});
