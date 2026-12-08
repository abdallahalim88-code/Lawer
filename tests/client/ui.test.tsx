import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../../client/src/App';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const makeLicensePayload = () => ({
      valid: isLicensed,
      reason: isLicensed ? 'valid' : 'unlicensed',
      machineId: 'ABCD-1234-EFGH-5678',
      expiresAt: isLicensed ? activeExpiresAt : null,
      plan: isLicensed ? activePlan : null,
      daysRemaining: isLicensed ? (activePlan === 'TRIAL' ? 7 : 365) : null
    });

    if (url.startsWith('/api/branding')) {
      return new Response(JSON.stringify(brandingPayload), { status: 200 });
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
    if (url.startsWith('/api/users')) {
      return new Response(JSON.stringify([adminUser]), { status: 200 });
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
      expect(screen.getAllByText('تفريغ البيانات التجريبية وتصفير العداد').length).toBeGreaterThanOrEqual(1);
    });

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
});
