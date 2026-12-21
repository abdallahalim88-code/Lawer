import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../client/src/App';
import { renderVendorStudioHtml } from '../../vendor-studio/ui';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(async (url: string) => `data:image/png;base64,QR_${encodeURIComponent(url)}`)
  }
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.documentElement.dataset.theme = 'classic-navy';
  window.history.pushState({}, '', '/');
});

function mockFetchHandlers(options?: {
  authenticated?: boolean;
  licensed?: boolean;
  configured?: boolean;
  role?: 'admin' | 'maintenance';
  plan?: 'TRIAL' | 'PRO';
  expiresAt?: string;
}) {
  let isAuthenticated = options?.authenticated ?? true;
  let isLicensed = options?.licensed ?? true;
  let isConfigured = options?.configured ?? true;
  let activeRole: 'admin' | 'maintenance' = options?.role ?? 'admin';
  const activePlan = options?.plan ?? 'PRO';
  const activeExpiresAt = options?.expiresAt ?? '2027-12-31';

  let brandingPayload = {
    officeName: 'مكتب المحاماة والاستشارات القانونية',
    counselorName: 'المستشار القانوني للمكتب',
    subtitle: 'للمحاماة والتحكيم والاستشارات القانونية',
    logoDataUrl: '',
    address: 'جمهورية مصر العربية',
    phone: '01000001101',
    themeId: 'classic-navy',
    isConfigured,
    updatedAt: '2026-12-04'
  };

  let adminUser = {
    id: 'usr_1',
    username: 'admin',
    fullName: 'المستشار القانوني للمكتب',
    email: 'admin@sanad-law.local',
    phone: '01000001101',
    role: 'admin',
    specialty: 'المحاماة والتحكيم — المدير العام',
    isActive: true,
    createdAt: '2026-10-01'
  };
  let mockUsersState = [adminUser];

  const maintenanceUser = {
    id: 'usr_maint',
    username: 'sysmaint',
    fullName: 'مهندس الصيانة والدعم الفني',
    email: 'maintenance@sanad-system.local',
    phone: '',
    role: 'maintenance',
    specialty: 'إدارة الترخيص والنسخ الاحتياطي وسلامة النظام',
    isActive: true,
    isHidden: true,
    createdAt: '2026-10-01'
  };

  const getCurrentUser = () => (activeRole === 'maintenance' ? maintenanceUser : adminUser);
  const upcomingHearingDateIso = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

  const dashboardPayload = {
    stats: {
      openCases: 3,
      closedCases: 2,
      pendingCases: 1,
      totalClients: 5,
      upcomingHearingsCount: 2,
      overdueTasksCount: 1,
      totalDocuments: 8,
      activePoasCount: 3,
      pendingAdminWorksCount: 3
    },
    upcomingHearings: [
      {
        id: 'hr_2',
        caseId: 'case_1',
        caseNumber: 'CASE-2026-101',
        caseTitle: 'مطالبة مالية',
        court: 'المحكمة التجارية',
        sessionDateTime: `${upcomingHearingDateIso}T09:30`,
        outcome: 'مجدولة',
        nextSessionDate: '',
        notes: '',
        createdAt: '2026-12-01'
      }
    ],
    overdueTasks: [
      {
        id: 'tsk_1',
        title: 'تدقيق فواتير التوريد',
        assigneeId: 'usr_1',
        assigneeName: 'المستشار محمود أحمد الجعيص',
        dueDate: '2026-12-01',
        priority: 'high',
        status: 'todo',
        caseId: 'case_1',
        caseNumber: 'CASE-2026-101',
        caseTitle: 'مطالبة مالية',
        notes: '',
        createdAt: '2026-11-20',
        isOverdue: true
      }
    ],
    recentDocuments: [
      {
        id: 'doc_1',
        title: 'عقد توريد رسمي',
        fileName: 'contract_demo.pdf',
        fileType: 'PDF',
        fileSizeBytes: 120000,
        docCategory: 'عقد واتفاقية',
        caseId: 'case_1',
        caseNumber: 'CASE-2026-101',
        caseTitle: 'مطالبة مالية',
        clientId: 'cli_1',
        clientName: 'شركة المدار',
        folderId: 'fld_1',
        folderTitle: 'ملف المدار',
        folderCode: 'ARC-01',
        drawerId: 'drw_1',
        drawerName: 'درج 1',
        cabinetName: 'خزانة أ',
        addedAt: '2026-12-03',
        uploadedBy: 'أ. سلمى الحربي',
        demoSummary: 'ملخص',
        isDemoOnly: false
      }
    ],
    activeCases: []
  };

  const hierarchyPayload = {
    cabinets: [
      {
        id: 'cab_1',
        code: 'CAB-A',
        name: 'خزانة القضايا التجارية',
        location: 'غرفة الأرشيف',
        description: '',
        createdAt: '2026-10-01',
        drawersCount: 1,
        foldersCount: 1
      }
    ],
    drawers: [
      {
        id: 'drw_1',
        cabinetId: 'cab_1',
        cabinetName: 'خزانة القضايا التجارية',
        cabinetCode: 'CAB-A',
        code: 'DRW-A1',
        name: 'درج القضايا النشطة',
        capacity: 50,
        description: '',
        createdAt: '2026-10-01',
        foldersCount: 1,
        documentsCount: 1
      }
    ],
    folders: [
      {
        id: 'fld_1',
        drawerId: 'drw_1',
        drawerName: 'درج القضايا النشطة',
        cabinetId: 'cab_1',
        cabinetName: 'خزانة القضايا التجارية',
        folderCode: 'ARC-2026-001',
        title: 'ملف مطالبة شركة المدار',
        clientId: 'cli_1',
        clientName: 'شركة المدار',
        caseId: 'case_1',
        caseNumber: 'CASE-2026-101',
        caseTitle: 'مطالبة مالية',
        notes: '',
        createdAt: '2026-10-01',
        documentsCount: 1
      }
    ]
  };

  const urgentDeadlineIso = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

  const casesPayload = [
    {
      id: 'case_1',
      paperFileNumber: '1',
      caseNumber: 'CASE-2026-101',
      title: 'مطالبة مالية',
      clientId: 'cli_1',
      clientName: 'شركة المدار',
      caseType: 'تجاري',
      litigationDegree: 'ابتدائي',
      court: 'المحكمة التجارية',
      circuit: 'الدائرة التجارية الثالثة',
      opponent: 'شركة التقنية',
      assignedLawyerId: 'usr_1',
      assignedLawyerName: 'المستشار محمود أحمد الجعيص',
      status: 'open',
      openedAt: '2026-11-01',
      nextHearingDate: upcomingHearingDateIso,
      judgmentDate: '2026-11-28',
      appealDeadline: urgentDeadlineIso,
      physicalArchiveLocation: 'خزانة أ / رف 1 / درج 1',
      notes: '',
      updatedAt: '2026-12-01',
      documentsCount: 2,
      electronicFolderCodes: 'ARC-2026-001'
    }
  ];

  const poaPayload = [
    {
      id: 'poa_1',
      paperFileNumber: '1',
      poaNumber: '1452/أ لسنة 2026',
      poaType: 'توكيل رسمي عام قضايا',
      clientId: 'cli_1',
      clientName: 'شركة المدار',
      attorneyName: 'المستشار محمود أحمد الجعيص',
      notaryOffice: 'مكتب توثيق جنوب القاهرة',
      issueDate: '2026-11-01',
      expiryDate: '',
      status: 'active',
      caseId: 'case_1',
      caseNumber: 'CASE-2026-101',
      caseTitle: 'مطالبة مالية',
      physicalArchiveLocation: 'خزانة ج / رف 1 / درج 1',
      electronicDocRef: 'poa_1452.pdf',
      notes: '',
      createdAt: '2026-11-01'
    }
  ];

  const adminWorksPayload = [
    {
      id: 'adm_1',
      paperFileNumber: '1',
      workNumber: 'ADM-2026-001',
      title: 'إعلان صحيفة الدعوى بقلم المحضرين',
      workType: 'إعلانات ومحضرين',
      authority: 'قلم محضري المحكمة التجارية',
      assignedTo: 'أ. فيصل الدوسري',
      clientId: 'cli_1',
      clientName: 'شركة المدار',
      caseId: 'case_1',
      caseNumber: 'CASE-2026-101',
      caseTitle: 'مطالبة مالية',
      workDate: '2026-12-01',
      dueDate: '2026-12-05',
      status: 'in_progress',
      physicalArchiveLocation: 'خزانة د / رف 1 / درج 1',
      electronicDocRef: 'adm_001.pdf',
      notes: '',
      createdAt: '2026-12-01'
    }
  ];

  const accountsPayload = {
    summary: {
      totalFeesAgreed: 45000,
      totalCollected: 25000,
      remainingFees: 20000,
      totalCaseExpenses: 2800,
      totalOfficeExpenses: 3400,
      totalExpenses: 6200,
      netBalance: 18800
    },
    entries: [
      {
        id: 'acc_1',
        entryNumber: 'ACC-2026-001',
        entryType: 'fee_agreement',
        title: 'اتفاق أتعاب شركة المدار',
        amount: 45000,
        entryDate: '2026-11-01',
        paymentMethod: 'تحويل بنكي',
        clientId: 'cli_1',
        clientName: 'شركة المدار',
        caseId: 'case_1',
        caseNumber: 'CASE-2026-101',
        caseTitle: 'مطالبة مالية',
        notes: '',
        createdAt: '2026-11-01'
      }
    ]
  };

  let customTermsState = {
    caseTypes: ['تجاري', 'اقتصادي', 'مدني', 'تعويضات', 'عمالي', 'عقاري', 'جنح', 'جنح جزئي', 'جنح مستأنف', 'جنايات', 'جزئي', 'إداري', 'أحوال شخصية - أسرة', 'أحوال شخصية - حبس'],
    litigationDegrees: ['جزئي', 'كلي', 'ابتدائي', 'مستأنف عادي', 'مستأنف مستعجل', 'استئناف', 'نقض', 'إداري'],
    appealDaysByDegree: { جزئي: 40, كلي: 40, ابتدائي: 40, استئناف: 60, إداري: 60, نقض: 0 } as Record<string, number>,
    poaTypes: ['توكيل رسمي عام قضايا'],
    adminWorkTypes: ['مأمورية محكمة'],
    docCategories: ['عقد واتفاقية'],
    paymentMethods: ['نقدي'],
    items: [
      { id: 't1', category: 'case_types', label: 'تجاري', appealDays: null, sortOrder: 1, isSystem: true, createdAt: '2026-12-01' },
      { id: 't2', category: 'litigation_degrees', label: 'جزئي', appealDays: 40, sortOrder: 1, isSystem: true, createdAt: '2026-12-01' }
    ]
  };

  let savedBackupsState: Array<{ filename: string; sizeBytes: number; createdAt: string; kind: 'auto' | 'manual' }> = [
    { filename: 'sanad_auto_2026-12-13.sqlite', sizeBytes: 65536, createdAt: '2026-12-13T10:00:00Z', kind: 'auto' }
  ];

  const makeLicensePayload = () => ({
    valid: isLicensed,
    reason: isLicensed ? 'valid' : 'unlicensed',
    machineId: 'ABCD-1234-EFGH-5678',
    expiresAt: isLicensed ? activeExpiresAt : null,
    plan: isLicensed ? activePlan : null,
    daysRemaining: isLicensed ? (activePlan === 'TRIAL' ? 7 : 365) : null
  });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);

    if (url.startsWith('/api/branding')) {
      return new Response(JSON.stringify(brandingPayload), { status: 200 });
    }
    if (url.startsWith('/api/settings/theme') && init?.method === 'PUT') {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      brandingPayload = { ...brandingPayload, themeId: body.themeId || 'classic-navy', updatedAt: '2026-12-21' };
      return new Response(JSON.stringify(brandingPayload), { status: 200 });
    }
    if (url.startsWith('/api/reports/overview')) {
      return new Response(
        JSON.stringify({
          generatedAt: '2026-12-21T00:00:00Z',
          stats: {
            totalClients: 1,
            totalCases: 1,
            openCases: 1,
            pendingCases: 0,
            closedCases: 0,
            totalPoas: 1,
            totalAdminWorks: 1,
            totalDocuments: 2,
            totalFeesAgreed: 50000,
            totalCollected: 25000,
            remainingFees: 25000
          },
          clients: [
            {
              id: 'cli_1',
              name: 'شركة المدار',
              fileNumber: 'CL-2026-001',
              phone: '01012345678',
              email: 'madar@demo.local',
              address: 'القاهرة',
              notes: '',
              createdAt: '2026-10-01',
              casesCount: 1,
              documentsCount: 2,
              poasCount: 1,
              totalFeesAgreed: 50000,
              totalCollected: 25000,
              remainingFees: 25000
            }
          ],
          cases: casesPayload
        }),
        { status: 200 }
      );
    }
    const clientReportMatch = url.match(/^\/api\/clients\/([^/]+)\/report/);
    if (clientReportMatch) {
      return new Response(
        JSON.stringify({
          client: {
            id: 'cli_1',
            name: 'شركة المدار',
            fileNumber: 'CL-2026-001',
            phone: '01012345678',
            email: 'madar@demo.local',
            address: 'القاهرة',
            notes: 'عميل مهم',
            createdAt: '2026-10-01',
            casesCount: 1,
            documentsCount: 2
          },
          cases: casesPayload,
          hearings: dashboardPayload.upcomingHearings,
          poas: poaPayload,
          adminWorks: adminWorksPayload,
          accountEntries: accountsPayload.entries,
          accountsSummary: accountsPayload.summary,
          documents: dashboardPayload.recentDocuments,
          generatedAt: '2026-12-21T00:00:00Z'
        }),
        { status: 200 }
      );
    }
    if (url.startsWith('/api/settings/branding') && init?.method === 'PUT') {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      isConfigured = true;
      brandingPayload = { ...brandingPayload, ...body, isConfigured: true, updatedAt: '2026-12-04' };
      return new Response(JSON.stringify(brandingPayload), { status: 200 });
    }
    if (url.startsWith('/api/setup') && init?.method === 'POST') {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      isConfigured = true;
      brandingPayload = {
        ...brandingPayload,
        officeName: body.officeName,
        counselorName: body.counselorName,
        subtitle: body.subtitle ?? brandingPayload.subtitle,
        logoDataUrl: body.logoDataUrl ?? '',
        address: body.address ?? '',
        phone: body.phone ?? '',
        isConfigured: true,
        updatedAt: '2026-12-05'
      };
      adminUser = {
        ...adminUser,
        username: body.adminUsername,
        fullName: body.adminFullName || body.counselorName
      };
      mockUsersState = [adminUser];
      isAuthenticated = true;
      return new Response(
        JSON.stringify({ ok: true, branding: brandingPayload, user: adminUser, token: 'setup-token' }),
        { status: 200 }
      );
    }
    if (url.startsWith('/api/license/status')) {
      return new Response(JSON.stringify(makeLicensePayload()), { status: 200 });
    }
    if (url.startsWith('/api/license/activate')) {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (typeof body.serialKey === 'string' && body.serialKey.startsWith('ELG1.')) {
        isLicensed = true;
        return new Response(JSON.stringify(makeLicensePayload()), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'مفتاح الترخيص غير صالح' }), { status: 400 });
    }
    if (url.startsWith('/api/license/revoke')) {
      isLicensed = false;
      return new Response(JSON.stringify(makeLicensePayload()), { status: 200 });
    }
    if (url.startsWith('/api/terms')) {
      return new Response(JSON.stringify(customTermsState), { status: 200 });
    }
    if (url === '/api/maintenance/terms' && init?.method === 'POST') {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const newItem = {
        id: `t_${customTermsState.items.length + 1}`,
        category: body.category,
        label: body.label,
        appealDays: body.appealDays ?? null,
        sortOrder: customTermsState.items.length + 1,
        isSystem: false,
        createdAt: '2026-12-13'
      };
      customTermsState = {
        ...customTermsState,
        caseTypes: body.category === 'case_types' ? [...customTermsState.caseTypes, body.label] : customTermsState.caseTypes,
        items: [...customTermsState.items, newItem]
      };
      return new Response(JSON.stringify(newItem), { status: 201 });
    }
    if (url.startsWith('/api/system/backups') && (!init?.method || init.method === 'GET')) {
      return new Response(JSON.stringify({ directory: 'D:\\Lawer\\data\\backups', items: savedBackupsState }), { status: 200 });
    }
    if (url === '/api/system/backups' && init?.method === 'POST') {
      const created = { filename: 'sanad_manual_2026-12-13_15-00-00.sqlite', sizeBytes: 65536, createdAt: '2026-12-13T15:00:00Z', kind: 'manual' as const };
      savedBackupsState = [created, ...savedBackupsState];
      return new Response(JSON.stringify({ ok: true, message: 'تم حفظ نسخة احتياطية فورية', created, items: savedBackupsState }), { status: 201 });
    }
    if (url.startsWith('/api/maintenance/db-health')) {
      return new Response(
        JSON.stringify({
          integrityOk: true,
          integrityMessage: 'ok',
          foreignKeyViolations: 0,
          dbSizeBytes: 65536,
          sqliteVersion: '3.46.0',
          tableCounts: { cases: 6, clients: 5, hearings: 6 },
          checkedAt: '2026-12-04T00:00:00Z'
        }),
        { status: 200 }
      );
    }
    if (url.startsWith('/api/auth/me')) {
      return new Response(
        JSON.stringify({ authenticated: isAuthenticated, user: isAuthenticated ? getCurrentUser() : null }),
        { status: 200 }
      );
    }
    if (url.startsWith('/api/auth/login')) {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (body.username === 'admin' && body.password === 'REMOVED_COMPROMISED_SECRET') {
        activeRole = 'admin';
        isAuthenticated = true;
        return new Response(
          JSON.stringify({ authenticated: true, user: adminUser, token: 'mock-token' }),
          { status: 200 }
        );
      }
      if (body.username === 'sysmaint' && body.password === 'REMOVED_COMPROMISED_SECRET') {
        activeRole = 'maintenance';
        isAuthenticated = true;
        return new Response(
          JSON.stringify({ authenticated: true, user: maintenanceUser, token: 'maint-token' }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }), { status: 401 });
    }
    if (url.startsWith('/api/auth/logout')) {
      isAuthenticated = false;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (url.startsWith('/api/hearings')) {
      return new Response(JSON.stringify(dashboardPayload.upcomingHearings), { status: 200 });
    }
    if (url.startsWith('/api/cases/next-paper-number')) {
      return new Response(JSON.stringify({ nextNumber: '7' }), { status: 200 });
    }
    if (url.startsWith('/api/poa/next-paper-number')) {
      return new Response(JSON.stringify({ nextNumber: '5' }), { status: 200 });
    }
    if (url.startsWith('/api/admin-works/next-paper-number')) {
      return new Response(JSON.stringify({ nextNumber: '5' }), { status: 200 });
    }
    if (url.startsWith('/api/dashboard')) {
      return new Response(JSON.stringify(dashboardPayload), { status: 200 });
    }
    if (url.startsWith('/api/cases/case_1')) {
      return new Response(
        JSON.stringify({
          legalCase: casesPayload[0],
          client: {
            id: 'cli_1',
            name: 'شركة المدار',
            fileNumber: 'CL-2026-001',
            phone: '01012345678',
            email: '',
            address: 'القاهرة',
            notes: '',
            createdAt: '2026-10-01'
          },
          timeline: [
            {
              id: 'tl_1',
              caseId: 'case_1',
              eventType: 'opened',
              title: 'فتح ملف القضية',
              description: 'تم إيداع صحيفة الدعوى',
              authorName: 'أ. طارق',
              eventDate: '2026-10-01T10:00'
            }
          ],
          hearings: dashboardPayload.upcomingHearings,
          tasks: dashboardPayload.overdueTasks,
          documents: dashboardPayload.recentDocuments,
          folders: []
        }),
        { status: 200 }
      );
    }
    if (url.startsWith('/api/clients')) {
      return new Response(
        JSON.stringify([
          {
            id: 'cli_1',
            name: 'شركة المدار',
            fileNumber: 'CL-2026-001',
            phone: '01012345678',
            email: 'madar@demo.local',
            address: 'القاهرة',
            notes: 'عميل مهم',
            createdAt: '2026-10-01',
            casesCount: 1,
            documentsCount: 2
          }
        ]),
        { status: 200 }
      );
    }
    if (url.startsWith('/api/cases')) {
      return new Response(JSON.stringify(casesPayload), { status: 200 });
    }
    if (url.startsWith('/api/poa')) {
      return new Response(JSON.stringify(poaPayload), { status: 200 });
    }
    if (url.startsWith('/api/admin-works')) {
      return new Response(JSON.stringify(adminWorksPayload), { status: 200 });
    }
    if (url.startsWith('/api/accounts')) {
      return new Response(JSON.stringify(accountsPayload), { status: 200 });
    }
    if (url.startsWith('/api/archive/hierarchy')) {
      return new Response(JSON.stringify(hierarchyPayload), { status: 200 });
    }
    if (url.startsWith('/api/documents')) {
      return new Response(JSON.stringify(dashboardPayload.recentDocuments), { status: 200 });
    }
    const maintToggleMatch = url.match(/^\/api\/maintenance\/users\/([^/]+)\/toggle-active$/);
    if (maintToggleMatch && init?.method === 'POST') {
      const targetId = decodeURIComponent(maintToggleMatch[1]);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      mockUsersState = mockUsersState.map((u) =>
        u.id === targetId ? { ...u, isActive: Boolean(body.isActive) } : u
      );
      const updated = mockUsersState.find((u) => u.id === targetId) ?? adminUser;
      return new Response(JSON.stringify(updated), { status: 200 });
    }
    if (url === '/api/system/clear-demo' && init?.method === 'POST') {
      return new Response(
        JSON.stringify({ ok: true, message: 'تم تفريغ البيانات وتصفير العداد ليبدأ التسلسل من (1) بنجاح' }),
        { status: 200 }
      );
    }
    const userItemMatch = url.match(/^\/api\/users\/([^/]+)$/);
    if (userItemMatch && init?.method === 'DELETE') {
      const targetId = decodeURIComponent(userItemMatch[1]);
      mockUsersState = mockUsersState.filter((u) => u.id !== targetId);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (url.startsWith('/api/users')) {
      return new Response(JSON.stringify(mockUsersState), { status: 200 });
    }
    if (url.startsWith('/api/system/backup')) {
      return new Response(new Uint8Array([83, 81, 76, 105, 116, 101]), {
        status: 200,
        headers: {
          'Content-Type': 'application/x-sqlite3',
          'Content-Disposition': 'attachment; filename="law_office_backup_test.sqlite"'
        }
      });
    }
    if (url.startsWith('/api/search')) {
      return new Response(
        JSON.stringify({
          query: 'المدار',
          clients: [{ id: 'cli_1', name: 'شركة المدار', fileNumber: 'CL-2026-001' }],
          cases: [],
          documents: [],
          poas: [],
          adminWorks: []
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify([]), { status: 200 });
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Arabic RTL Law Office Production UI', () => {
  it('blocks access with mandatory login screen when unauthenticated and logs in cleanly', async () => {
    window.history.pushState({}, '', '/cases');
    mockFetchHandlers({ authenticated: false });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/بوابة تسجيل الدخول الآمنة/i)).toBeInTheDocument();
    });
    expect(screen.queryByText('بيان القضايا')).not.toBeInTheDocument();
    expect(screen.queryByText(/بيئة نموذج أولي محلي/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('أدخل اسم المستخدم'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('أدخل كلمة المرور'), { target: { value: 'REMOVED_COMPROMISED_SECRET' } });
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الدخول' }));

    await waitFor(() => {
      expect(screen.getByText('بيان وإدارة القضايا')).toBeInTheDocument();
    });
  });

  it('renders home switchboard without demo yellow banner and navigates to overview dashboard', async () => {
    mockFetchHandlers({ authenticated: true });
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getAllByRole('heading', { name: 'مكتب المحاماة والاستشارات القانونية' }).length
      ).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByText(/بيئة نموذج أولي محلي/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'شعار الميزان' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('img', { name: 'سند سيستم | Sanad System' })).toBeInTheDocument();
    expect(screen.getByText(/تصميم وبرمجة: م\. عبدالله علي محمد/)).toBeInTheDocument();
    expect(screen.getByTestId('live-date')).toBeInTheDocument();
    expect(screen.getByTestId('live-time')).toBeInTheDocument();

    for (const label of ['بيان القضايا', 'أعمال إدارية', 'بيانات التوكيلات', 'بيانات العملاء', 'الحسابات']) {
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    }

    fireEvent.click(screen.getByRole('button', { name: 'لوحة المتابعة والإحصائيات' }));
    await waitFor(() => {
      expect(screen.getByText('لوحة التحكم العامة')).toBeInTheDocument();
    });
    expect(screen.getByText('القضايا المفتوحة')).toBeInTheDocument();
    expect(screen.getByText('تدقيق فواتير التوريد')).toBeInTheDocument();
  });

  it('shows bold paper file number and physical location in first column of Quick Search and Cases modal', async () => {
    mockFetchHandlers({ authenticated: true });
    render(<App />);

    await waitFor(() => expect(screen.getByRole('button', { name: /بحث قضايا/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /بحث قضايا/i }));

    await waitFor(() => {
      expect(screen.getByText('شاشة البحث السريع المتخصص')).toBeInTheDocument();
      expect(screen.getByText('رقم الفايل ومكان الحفظ')).toBeInTheDocument();
    });

    expect(screen.getByText('فايل 1')).toBeInTheDocument();
    expect(screen.getByText('خزانة أ / رف 1 / درج 1')).toBeInTheDocument();
    expect(screen.getByText('الدائرة التجارية الثالثة')).toBeInTheDocument();
    expect(screen.getByText(/2 مستند إلكتروني/)).toBeInTheDocument();

    // Open Cases screen and verify auto-generated paperFileNumber in modal
    fireEvent.click(screen.getByRole('button', { name: 'بيان القضايا' }));
    await waitFor(() => {
      expect(screen.getByText('بيان وإدارة القضايا')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /قضية جديدة/i }));
    await waitFor(() => {
      const paperInput = screen.getByPlaceholderText('1') as HTMLInputElement;
      expect(paperInput.value).toBe('7');
      expect(screen.getByPlaceholderText('مثال: رف أ-1 / درج 2 / صندوق 105')).toBeInTheDocument();
    });
  });

  it('renders POA, Admin Works, and Accounts with first-column paper file badges', async () => {
    mockFetchHandlers({ authenticated: true });
    render(<App />);

    await waitFor(() => expect(screen.getAllByText('بيانات التوكيلات').length).toBeGreaterThanOrEqual(1));
    fireEvent.click(screen.getAllByText('بيانات التوكيلات')[0]);
    await waitFor(() => {
      expect(screen.getByText('1452/أ لسنة 2026')).toBeInTheDocument();
      expect(screen.getByText('فايل 1')).toBeInTheDocument();
      expect(screen.getByText('خزانة ج / رف 1 / درج 1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('أعمال إدارية')[0]);
    await waitFor(() => {
      expect(screen.getByText('الأعمال الإدارية والمأموريات')).toBeInTheDocument();
      expect(screen.getByText('ADM-2026-001')).toBeInTheDocument();
      expect(screen.getByText('خزانة د / رف 1 / درج 1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('الحسابات')[0]);
    await waitFor(() => {
      expect(screen.getByText('الحسابات والأتعاب والمصروفات')).toBeInTheDocument();
      expect(screen.getByText('ACC-2026-001')).toBeInTheDocument();
    });
  });

  it('validates required client fields in the add modal before submitting', async () => {
    const fetchMock = mockFetchHandlers({ authenticated: true });
    render(<App />);

    await waitFor(() => expect(screen.getAllByText('بيانات العملاء').length).toBeGreaterThanOrEqual(1));
    fireEvent.click(screen.getAllByText('بيانات العملاء')[0]);

    await waitFor(() => expect(screen.getByText('إضافة عميل جديد')).toBeInTheDocument());
    fireEvent.click(screen.getByText('إضافة عميل جديد'));
    fireEvent.click(screen.getByRole('button', { name: 'إضافة العميل' }));

    await waitFor(() => {
      expect(screen.getByText('اسم العميل مطلوب')).toBeInTheDocument();
      expect(screen.getByText('رقم الهاتف مطلوب')).toBeInTheDocument();
    });

    const postCalls = fetchMock.mock.calls.filter(([, init]) => init && init.method === 'POST');
    expect(postCalls.length).toBe(0);
  });

  it('triggers global search and navigates to Archive Cabinets & Documents', async () => {
    mockFetchHandlers({ authenticated: true });
    render(<App />);

    await waitFor(() => expect(screen.getByLabelText('بحث عام سريع')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('بحث عام سريع'), { target: { value: 'المدار' } });

    await waitFor(() => {
      expect(screen.getByText('شركة المدار')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('الخزائن والأدراج'));
    await waitFor(() => {
      expect(screen.getByText('خزانة القضايا التجارية')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('أرشيف المستندات'));
    await waitFor(() => {
      expect(screen.getByText('أرشيف المستندات الرقمي')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /إضافة مستند للأرشيف/i }));
    await waitFor(() => {
      expect(screen.getByText('توليد رقم ملف سريع')).toBeInTheDocument();
    });
  });

  it('renders Settings page with password change, backup download, and clear-demo reset-counters button', async () => {
    const fetchMock = mockFetchHandlers({ authenticated: true });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-backup'),
      revokeObjectURL: vi.fn()
    });
    render(<App />);

    await waitFor(() => expect(screen.getByText('الإعدادات والمستخدمون')).toBeInTheDocument());
    fireEvent.click(screen.getByText('الإعدادات والمستخدمون'));

    await waitFor(() => {
      expect(screen.getByText('بيانات حسابي وتغيير كلمة المرور')).toBeInTheDocument();
      expect(screen.getAllByText('تحميل نسخة احتياطية (Backup)').length).toBeGreaterThanOrEqual(1);
    });
    // Data clearing button MUST NOT appear for regular office admin or employees
    expect(screen.queryByText(/تفريغ البيانات التجريبية وتصفير العداد/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /تفريغ بيانات الأعمال/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /تحميل نسخة احتياطية \(Backup\)/i })[0]);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/system/backup', expect.objectContaining({ method: 'GET' }));
    });
    // Regular admin must never see hidden maintenance navigation item
    expect(screen.queryByText('لوحة الصيانة والترخيص')).not.toBeInTheDocument();
  });

  it('shows Activation screen with Machine ID when unlicensed, activates via Serial Key, and supports Maintenance login', async () => {
    mockFetchHandlers({ authenticated: false, licensed: false });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('تفعيل رخصة التشغيل التجاري')).toBeInTheDocument();
      expect(screen.getByTestId('machine-id-code')).toHaveTextContent('ABCD-1234-EFGH-5678');
    });

    // Test maintenance login path from Activation screen while still unlicensed
    fireEvent.click(screen.getByRole('button', { name: 'دخول مهندس الصيانة والدعم الفني' }));
    fireEvent.change(screen.getByLabelText('اسم مستخدم الصيانة'), { target: { value: 'sysmaint' } });
    fireEvent.change(screen.getByLabelText('كلمة مرور الصيانة'), { target: { value: 'REMOVED_COMPROMISED_SECRET' } });
    fireEvent.click(screen.getByRole('button', { name: 'فتح لوحة الصيانة' }));

    await waitFor(() => {
      expect(screen.getByText('لوحة مهندس الصيانة والدعم الفني (حساب مخفي)')).toBeInTheDocument();
      expect(screen.getByText(/سلامة القاعدة: سليمة 100%/)).toBeInTheDocument();
    });

    // Maintenance admin updates White-Label office branding
    const officeNameInput = screen.getByLabelText(/اسم المكتب الكامل/);
    fireEvent.change(officeNameInput, { target: { value: 'مكتب السلام للمحاماة والتحكيم' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ هوية المكتب' }));

    await waitFor(() => {
      expect(screen.getAllByText('مكتب السلام للمحاماة والتحكيم').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('activates system directly from Activation screen and shows litigation degree, appeal alerts, and Print Hearing Roll on /cases', async () => {
    const printSpy = vi.fn();
    vi.stubGlobal('print', printSpy);

    mockFetchHandlers({ authenticated: true, licensed: false });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('machine-id-code')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('مفتاح الترخيص (Serial Key)'), {
      target: { value: 'ELG1.mockpayload.mocksig' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل النظام' }));

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'بيان القضايا' }).length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'بيان القضايا' })[0]);

    await waitFor(() => {
      expect(screen.getByText('بيان وإدارة القضايا')).toBeInTheDocument();
      expect(screen.getByText(/تنبيهات مواعيد الطعن القانونية/)).toBeInTheDocument();
      expect(screen.getByLabelText('درجة التقاضي')).toBeInTheDocument();
      for (const expectedType of ['اقتصادي', 'تعويضات', 'جنح', 'جنح جزئي', 'جنح مستأنف', 'جنايات', 'أحوال شخصية - أسرة', 'أحوال شخصية - حبس', 'مستأنف عادي', 'مستأنف مستعجل']) {
        expect(screen.getAllByRole('option', { name: expectedType }).length).toBeGreaterThanOrEqual(1);
      }
      expect(screen.getAllByRole('option', { name: 'جزئي' }).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole('option', { name: 'كلي' })).toBeInTheDocument();
    });

    // Open Print Hearing Roll modal and click Print
    fireEvent.click(screen.getByRole('button', { name: /طباعة رول الجلسات/i }));
    await waitFor(() => {
      expect(screen.getByText('رول الجلسات الرسمي')).toBeInTheDocument();
      expect(screen.getByText('معاينة وطباعة رول الجلسات')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /طباعة الرول الآن/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('displays PRO and TRIAL license plan badges with expiry date and upgrade contact banner in header', async () => {
    mockFetchHandlers({ authenticated: true, licensed: true, plan: 'PRO', expiresAt: '2027-12-31' });
    render(<App />);

    await waitFor(() => {
      const badge = screen.getByTestId('license-plan-badge');
      expect(badge).toHaveTextContent('PRO');
      expect(badge).toHaveTextContent('2027-12-31');
    });

    cleanup();

    mockFetchHandlers({ authenticated: true, licensed: true, plan: 'TRIAL', expiresAt: '2026-12-12' });
    render(<App />);

    await waitFor(() => {
      const badge = screen.getByTestId('license-plan-badge');
      expect(badge).toHaveTextContent('TRIAL');
      expect(badge).toHaveTextContent('2026-12-12');
      expect(screen.getAllByText(/01030318154/).length).toBeGreaterThanOrEqual(2);
    });
  });

  it('runs complete First-Time Office Setup Wizard after Serial Activation and shows Sanad System About modal & fixed footer', async () => {
    mockFetchHandlers({ authenticated: false, licensed: false, configured: false });
    render(<App />);

    // 1. Activation screen shows Sanad System logo & developer credit
    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'سند سيستم | Sanad System' })).toBeInTheDocument();
      expect(screen.getByText(/تفعيل رخصة التشغيل التجاري/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('مفتاح الترخيص (Serial Key)'), {
      target: { value: 'ELG1.mock.sig' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل النظام' }));

    // 2. First-Time Office Setup Wizard appears automatically once licensed
    await waitFor(() => {
      expect(screen.getByText('معالج الإعداد الأولي للمكتب الجديد')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('اسم المكتب الكامل *'), {
      target: { value: 'مكتب المستقبل للمحاماة والتحكيم' }
    });
    fireEvent.change(screen.getByLabelText('اسم المستشار / المدير المسؤول *'), {
      target: { value: 'المستشار أحمد طارق' }
    });
    fireEvent.change(screen.getByLabelText('عنوان المكتب'), {
      target: { value: 'الجيزة — المهندسين' }
    });
    fireEvent.change(screen.getByLabelText('أرقام الهواتف'), {
      target: { value: '01012345678' }
    });
    fireEvent.change(screen.getByLabelText('اسم المستخدم للمدير *'), {
      target: { value: 'ahmed_admin' }
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور *'), {
      target: { value: 'Strong@2026' }
    });
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور *'), {
      target: { value: 'Strong@2026' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الإعدادات وبدء استخدام سند سيستم' }));

    // 3. Home switchboard now shows the configured office name + persistent Sanad System footer
    await waitFor(() => {
      expect(
        screen.getAllByRole('heading', { name: 'مكتب المستقبل للمحاماة والتحكيم' }).length
      ).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/تصميم وبرمجة: م\. عبدالله علي محمد/)).toBeInTheDocument();
    });

    // 4. About modal displays Sanad System details & developer contact
    fireEvent.click(screen.getAllByRole('button', { name: 'حول البرنامج' })[0]);
    await waitFor(() => {
      expect(screen.getByText(/سند سيستم \(Sanad System\) - لإدارة مكاتب المحاماة والأرشفة الإلكترونية/)).toBeInTheDocument();
      expect(screen.getAllByText(/مكتب المستقبل للمحاماة والتحكيم/).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('lets maintenance engineer add custom terms and view zero-data factory reset in /maintenance', async () => {
    window.history.pushState({}, '', '/maintenance');
    mockFetchHandlers({ authenticated: true, licensed: true, configured: true, role: 'maintenance' });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('إدارة المصطلحات والقوائم المخصصة (مهندس البرمجة)')).toBeInTheDocument();
      expect(screen.getByText('تصفير النظام للتسليم لعميل جديد (صفر بيانات)')).toBeInTheDocument();
      expect(screen.getByText('sanad_auto_2026-12-13.sqlite')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'إنشاء نسخة فورية الآن' }));
    await waitFor(() => {
      expect(screen.getByText('sanad_manual_2026-12-13_15-00-00.sqlite')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/إضافة عنصر جديد إلى/), {
      target: { value: 'تحكيم هندسي مخصص' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للقائمة' }));

    await waitFor(() => {
      expect(screen.getByText(/تمت إضافة "تحكيم هندسي مخصص"/)).toBeInTheDocument();
      expect(screen.getByText('تحكيم هندسي مخصص')).toBeInTheDocument();
    });

    // Maintenance engineer can suspend, reactivate, and delete users + clear business data
    const suspendBtn = screen.getByRole('button', { name: 'إيقاف حساب المستشار القانوني للمكتب' });
    fireEvent.click(suspendBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'تفعيل حساب المستشار القانوني للمكتب' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'تفعيل حساب المستشار القانوني للمكتب' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'إيقاف حساب المستشار القانوني للمكتب' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'تفريغ بيانات الأعمال وتصفير العداد' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'نعم، تفريغ البيانات وتصفير العداد' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'نعم، تفريغ البيانات وتصفير العداد' }));
    await waitFor(() => {
      expect(screen.getByText(/تم تفريغ البيانات وتصفير العداد ليبدأ التسلسل من \(1\) بنجاح/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'حذف حساب المستشار القانوني للمكتب' }));
    await waitFor(() => {
      expect(screen.getByText(/تأكيد حذف حساب المستخدم نهائياً/)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => {
      expect(screen.getByText(/تم حذف المستخدم "المستشار القانوني للمكتب" نهائياً/)).toBeInTheDocument();
    });
  });

  it('supports printing Case Summary and Full Case from /cases and CaseDetailPage', async () => {
    const printSpy = vi.fn();
    vi.stubGlobal('print', printSpy);

    window.history.pushState({}, '', '/cases');
    mockFetchHandlers({ authenticated: true, licensed: true, configured: true, role: 'admin' });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'طباعة CASE-2026-101' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'طباعة CASE-2026-101' }));
    await waitFor(() => {
      expect(screen.getByText('معاينة وطباعة ملخص القضية')).toBeInTheDocument();
      expect(screen.getByText('ملخص آخر المستجدات والموقف الحالي')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /طباعة القضية كاملة/i }));
    await waitFor(() => {
      expect(screen.getByText('معاينة وطباعة ملف القضية الكامل')).toBeInTheDocument();
      expect(screen.getByText('ملف القضية الشامل')).toBeInTheDocument();
      expect(screen.getByText(/السجل الزمني وتطورات القضية/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /طباعة الآن/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Also verify direct buttons on CaseDetailPage (/cases/case_1)
    fireEvent.click(screen.getAllByRole('button', { name: 'إغلاق' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'تفاصيل CASE-2026-101' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'طباعة ملخص القضية' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'طباعة القضية' })).toBeInTheDocument();
    });
  });

  it('shows updated Egyptian case types and litigation degrees in /cases modal', async () => {
    window.history.pushState({}, '', '/cases');
    mockFetchHandlers({ authenticated: true, licensed: true, configured: true, role: 'admin' });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /قضية جديدة/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /قضية جديدة/i }));

    await waitFor(() => {
      expect(screen.getByText('فتح ملف قضية جديد')).toBeInTheDocument();
    });

    expect(screen.getAllByRole('option', { name: 'جنح جزئي' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('option', { name: 'جنح مستأنف' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('option', { name: 'جزئي' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('option', { name: 'جزائي' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('option', { name: 'مستأنف عادي' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('option', { name: 'مستأنف مستعجل' }).length).toBeGreaterThanOrEqual(1);
  });

  it('lets admin grant/revoke employee permissions in /settings and hides unauthorized controls for employees', async () => {
    let lastUserPutBody: Record<string, unknown> | null = null;
    window.history.pushState({}, '', '/settings');
    const baseAdminFetch = mockFetchHandlers({ authenticated: true, licensed: true, configured: true, role: 'admin' });
    const empUserRecord = {
      id: 'usr_emp_2',
      username: 'noura',
      fullName: 'أ. نورة المنصور',
      email: 'noura@demo.local',
      phone: '01000001102',
      role: 'lawyer',
      specialty: 'محامية استئناف',
      isActive: true,
      permissions: {
        canAdd: true,
        canEdit: false,
        canDelete: false,
        canSearch: true,
        canPrint: false,
        canDownload: false
      },
      createdAt: '2026-01-01'
    };

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/api/users' && (!init?.method || init.method === 'GET')) {
        const res = await baseAdminFetch(input, init);
        const list = (await res.json()) as Array<Record<string, unknown>>;
        return new Response(JSON.stringify([...list, empUserRecord]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (url === '/api/users/usr_emp_2' && init?.method === 'PUT' && typeof init.body === 'string') {
        lastUserPutBody = JSON.parse(init.body) as Record<string, unknown>;
        return new Response(JSON.stringify({ ...empUserRecord, ...lastUserPutBody }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return baseAdminFetch(input, init);
    });

    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByText('إعدادات المكتب والمستخدمين')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'تعديل أ. نورة المنصور' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'تعديل أ. نورة المنصور' }));

    await waitFor(() => {
      expect(screen.getByText('صلاحيات الموظف (على الكمبيوتر والموبايل)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /سحب الكل/i }));
    const printCheckbox = screen.getByRole('checkbox', { name: /طباعة/i }) as HTMLInputElement;
    expect(printCheckbox.checked).toBe(false);
    fireEvent.click(printCheckbox);
    expect(printCheckbox.checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /حفظ التعديلات/i }));

    await waitFor(() => {
      expect(lastUserPutBody).not.toBeNull();
      expect(lastUserPutBody?.permissions).toEqual({
        canAdd: false,
        canEdit: false,
        canDelete: false,
        canSearch: false,
        canPrint: true,
        canDownload: false
      });
    });

    unmount();

    // Now render as a restricted employee (all 6 permissions = false) on /cases & / & /search
    window.history.pushState({}, '', '/');
    const restrictedFetchBase = mockFetchHandlers({ authenticated: true, licensed: true, configured: true, role: 'admin' });
    const restrictedPermissions = {
      canAdd: false,
      canEdit: false,
      canDelete: false,
      canSearch: false,
      canPrint: false,
      canDownload: false
    };

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/api/auth/me') {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: 'usr_emp',
              username: 'noura',
              fullName: 'أ. نورة المنصور',
              email: 'noura@demo.local',
              role: 'lawyer',
              isActive: true,
              permissions: restrictedPermissions,
              createdAt: '2026-01-01'
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return restrictedFetchBase(input, init);
    });

    const empRender = render(<App />);

    await waitFor(() => {
      expect(screen.getAllByRole('heading', { name: 'مكتب المحاماة والاستشارات القانونية' }).length).toBeGreaterThanOrEqual(1);
    });

    // Print CSS restriction active & Search buttons hidden
    expect(document.body.classList.contains('print-restricted')).toBe(true);
    expect(screen.queryByRole('button', { name: /بحث قضايا/i })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/بحث شامل فوري/i)).not.toBeInTheDocument();

    // Navigate to Cases page: Add, Edit, Delete, Print, Search filters must be hidden
    fireEvent.click(screen.getAllByRole('button', { name: 'بيان القضايا' })[0]);
    await waitFor(() => {
      expect(screen.getByText('بيان وإدارة القضايا')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /قضية جديدة/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /طباعة رول الجلسات/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /شاشة البحث السريع/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'طباعة CASE-2026-101' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تعديل CASE-2026-101' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حذف CASE-2026-101' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('بحث بالرقم / العنوان / الخصم')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'التقارير والطباعة' })).not.toBeInTheDocument();

    empRender.unmount();
    document.body.classList.remove('print-restricted');
  });

  it('switches app color themes from topbar and prints separate client, case, and full office reports', async () => {
    const printSpy = vi.fn();
    vi.stubGlobal('print', printSpy);

    const fetchMock = mockFetchHandlers({ authenticated: true, licensed: true, configured: true, role: 'admin' });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'تغيير ألوان التطبيق' })).toBeInTheDocument();
    });

    // Switch to Obsidian Dark theme from Topbar palette
    fireEvent.click(screen.getByRole('button', { name: 'تغيير ألوان التطبيق' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /الوضع الليلي الفاخر/i }));
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('obsidian-dark');
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/settings/theme',
        expect.objectContaining({ method: 'PUT' })
      );
    });

    // Navigate to Reports Center and verify all 5 modes
    fireEvent.click(screen.getAllByRole('button', { name: 'التقارير والطباعة' })[0]);
    await waitFor(() => {
      expect(screen.getByText('مركز التقارير والطباعة')).toBeInTheDocument();
      expect(screen.getByText('التقرير الشامل لجميع العملاء والقضايا')).toBeInTheDocument();
      expect(screen.getByText('سجل كل العملاء (1)')).toBeInTheDocument();
      expect(screen.getByText('سجل كل القضايا (1)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /تقرير عميل منفصل/i }));
    await waitFor(() => {
      expect(screen.getByText('تقرير شامل لبيانات العميل')).toBeInTheDocument();
      expect(screen.getByText('عميل مهم')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /تقرير قضية منفصل/i }));
    await waitFor(() => {
      expect(screen.getByText('تقرير ملف القضية الكامل')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /طباعة التقرير الآن/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Open single client report directly from Clients page row icon
    fireEvent.click(screen.getAllByRole('button', { name: 'بيانات العملاء' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'تقرير كل العملاء' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'تقرير شركة المدار' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'تقرير شركة المدار' }));
    await waitFor(() => {
      expect(screen.getByText('تقرير شامل للعميل: شركة المدار')).toBeInTheDocument();
    });
  });

  it('opens Mobile QR modal from topbar, switches routes, and shows offline lock re-verify button', async () => {
    const baseFetch = mockFetchHandlers({ authenticated: true, licensed: true, configured: true, role: 'admin' });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/api/system/access-info') {
        return new Response(
          JSON.stringify({
            lanUrl: 'http://192.168.1.50:3001',
            localUrl: 'http://127.0.0.1:3001',
            tunnelUrl: 'https://sanad-test.trycloudflare.com',
            activePort: 3001,
            limits: { maxUsers: 5, maxDesktopDevices: 2, maxMobileDevices: 1, maxOfflineDays: 3 },
            usage: { activeUsers: 2, activeDesktopSessions: 1, activeMobileSessions: 0 }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/sessions') {
        return new Response(
          JSON.stringify({
            items: [],
            limits: { maxUsers: 5, maxDesktopDevices: 2, maxMobileDevices: 1, maxOfflineDays: 3 },
            usage: { activeUsers: 2, activeDesktopSessions: 1, activeMobileSessions: 0 }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return baseFetch(input, init);
    });

    const firstRender = render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'الموبايل QR' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'الموبايل QR' }));
    await waitFor(() => {
      expect(screen.getByText('متابعة القضايا من الموبايل (QR Code)')).toBeInTheDocument();
      expect(screen.getByAltText('QR الرابط الأونلاين للموبايل')).toBeInTheDocument();
      expect(screen.getByAltText('QR شبكة المكتب الداخلية')).toBeInTheDocument();
      expect(screen.getByText('https://sanad-test.trycloudflare.com/cases')).toBeInTheDocument();
    });

    const qrDialog = screen.getByRole('dialog');
    fireEvent.click(within(qrDialog).getByRole('button', { name: 'سجل الجلسات' }));
    await waitFor(() => {
      expect(within(qrDialog).getByText('https://sanad-test.trycloudflare.com/hearings')).toBeInTheDocument();
    });
    firstRender.unmount();

    // Test offline_grace_exceeded lock screen & online re-verify button
    const lockedBase = mockFetchHandlers({ authenticated: true, licensed: false, configured: true, role: 'admin' });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/api/license/status') {
        return new Response(
          JSON.stringify({
            valid: false,
            reason: 'offline_grace_exceeded',
            machineId: 'TEST-1234-5678-ABCD',
            expiresAt: '2027-12-31',
            plan: 'PRO',
            daysRemaining: 300,
            onlineCheckUrl: 'https://vendor.sanad.test'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/license/check-online') {
        return new Response(
          JSON.stringify({
            synced: true,
            license: {
              valid: true,
              reason: 'valid',
              machineId: 'TEST-1234-5678-ABCD',
              expiresAt: '2027-12-31',
              plan: 'PRO',
              daysRemaining: 300
            },
            message: 'تم التحقق'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return lockedBase(input, init);
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/لتجاوز المدة المسموح بها بدون إنترنت/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'إعادة التحقق من الاشتراك عبر الإنترنت الآن' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'إعادة التحقق من الاشتراك عبر الإنترنت الآن' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'الموبايل QR' })).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'التنقل السريع للموبايل' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'تثبيت التطبيق' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'تثبيت التطبيق' }));
    await waitFor(() => {
      expect(screen.getByText('تثبيت سند سيستم كتطبيق على الموبايل')).toBeInTheDocument();
    });
  });

  it('executes Sanad Vendor Studio inline script with zero runtime errors, logs in, and switches themes live', async () => {
    const html = renderVendorStudioHtml();
    const headMatch = html.match(/<head>([\s\S]*?)<\/head>/i);
    const bodyMatch = html.match(/<body>([\s\S]*?)<\/body>/i);
    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
    expect(headMatch?.[1]).toBeTruthy();
    expect(bodyMatch?.[1]).toBeTruthy();
    expect(scriptMatch?.[1]).toBeTruthy();

    const prevHead = document.head.innerHTML;
    const prevBody = document.body.innerHTML;
    try {
      document.head.innerHTML = headMatch![1];
      document.body.innerHTML = bodyMatch![1].replace(/<script>[\s\S]*?<\/script>/i, '');

      vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url === '/api/vendor/auth/me') {
          return new Response(JSON.stringify({ authenticated: false, user: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (url === '/api/vendor/auth/login') {
          return new Response(
            JSON.stringify({
              authenticated: true,
              user: { id: 'vusr_owner', username: 'owner', fullName: 'مالك النظام' },
              token: 'tok_test'
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url === '/api/vendor/overview') {
          return new Response(
            JSON.stringify({
              stats: {
                totalSubscribers: 0,
                activeSubscribers: 0,
                trialSubscribers: 0,
                expiringSoonSubscribers: 0,
                suspendedSubscribers: 0,
                expiredSubscribers: 0,
                totalLicensesIssued: 0,
                totalRevenue: 0
              },
              lanUrl: 'http://192.168.1.10:3099',
              tunnelUrl: ''
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      });

      // Execute inline script in current window/DOM context — must not throw ReferenceError
      new Function(scriptMatch![1])();

      const userInput = document.getElementById('login-user') as HTMLInputElement;
      const passInput = document.getElementById('login-pass') as HTMLInputElement;
      const loginForm = document.getElementById('login-form') as HTMLFormElement;
      userInput.value = 'owner';
      passInput.value = 'REMOVED_COMPROMISED_SECRET';
      fireEvent.submit(loginForm);

      await waitFor(() => {
        expect(document.getElementById('app-view')?.classList.contains('hidden')).toBe(false);
        expect(document.getElementById('login-view')?.classList.contains('hidden')).toBe(true);
      });

      // Switching theme updates data-theme live on documentElement
      const themeSelect = document.getElementById('vendor-theme-select') as HTMLSelectElement;
      fireEvent.change(themeSelect, { target: { value: 'emerald-court' } });
      expect(document.documentElement.dataset.theme).toBe('emerald-court');
    } finally {
      document.head.innerHTML = prevHead;
      document.body.innerHTML = prevBody;
    }
  });
});
