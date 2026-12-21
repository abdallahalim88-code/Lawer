import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, FileText, Folder, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  ArchiveCabinet,
  ArchiveDocument,
  ArchiveDrawer,
  ArchiveFolder,
  ArchiveHierarchy,
  Client,
  LegalCase
} from '@shared/types';
import {
  validateCabinetInput,
  validateDrawerInput,
  validateFolderInput
} from '@shared/validation';
import { api, ApiError } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EmptyState, FormField, PageHeader } from '../components/UiPrimitives';
import { formatDateAr } from '../utils/format';

export function ArchiveCabinetsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');

  const [hierarchy, setHierarchy] = useState<ArchiveHierarchy>({ cabinets: [], drawers: [], folders: [] });
  const [documents, setDocuments] = useState<ArchiveDocument[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCabinetId, setSelectedCabinetId] = useState<string>('');
  const [selectedDrawerId, setSelectedDrawerId] = useState<string>('');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');

  // Cabinet Modal
  const [cabModalOpen, setCabModalOpen] = useState(false);
  const [editingCab, setEditingCab] = useState<ArchiveCabinet | null>(null);
  const [cabForm, setCabForm] = useState({ code: '', name: '', location: '', description: '' });
  const [cabErrors, setCabErrors] = useState<Record<string, string>>({});

  // Drawer Modal
  const [drwModalOpen, setDrwModalOpen] = useState(false);
  const [editingDrw, setEditingDrw] = useState<ArchiveDrawer | null>(null);
  const [drwForm, setDrwForm] = useState({ cabinetId: '', code: '', name: '', capacity: 50, description: '' });
  const [drwErrors, setDrwErrors] = useState<Record<string, string>>({});

  // Folder Modal
  const [fldModalOpen, setFldModalOpen] = useState(false);
  const [editingFld, setEditingFld] = useState<ArchiveFolder | null>(null);
  const [fldForm, setFldForm] = useState({
    drawerId: '',
    folderCode: '',
    title: '',
    clientId: '',
    caseId: '',
    notes: ''
  });
  const [fldErrors, setFldErrors] = useState<Record<string, string>>({});

  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'cabinet' | 'drawer' | 'folder';
    id: string;
    label: string;
  } | null>(null);

  const { showToast } = useToast();

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [archData, docsData, casesData, clientsData] = await Promise.all([
        api.archive.getHierarchy(),
        api.documents.list(),
        api.cases.list(),
        api.clients.list()
      ]);
      setHierarchy(archData);
      setDocuments(docsData);
      setCases(casesData);
      setClients(clientsData);

      setSelectedCabinetId((prev) =>
        archData.cabinets.some((c) => c.id === prev) ? prev : archData.cabinets[0]?.id ?? ''
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل هيكل الأرشيف', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const visibleDrawers = useMemo(
    () => hierarchy.drawers.filter((d) => d.cabinetId === selectedCabinetId),
    [hierarchy.drawers, selectedCabinetId]
  );

  useEffect(() => {
    if (!visibleDrawers.some((d) => d.id === selectedDrawerId)) {
      setSelectedDrawerId(visibleDrawers[0]?.id ?? '');
    }
  }, [visibleDrawers, selectedDrawerId]);

  const visibleFolders = useMemo(
    () => hierarchy.folders.filter((f) => f.drawerId === selectedDrawerId),
    [hierarchy.folders, selectedDrawerId]
  );

  useEffect(() => {
    if (!visibleFolders.some((f) => f.id === selectedFolderId)) {
      setSelectedFolderId(visibleFolders[0]?.id ?? '');
    }
  }, [visibleFolders, selectedFolderId]);

  const folderDocuments = useMemo(
    () => documents.filter((doc) => doc.folderId === selectedFolderId),
    [documents, selectedFolderId]
  );

  const selectedFolder = hierarchy.folders.find((f) => f.id === selectedFolderId) ?? null;

  // Cabinet Submit
  const handleSaveCabinet = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCabinetInput(cabForm);
    if (!validation.valid) {
      setCabErrors(validation.errors);
      return;
    }
    try {
      if (editingCab) {
        await api.archive.updateCabinet(editingCab.id, cabForm);
        showToast('تم تحديث الخزانة');
      } else {
        const created = await api.archive.createCabinet(cabForm);
        setSelectedCabinetId(created.id);
        showToast('تمت إضافة الخزانة بنجاح');
      }
      setCabModalOpen(false);
      loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setCabErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الخزانة', 'error');
    }
  };

  // Drawer Submit
  const handleSaveDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateDrawerInput(drwForm);
    if (!validation.valid) {
      setDrwErrors(validation.errors);
      return;
    }
    try {
      if (editingDrw) {
        await api.archive.updateDrawer(editingDrw.id, drwForm);
        showToast('تم تحديث الدرج');
      } else {
        const created = await api.archive.createDrawer(drwForm);
        setSelectedDrawerId(created.id);
        showToast('تمت إضافة الدرج بنجاح');
      }
      setDrwModalOpen(false);
      loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setDrwErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الدرج', 'error');
    }
  };

  // Folder Submit
  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateFolderInput(fldForm);
    if (!validation.valid) {
      setFldErrors(validation.errors);
      return;
    }
    try {
      if (editingFld) {
        await api.archive.updateFolder(editingFld.id, fldForm);
        showToast('تم تحديث ملف الأرشيف');
      } else {
        const created = await api.archive.createFolder(fldForm);
        setSelectedFolderId(created.id);
        showToast('تمت إضافة ملف الأرشيف وربطه بنجاح');
      }
      setFldModalOpen(false);
      loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setFldErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ ملف الأرشيف', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.type === 'cabinet') await api.archive.deleteCabinet(confirmDelete.id);
      if (confirmDelete.type === 'drawer') await api.archive.deleteDrawer(confirmDelete.id);
      if (confirmDelete.type === 'folder') await api.archive.deleteFolder(confirmDelete.id);
      showToast('تم الحذف بنجاح');
      setConfirmDelete(null);
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحذف', 'error');
    }
  };

  if (loading) {
    return <div className="card card-body">جارٍ تحميل خزائن وأدراج الأرشيف...</div>;
  }

  return (
    <div>
      <PageHeader
        title="تنظيم الأرشيف (خزائن ← أدراج ← ملفات)"
        subtitle="هيكلة الأرشيف الورقي والرقمي وربط كل ملف بقضية أو عميل محدد."
        actions={
          canAdd ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingCab(null);
                setCabForm({ code: `CAB-${hierarchy.cabinets.length + 1}`, name: '', location: '', description: '' });
                setCabErrors({});
                setCabModalOpen(true);
              }}
            >
              <Plus size={16} /> خزانة جديدة
            </button>
          ) : null
        }
      />

      <div className="archive-explorer" style={{ marginBottom: 20 }}>
        {/* Column 1: Cabinets */}
        <section className="hierarchy-column" aria-label="الخزائن">
          <div className="card-header">
            <h3 className="card-title">
              <Archive size={17} /> 1. الخزائن ({hierarchy.cabinets.length})
            </h3>
          </div>
          {hierarchy.cabinets.length === 0 ? (
            <EmptyState icon={<Archive size={20} />} title="لا توجد خزائن" description="أضف أول خزانة للبدء." />
          ) : (
            hierarchy.cabinets.map((cab) => (
              <div
                key={cab.id}
                className={`hierarchy-item ${cab.id === selectedCabinetId ? 'selected' : ''}`}
                onClick={() => setSelectedCabinetId(cab.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{cab.name}</strong>
                  <span className="badge badge-navy">{cab.code}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--color-ink-secondary)', marginTop: 4 }}>
                  {cab.location}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-ink-muted)' }}>
                    {cab.drawersCount ?? 0} أدراج • {cab.foldersCount ?? 0} ملفات
                  </span>
                  <div className="table-actions" onClick={(e) => e.stopPropagation()}>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm btn-icon"
                        aria-label={`تعديل ${cab.name}`}
                        onClick={() => {
                          setEditingCab(cab);
                          setCabForm({ code: cab.code, name: cab.name, location: cab.location, description: cab.description });
                          setCabErrors({});
                          setCabModalOpen(true);
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm btn-icon"
                        aria-label={`حذف ${cab.name}`}
                        onClick={() => setConfirmDelete({ type: 'cabinet', id: cab.id, label: cab.name })}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </section>

        {/* Column 2: Drawers */}
        <section className="hierarchy-column" aria-label="الأدراج">
          <div className="card-header">
            <h3 className="card-title">
              <Folder size={17} /> 2. الأدراج ({visibleDrawers.length})
            </h3>
            {selectedCabinetId && canAdd && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEditingDrw(null);
                  setDrwForm({
                    cabinetId: selectedCabinetId,
                    code: `DRW-${visibleDrawers.length + 1}`,
                    name: '',
                    capacity: 50,
                    description: ''
                  });
                  setDrwErrors({});
                  setDrwModalOpen(true);
                }}
              >
                <Plus size={14} /> درج
              </button>
            )}
          </div>
          {visibleDrawers.length === 0 ? (
            <EmptyState
              icon={<Folder size={20} />}
              title="لا توجد أدراج في هذه الخزانة"
              description="أضف درجًا داخل الخزانة المختارة."
            />
          ) : (
            visibleDrawers.map((drw) => (
              <div
                key={drw.id}
                className={`hierarchy-item ${drw.id === selectedDrawerId ? 'selected' : ''}`}
                onClick={() => setSelectedDrawerId(drw.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{drw.name}</strong>
                  <span className="badge badge-gold">{drw.code}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-ink-muted)' }}>
                    {drw.foldersCount ?? 0} ملف • السعة {drw.capacity}
                  </span>
                  <div className="table-actions" onClick={(e) => e.stopPropagation()}>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm btn-icon"
                        aria-label={`تعديل ${drw.name}`}
                        onClick={() => {
                          setEditingDrw(drw);
                          setDrwForm({
                            cabinetId: drw.cabinetId,
                            code: drw.code,
                            name: drw.name,
                            capacity: drw.capacity,
                            description: drw.description
                          });
                          setDrwErrors({});
                          setDrwModalOpen(true);
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm btn-icon"
                        aria-label={`حذف ${drw.name}`}
                        onClick={() => setConfirmDelete({ type: 'drawer', id: drw.id, label: drw.name })}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </section>

        {/* Column 3: Folders */}
        <section className="hierarchy-column" aria-label="ملفات الأرشيف">
          <div className="card-header">
            <h3 className="card-title">
              <FolderOpen size={17} /> 3. الملفات ({visibleFolders.length})
            </h3>
            {selectedDrawerId && canAdd && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEditingFld(null);
                  setFldForm({
                    drawerId: selectedDrawerId,
                    folderCode: `ARC-2026-${String(hierarchy.folders.length + 1).padStart(3, '0')}`,
                    title: '',
                    clientId: '',
                    caseId: '',
                    notes: ''
                  });
                  setFldErrors({});
                  setFldModalOpen(true);
                }}
              >
                <Plus size={14} /> ملف
              </button>
            )}
          </div>
          {visibleFolders.length === 0 ? (
            <EmptyState
              icon={<FolderOpen size={20} />}
              title="لا توجد ملفات في هذا الدرج"
              description="أضف ملف أرشيف واربطه بقضية أو عميل."
            />
          ) : (
            visibleFolders.map((fld) => (
              <div
                key={fld.id}
                className={`hierarchy-item ${fld.id === selectedFolderId ? 'selected' : ''}`}
                onClick={() => setSelectedFolderId(fld.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{fld.title}</strong>
                  <span className="badge badge-neutral">{fld.folderCode}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)', marginTop: 4 }}>
                  {fld.clientName ? `العميل: ${fld.clientName}` : 'غير مرتبط بعميل'}
                  {fld.caseNumber ? ` • القضية: ${fld.caseNumber}` : ''}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-ink-muted)' }}>
                    {fld.documentsCount ?? 0} مستندات
                  </span>
                  <div className="table-actions" onClick={(e) => e.stopPropagation()}>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm btn-icon"
                        aria-label={`تعديل ${fld.title}`}
                        onClick={() => {
                          setEditingFld(fld);
                          setFldForm({
                            drawerId: fld.drawerId,
                            folderCode: fld.folderCode,
                            title: fld.title,
                            clientId: fld.clientId ?? '',
                            caseId: fld.caseId ?? '',
                            notes: fld.notes
                          });
                          setFldErrors({});
                          setFldModalOpen(true);
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm btn-icon"
                        aria-label={`حذف ${fld.title}`}
                        onClick={() => setConfirmDelete({ type: 'folder', id: fld.id, label: fld.title })}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </section>
      </div>

      {/* Selected Folder Documents */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">
            <FileText size={18} />
            {selectedFolder
              ? `محتويات الملف: ${selectedFolder.folderCode} — ${selectedFolder.title}`
              : 'محتويات ملف الأرشيف المختار'}
          </h3>
          {selectedFolder && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {selectedFolder.caseId && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigate(`/cases/${selectedFolder.caseId}`)}
                >
                  فتح القضية {selectedFolder.caseNumber}
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate('/archive')}
              >
                إدارة المستندات في الأرشيف
              </button>
            </div>
          )}
        </div>
        <div className="card-body">
          {!selectedFolder ? (
            <EmptyState
              icon={<FolderOpen size={22} />}
              title="اختر ملفًا من القائمة أعلاه"
              description="استعرض الخزائن والأدراج ثم اختر ملفًا لعرض مستنداته وارتباطاته."
            />
          ) : folderDocuments.length === 0 ? (
            <EmptyState
              icon={<FileText size={22} />}
              title="هذا الملف لا يضم مستندات رقمية بعد"
              description="يمكنك ربط مستندات جديدة بهذا الملف من صفحة أرشيف المستندات."
            />
          ) : (
            <div className="list-stack">
              {folderDocuments.map((doc) => (
                <div key={doc.id} className="list-row">
                  <div>
                    <div style={{ fontWeight: 700 }}>{doc.title}</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-ink-secondary)' }}>
                      {doc.fileName} • {doc.docCategory}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span className="badge badge-gold">{doc.fileType}</span>
                    <span className="badge badge-neutral">{formatDateAr(doc.addedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Cabinet Modal */}
      <Modal
        open={cabModalOpen}
        title={editingCab ? 'تعديل خزانة أرشيف' : 'إضافة خزانة أرشيف جديدة'}
        onClose={() => setCabModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCabModalOpen(false)}>إلغاء</button>
            <button type="submit" form="cabinet-form" className="btn btn-primary">حفظ الخزانة</button>
          </>
        }
      >
        <form id="cabinet-form" onSubmit={handleSaveCabinet} className="form-grid">
          <FormField label="رمز الخزانة" required error={cabErrors.code}>
            <input className="input" value={cabForm.code} onChange={(e) => setCabForm({ ...cabForm, code: e.target.value })} />
          </FormField>
          <FormField label="اسم الخزانة" required error={cabErrors.name}>
            <input className="input" value={cabForm.name} onChange={(e) => setCabForm({ ...cabForm, name: e.target.value })} />
          </FormField>
          <FormField label="الموقع الفعلي" required fullSpan error={cabErrors.location}>
            <input className="input" value={cabForm.location} onChange={(e) => setCabForm({ ...cabForm, location: e.target.value })} />
          </FormField>
          <FormField label="الوصف" fullSpan>
            <textarea rows={2} className="textarea" value={cabForm.description} onChange={(e) => setCabForm({ ...cabForm, description: e.target.value })} />
          </FormField>
        </form>
      </Modal>

      {/* Drawer Modal */}
      <Modal
        open={drwModalOpen}
        title={editingDrw ? 'تعديل درج أرشيف' : 'إضافة درج جديد'}
        onClose={() => setDrwModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDrwModalOpen(false)}>إلغاء</button>
            <button type="submit" form="drawer-form" className="btn btn-primary">حفظ الدرج</button>
          </>
        }
      >
        <form id="drawer-form" onSubmit={handleSaveDrawer} className="form-grid">
          <FormField label="الخزانة الأب" required error={drwErrors.cabinetId}>
            <select className="select" value={drwForm.cabinetId} onChange={(e) => setDrwForm({ ...drwForm, cabinetId: e.target.value })}>
              {hierarchy.cabinets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </FormField>
          <FormField label="رمز الدرج" required error={drwErrors.code}>
            <input className="input" value={drwForm.code} onChange={(e) => setDrwForm({ ...drwForm, code: e.target.value })} />
          </FormField>
          <FormField label="اسم الدرج" required error={drwErrors.name}>
            <input className="input" value={drwForm.name} onChange={(e) => setDrwForm({ ...drwForm, name: e.target.value })} />
          </FormField>
          <FormField label="السعة الاستيعابية" error={drwErrors.capacity}>
            <input
              type="number"
              min={1}
              className="input"
              value={drwForm.capacity}
              onChange={(e) => setDrwForm({ ...drwForm, capacity: Number(e.target.value) })}
            />
          </FormField>
          <FormField label="ملاحظات" fullSpan>
            <textarea rows={2} className="textarea" value={drwForm.description} onChange={(e) => setDrwForm({ ...drwForm, description: e.target.value })} />
          </FormField>
        </form>
      </Modal>

      {/* Folder Modal */}
      <Modal
        open={fldModalOpen}
        title={editingFld ? 'تعديل ملف الأرشيف' : 'إضافة ملف أرشيف وربطه'}
        onClose={() => setFldModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFldModalOpen(false)}>إلغاء</button>
            <button type="submit" form="folder-form" className="btn btn-primary">حفظ الملف</button>
          </>
        }
      >
        <form id="folder-form" onSubmit={handleSaveFolder} className="form-grid">
          <FormField label="الدرج" required error={fldErrors.drawerId}>
            <select className="select" value={fldForm.drawerId} onChange={(e) => setFldForm({ ...fldForm, drawerId: e.target.value })}>
              {hierarchy.drawers.map((d) => <option key={d.id} value={d.id}>{d.cabinetName} / {d.name}</option>)}
            </select>
          </FormField>
          <FormField label="رقم الملف الأرشيفي" required error={fldErrors.folderCode}>
            <input className="input" value={fldForm.folderCode} onChange={(e) => setFldForm({ ...fldForm, folderCode: e.target.value })} />
          </FormField>
          <FormField label="عنوان الملف" required fullSpan error={fldErrors.title}>
            <input className="input" value={fldForm.title} onChange={(e) => setFldForm({ ...fldForm, title: e.target.value })} />
          </FormField>
          <FormField label="ربط بعميل">
            <select className="select" value={fldForm.clientId} onChange={(e) => setFldForm({ ...fldForm, clientId: e.target.value })}>
              <option value="">غير مرتبط بعميل</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </FormField>
          <FormField label="ربط بقضية">
            <select
              className="select"
              value={fldForm.caseId}
              onChange={(e) => {
                const cs = cases.find((item) => item.id === e.target.value);
                setFldForm({
                  ...fldForm,
                  caseId: e.target.value,
                  clientId: cs ? cs.clientId : fldForm.clientId
                });
              }}
            >
              <option value="">غير مرتبط بقضية</option>
              {cases.map((c) => <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>)}
            </select>
          </FormField>
          <FormField label="ملاحظات" fullSpan>
            <textarea rows={2} className="textarea" value={fldForm.notes} onChange={(e) => setFldForm({ ...fldForm, notes: e.target.value })} />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="تأكيد الحذف من الأرشيف"
        message={confirmDelete ? `هل أنت متأكد من حذف "${confirmDelete.label}"؟` : ''}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
