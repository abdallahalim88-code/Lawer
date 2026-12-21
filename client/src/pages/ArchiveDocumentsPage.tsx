import React, { useCallback, useEffect, useState } from 'react';
import { Eye, FileText, Pencil, Plus, Sparkles, Trash2, UploadCloud } from 'lucide-react';
import {
  DOC_CATEGORIES,
  type ArchiveDocument,
  type ArchiveHierarchy,
  type Client,
  type LegalCase
} from '@shared/types';
import { validateDocumentInput, type DocumentInput } from '@shared/validation';
import { api, ApiError } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useLookupTerms } from '../contexts/LookupTermsContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import {
  detectFileTypeFromName,
  formatDateAr,
  formatFileSize,
  todayInputDate
} from '../utils/format';

interface DocFormState extends DocumentInput {
  fileSizeBytes: number;
  demoSummary: string;
}

function emptyDocForm(
  defaultCaseId = '',
  defaultClientId = '',
  defaultDocCategory = DOC_CATEGORIES[0],
  defaultUploadedBy = ''
): DocFormState {
  return {
    title: '',
    fileName: '',
    fileType: 'PDF',
    docCategory: defaultDocCategory,
    caseId: defaultCaseId,
    clientId: defaultClientId,
    folderId: '',
    drawerId: '',
    addedAt: todayInputDate(),
    uploadedBy: defaultUploadedBy,
    fileSizeBytes: 0,
    demoSummary: ''
  };
}

export function ArchiveDocumentsPage({
  initialSearch = '',
  initialCaseId = 'all',
  initialClientId = 'all',
  onNavigate
}: {
  initialSearch?: string;
  initialCaseId?: string;
  initialClientId?: string;
  onNavigate: (path: string) => void;
}) {
  const [documents, setDocuments] = useState<ArchiveDocument[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [hierarchy, setHierarchy] = useState<ArchiveHierarchy>({ cabinets: [], drawers: [], folders: [] });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(initialSearch);
  const [caseFilter, setCaseFilter] = useState(initialCaseId);
  const [clientFilter, setClientFilter] = useState(initialClientId);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<ArchiveDocument | null>(null);
  const [form, setForm] = useState<DocFormState>(emptyDocForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [viewingDoc, setViewingDoc] = useState<ArchiveDocument | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<ArchiveDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { showToast } = useToast();
  const { user, can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');
  const canSearch = can('canSearch');
  const canDownload = can('canDownload');
  const { terms } = useLookupTerms();

  useEffect(() => {
    setSearch(canSearch ? initialSearch : '');
  }, [initialSearch, canSearch]);

  useEffect(() => {
    setCaseFilter(initialCaseId);
  }, [initialCaseId]);

  useEffect(() => {
    setClientFilter(initialClientId);
  }, [initialClientId]);

  const loadRefs = useCallback(async () => {
    try {
      const [casesData, clientsData, archData] = await Promise.all([
        api.cases.list(),
        api.clients.list(),
        api.archive.getHierarchy()
      ]);
      setCases(casesData);
      setClients(clientsData);
      setHierarchy(archData);
    } catch {
      // ignore
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.documents.list({
        search,
        caseId: caseFilter,
        clientId: clientFilter,
        docCategory: categoryFilter,
        dateFrom,
        dateTo
      });
      setDocuments(rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل المستندات', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, caseFilter, clientFilter, categoryFilter, dateFrom, dateTo, showToast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const applySelectedFile = (file: File) => {
    const fileType = detectFileTypeFromName(file.name);
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    setForm((prev) => ({
      ...prev,
      title: prev.title || cleanTitle,
      fileName: file.name,
      fileType,
      fileSizeBytes: file.size,
      addedAt: todayInputDate(),
      demoSummary: prev.demoSummary || 'تمت قراءة بيانات الملف محليًا كرفع تجريبي دون إرسال المحتوى لخوادم خارجية.'
    }));
    showToast(`تم اختيار الملف التجريبي: ${file.name}`, 'info');
  };

  const generateSampleFile = () => {
    const num = Math.floor(100 + Math.random() * 899);
    setForm((prev) => ({
      ...prev,
      title: prev.title || `مذكرة قانونية تجريبية رقم ${num}`,
      fileName: `مستند_تجريبي_${num}.pdf`,
      fileType: 'PDF',
      fileSizeBytes: 145200,
      addedAt: todayInputDate(),
      demoSummary: 'سجل ملف تجريبي افتراضي مولد للاختبار والمعاينة المحلية.'
    }));
  };

  const openCreateModal = () => {
    setEditingDoc(null);
    setForm(
      emptyDocForm(
        caseFilter !== 'all' ? caseFilter : '',
        clientFilter !== 'all' ? clientFilter : '',
        terms.docCategories[0] ?? DOC_CATEGORIES[0],
        user?.fullName ?? ''
      )
    );
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (doc: ArchiveDocument) => {
    setEditingDoc(doc);
    setForm({
      title: doc.title,
      fileName: doc.fileName,
      fileType: doc.fileType,
      docCategory: doc.docCategory,
      caseId: doc.caseId ?? '',
      clientId: doc.clientId ?? '',
      folderId: doc.folderId ?? '',
      drawerId: doc.drawerId ?? '',
      addedAt: doc.addedAt,
      uploadedBy: doc.uploadedBy,
      fileSizeBytes: doc.fileSizeBytes,
      demoSummary: doc.demoSummary
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateDocumentInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى استكمال الحقول المطلوبة للمستند', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingDoc) {
        await api.documents.update(editingDoc.id, form);
        showToast('تم تحديث بيانات المستند بنجاح');
      } else {
        await api.documents.create(form);
        showToast('تمت أرشفة المستند التجريبي بنجاح');
      }
      setFormOpen(false);
      loadDocuments();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      showToast(err instanceof Error ? err.message : 'تعذر حفظ المستند', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingDoc) return;
    setDeleting(true);
    try {
      await api.documents.delete(deletingDoc.id);
      showToast('تم حذف سجل المستند من الأرشيف');
      setDeletingDoc(null);
      loadDocuments();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف المستند', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setCaseFilter('all');
    setClientFilter('all');
    setCategoryFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div>
      <PageHeader
        title="أرشيف المستندات الرقمي"
        subtitle="بحث وتصفية حسب القضية والعميل والتصنيف وتاريخ الإضافة، مع تسجيل المستندات وربطها بالأرشيف."
        actions={
          canAdd ? (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              <UploadCloud size={16} /> إضافة مستند للأرشيف
            </button>
          ) : null
        }
      />

      {canSearch && (
        <div className="filters-bar">
        <div className="filter-control" style={{ minWidth: 210 }}>
          <label htmlFor="doc-search">بحث في المستندات</label>
          <input
            id="doc-search"
            type="search"
            className="input"
            placeholder="العنوان، اسم الملف، التصنيف..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="doc-case">القضية</label>
          <select id="doc-case" className="select" value={caseFilter} onChange={(e) => setCaseFilter(e.target.value)}>
            <option value="all">كل القضايا</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="doc-client">العميل</label>
          <select id="doc-client" className="select" value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
            <option value="all">كل العملاء</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="doc-category">نوع المستند</label>
          <select id="doc-category" className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">كل التصنيفات</option>
            {terms.docCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        <div className="filter-control" style={{ maxWidth: 155 }}>
          <label htmlFor="doc-from">من تاريخ</label>
          <input id="doc-from" type="date" className="input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>

        <div className="filter-control" style={{ maxWidth: 155 }}>
          <label htmlFor="doc-to">إلى تاريخ</label>
          <input id="doc-to" type="date" className="input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>

        <button type="button" className="btn btn-secondary" onClick={resetFilters}>
          إعادة تعيين
        </button>
      </div>
      )}

      <div className="card">
        {loading ? (
          <div className="card-body">جارٍ تحميل المستندات...</div>
        ) : documents.length === 0 ? (
          <EmptyState
            icon={<FileText size={24} />}
            title="لا توجد مستندات مطابقة"
            description="جرّب توسيع معايير التصفية أو قم برفع مستند تجريبي جديد."
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة مستند تجريبي
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>عنوان المستند</th>
                  <th>اسم الملف</th>
                  <th>النوع</th>
                  <th>التصنيف</th>
                  <th>القضية / العميل</th>
                  <th>الموقع بالأرشيف</th>
                  <th>تاريخ الرفع</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      {canDownload ? (
                        <button type="button" className="link-btn" onClick={() => setViewingDoc(doc)}>
                          {doc.title}
                        </button>
                      ) : (
                        <span>{doc.title}</span>
                      )}
                    </td>
                    <td>
                      <div>{doc.fileName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-ink-muted)' }}>
                        {formatFileSize(doc.fileSizeBytes)}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-gold">{doc.fileType}</span>
                    </td>
                    <td>
                      <span className="badge badge-navy">{doc.docCategory}</span>
                    </td>
                    <td>
                      {doc.caseId ? (
                        <button
                          type="button"
                          className="link-btn"
                          style={{ fontSize: '0.84rem' }}
                          onClick={() => onNavigate(`/cases/${doc.caseId}`)}
                        >
                          {doc.caseNumber}
                        </button>
                      ) : (
                        <span>—</span>
                      )}
                      {doc.clientName && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)' }}>
                          {doc.clientName}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {doc.cabinetName || doc.drawerName ? (
                        <div>
                          <div>{doc.cabinetName}</div>
                          <div style={{ color: 'var(--color-ink-secondary)' }}>
                            {doc.drawerName}{doc.folderCode ? ` • ${doc.folderCode}` : ''}
                          </div>
                        </div>
                      ) : (
                        'غير مصنف في خزانة'
                      )}
                    </td>
                    <td>{formatDateAr(doc.addedAt)}</td>
                    <td>
                      <div className="table-actions">
                        {canDownload && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            title="معاينة البطاقة"
                            aria-label={`معاينة ${doc.title}`}
                            onClick={() => setViewingDoc(doc)}
                          >
                            <Eye size={15} />
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            title="تعديل"
                            aria-label={`تعديل ${doc.title}`}
                            onClick={() => openEditModal(doc)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            title="حذف"
                            aria-label={`حذف ${doc.title}`}
                            onClick={() => setDeletingDoc(doc)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upload / Edit Modal */}
      <Modal
        open={formOpen}
        title={editingDoc ? 'تعديل بيانات المستند' : 'إضافة مستند للأرشيف الإلكتروني'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>إلغاء</button>
            <button type="submit" form="doc-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingDoc ? 'حفظ التعديلات' : 'أرشفة المستند'}
            </button>
          </>
        }
      >
        <div
          className={`upload-dropzone ${dragging ? 'dragging' : ''}`}
          style={{ marginBottom: 16 }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) applySelectedFile(file);
          }}
        >
          <UploadCloud size={26} color="var(--color-navy-700)" style={{ marginBottom: 6 }} />
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            اسحب ملفًا هنا أو اختر من جهازك
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)', marginBottom: 10 }}>
            تُقرأ بيانات اسم الملف ونوعه وحجمه لتسجيله وربطه بالأرشيف.
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              اختيار ملف من الجهاز
              <input
                type="file"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) applySelectedFile(file);
                }}
              />
            </label>
            <button type="button" className="btn btn-accent btn-sm" onClick={generateSampleFile}>
              <Sparkles size={14} /> توليد رقم ملف سريع
            </button>
          </div>
        </div>

        <form id="doc-form" onSubmit={handleSubmit} className="form-grid" noValidate>
          <FormField label="عنوان المستند" required error={errors.title}>
            <input
              type="text"
              className={`input ${errors.title ? 'has-error' : ''}`}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="مثال: عقد توريد تجريبي"
            />
          </FormField>

          <FormField label="اسم الملف" required error={errors.fileName}>
            <input
              type="text"
              className={`input ${errors.fileName ? 'has-error' : ''}`}
              value={form.fileName}
              onChange={(e) => setForm({ ...form, fileName: e.target.value })}
              placeholder="contract_demo.pdf"
            />
          </FormField>

          <FormField label="نوع الملف" required error={errors.fileType}>
            <input
              type="text"
              className={`input ${errors.fileType ? 'has-error' : ''}`}
              value={form.fileType}
              onChange={(e) => setForm({ ...form, fileType: e.target.value.toUpperCase() })}
              placeholder="PDF / DOCX / PNG"
            />
          </FormField>

          <FormField label="تصنيف المستند" required error={errors.docCategory}>
            <select
              className="select"
              value={form.docCategory}
              onChange={(e) => setForm({ ...form, docCategory: e.target.value })}
            >
              {form.docCategory && !terms.docCategories.includes(form.docCategory) && (
                <option value={form.docCategory}>{form.docCategory}</option>
              )}
              {terms.docCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </FormField>

          <FormField label="القضية المرتبطة">
            <select
              className="select"
              value={form.caseId ?? ''}
              onChange={(e) => {
                const selectedCase = cases.find((cs) => cs.id === e.target.value);
                setForm({
                  ...form,
                  caseId: e.target.value,
                  clientId: selectedCase ? selectedCase.clientId : form.clientId
                });
              }}
            >
              <option value="">بدون ربط بقضية</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
              ))}
            </select>
          </FormField>

          <FormField label="العميل المرتبط">
            <select
              className="select"
              value={form.clientId ?? ''}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
            >
              <option value="">بدون ربط بعميل</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </FormField>

          <FormField label="ملف الأرشيف (الخزانة / الدرج)">
            <select
              className="select"
              value={form.folderId ?? ''}
              onChange={(e) => {
                const f = hierarchy.folders.find((item) => item.id === e.target.value);
                setForm({
                  ...form,
                  folderId: e.target.value,
                  drawerId: f ? f.drawerId : form.drawerId
                });
              }}
            >
              <option value="">اختر ملف أرشيف...</option>
              {hierarchy.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.folderCode} — {f.title} ({f.cabinetName} / {f.drawerName})
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="تاريخ الإضافة" error={errors.addedAt}>
            <input
              type="date"
              className="input"
              value={form.addedAt ?? ''}
              onChange={(e) => setForm({ ...form, addedAt: e.target.value })}
            />
          </FormField>

          <FormField label="وصف / ملخص تجريبي" fullSpan>
            <textarea
              rows={2}
              className="textarea"
              value={form.demoSummary}
              onChange={(e) => setForm({ ...form, demoSummary: e.target.value })}
              placeholder="ملاحظات وصفية تجريبية عن محتوى المستند..."
            />
          </FormField>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(viewingDoc)}
        title="بطاقة المستند المؤرشف"
        onClose={() => setViewingDoc(null)}
        footer={
          viewingDoc && (
            canEdit ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const d = viewingDoc;
                  setViewingDoc(null);
                  openEditModal(d);
                }}
              >
                تعديل البيانات
              </button>
            ) : null
          )
        }
      >
        {viewingDoc && (
          <div className="list-stack">
            <div className="list-row"><strong>العنوان:</strong><span>{viewingDoc.title}</span></div>
            <div className="list-row"><strong>اسم الملف:</strong><span>{viewingDoc.fileName}</span></div>
            <div className="list-row"><strong>النوع والحجم:</strong><span>{viewingDoc.fileType} ({formatFileSize(viewingDoc.fileSizeBytes)})</span></div>
            <div className="list-row"><strong>التصنيف:</strong><span className="badge badge-navy">{viewingDoc.docCategory}</span></div>
            <div className="list-row"><strong>تاريخ الرفع:</strong><span>{formatDateAr(viewingDoc.addedAt)}</span></div>
            <div className="list-row"><strong>القضية:</strong><span>{viewingDoc.caseNumber ? `${viewingDoc.caseNumber} — ${viewingDoc.caseTitle}` : '—'}</span></div>
            <div className="list-row"><strong>العميل:</strong><span>{viewingDoc.clientName || '—'}</span></div>
            <div className="list-row">
              <strong>موقع الحفظ:</strong>
              <span>
                {viewingDoc.cabinetName
                  ? `${viewingDoc.cabinetName} ← ${viewingDoc.drawerName} ${viewingDoc.folderCode ? `← ${viewingDoc.folderCode}` : ''}`
                  : 'غير محدد'}
              </span>
            </div>
            <div className="list-row" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <strong>الملخص التجريبي:</strong>
              <p style={{ margin: '4px 0 0', color: 'var(--color-ink-secondary)' }}>
                {viewingDoc.demoSummary || 'لا يوجد ملخص.'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        title="تأكيد حذف المستند"
        message={deletingDoc ? `هل أنت متأكد من حذف المستند "${deletingDoc.title}"؟` : ''}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingDoc(null)}
      />
    </div>
  );
}
