import { describe, expect, it } from 'vitest';
import {
  computeDefaultAppealDeadline,
  evaluateAppealDeadline,
  isTaskOverdue,
  validateAccountEntryInput,
  validateAdminWorkInput,
  validateCaseInput,
  validateClientInput,
  validateDemoUserInput,
  validateDocumentInput,
  validateFirstTimeSetupInput,
  validateHearingInput,
  validateLoginInput,
  validateOfficeBrandingInput,
  validatePoaInput,
  validateTaskInput
} from '../../shared/validation';

describe('Shared Arabic Validation Logic', () => {
  it('validates client required fields and formats', () => {
    const invalid = validateClientInput({
      name: ' ',
      fileNumber: '',
      phone: '123',
      email: 'not-an-email'
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.name).toBeDefined();
    expect(invalid.errors.fileNumber).toBeDefined();
    expect(invalid.errors.phone).toBeDefined();
    expect(invalid.errors.email).toBeDefined();

    const valid = validateClientInput({
      name: 'شركة المدار (تجريبي)',
      fileNumber: 'CL-2026-010',
      phone: '0551234567',
      email: 'contact@demo.local'
    });
    expect(valid.valid).toBe(true);
  });

  it('validates case required fields', () => {
    const invalid = validateCaseInput({
      caseNumber: '',
      title: '',
      clientId: '',
      caseType: 'تجاري',
      court: '',
      opponent: '',
      assignedLawyerName: '',
      status: 'open',
      openedAt: 'invalid-date'
    });
    expect(invalid.valid).toBe(false);
    expect(Object.keys(invalid.errors)).toEqual(
      expect.arrayContaining(['caseNumber', 'title', 'clientId', 'court', 'opponent', 'assignedLawyerName', 'openedAt'])
    );
  });

  it('validates hearing, document, and demo user inputs', () => {
    expect(
      validateHearingInput({
        caseId: 'case_1',
        court: 'المحكمة التجارية',
        sessionDateTime: '2026-12-15T10:00'
      }).valid
    ).toBe(true);

    expect(
      validateDocumentInput({
        title: '',
        fileName: '',
        fileType: '',
        docCategory: ''
      }).valid
    ).toBe(false);

    expect(
      validateDemoUserInput({
        username: 'archivist1',
        password: 'Password@1',
        fullName: 'أ. مستخدم تجريبي',
        email: 'user@demo.local',
        role: 'archivist'
      }, { requireCredentials: true, requirePassword: true }).valid
    ).toBe(true);

    expect(validateLoginInput({ username: '', password: '' }).valid).toBe(false);
    expect(validateLoginInput({ username: 'admin', password: 'secret' }).valid).toBe(true);
  });

  it('detects overdue tasks accurately relative to reference date', () => {
    const ref = new Date('2026-12-03T12:00:00Z');
    expect(isTaskOverdue('todo', '2026-12-01', ref)).toBe(true);
    expect(isTaskOverdue('in_progress', '2026-12-02', ref)).toBe(true);
    expect(isTaskOverdue('todo', '2026-12-03', ref)).toBe(false);
    expect(isTaskOverdue('todo', '2026-12-10', ref)).toBe(false);
    expect(isTaskOverdue('done', '2026-11-20', ref)).toBe(false);
    expect(validateTaskInput({
      title: 'مهمة',
      assigneeName: 'محامٍ',
      dueDate: '2026-12-05',
      priority: 'high',
      status: 'todo'
    }).valid).toBe(true);
  });

  it('validates Powers of Attorney, Administrative Works, and Account Entries', () => {
    expect(
      validatePoaInput({
        poaNumber: '',
        poaType: 'توكيل رسمي عام قضايا',
        clientName: '',
        attorneyName: '',
        notaryOffice: '',
        issueDate: 'bad',
        status: 'active'
      }).valid
    ).toBe(false);

    expect(
      validatePoaInput({
        poaNumber: '1234/أ',
        poaType: 'توكيل رسمي عام قضايا',
        clientName: 'عميل تجريبي',
        attorneyName: 'المستشار محمود أحمد الجعيص',
        notaryOffice: 'مكتب توثيق المعادي',
        issueDate: '2026-12-01',
        status: 'active'
      }).valid
    ).toBe(true);

    expect(
      validateAdminWorkInput({
        workNumber: 'ADM-1',
        title: 'استخراج شهادة',
        workType: 'مأمورية محكمة',
        authority: 'قلم المحضرين',
        assignedTo: 'أ. سلمى',
        workDate: '2026-12-01',
        status: 'pending'
      }).valid
    ).toBe(true);

    expect(
      validateAccountEntryInput({
        entryNumber: 'ACC-1',
        entryType: 'payment_received',
        title: 'دفعة أولى',
        amount: -10,
        entryDate: '2026-12-01'
      }).valid
    ).toBe(false);
  });

  it('computes statutory appeal deadlines and evaluates urgency alerts accurately', () => {
    expect(computeDefaultAppealDeadline('جزئي', '2026-12-01')).toBe('2027-01-10'); // +40d
    expect(computeDefaultAppealDeadline('كلي', '2026-12-01')).toBe('2027-01-10'); // +40d
    expect(computeDefaultAppealDeadline('ابتدائي', '2026-12-01')).toBe('2027-01-10'); // +40d
    expect(computeDefaultAppealDeadline('استئناف', '2026-12-01')).toBe('2027-01-30'); // +60d
    expect(computeDefaultAppealDeadline('مستأنف عادي', '2026-12-01')).toBe('2027-01-30'); // +60d
    expect(computeDefaultAppealDeadline('مستأنف مستعجل', '2026-12-01')).toBe('2026-12-16'); // +15d
    expect(computeDefaultAppealDeadline('إداري', '2026-12-01')).toBe('2027-01-30'); // +60d
    expect(computeDefaultAppealDeadline('نقض', '2026-12-01')).toBe('');

    const ref = new Date('2026-12-04T12:00:00Z');
    expect(evaluateAppealDeadline('2026-12-01', ref)?.urgency).toBe('expired');
    expect(evaluateAppealDeadline('2026-12-04', ref)?.urgency).toBe('critical');
    expect(evaluateAppealDeadline('2026-12-09', ref)?.urgency).toBe('critical');
    expect(evaluateAppealDeadline('2026-12-16', ref)?.urgency).toBe('warning');
    expect(evaluateAppealDeadline('2027-01-10', ref)?.urgency).toBe('normal');
  });

  it('validates White-Label office branding input', () => {
    expect(validateOfficeBrandingInput({ officeName: '', counselorName: '' }).valid).toBe(false);
    expect(
      validateOfficeBrandingInput({
        officeName: 'مكتب النخبة للمحاماة',
        counselorName: 'المستشار محمد',
        logoDataUrl: 'javascript:alert(1)'
      }).valid
    ).toBe(false);
    expect(
      validateOfficeBrandingInput({
        officeName: 'مكتب النخبة للمحاماة',
        counselorName: 'المستشار محمد',
        address: 'القاهرة',
        phone: '01000000000'
      }).valid
    ).toBe(true);
  });

  it('validates First-Time Office Setup Wizard input', () => {
    expect(
      validateFirstTimeSetupInput({
        officeName: '',
        counselorName: '',
        adminUsername: 'ab',
        adminPassword: '123'
      }).valid
    ).toBe(false);

    expect(
      validateFirstTimeSetupInput({
        officeName: 'مكتب النخبة للمحاماة',
        counselorName: 'المستشار محمد علي',
        address: 'القاهرة',
        phone: '01000000000',
        adminUsername: 'elite_admin',
        adminPassword: 'StrongPass@2026',
        adminEmail: 'admin@elite-law.local'
      }).valid
    ).toBe(true);
  });
});
