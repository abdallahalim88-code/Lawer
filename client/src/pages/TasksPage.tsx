import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CheckSquare, Circle, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type DemoUser,
  type LegalCase,
  type TaskItem,
  type TaskPriority,
  type TaskStatus
} from '@shared/types';
import { validateTaskInput, type TaskInput } from '@shared/validation';
import { api, ApiError } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog, Modal } from '../components/Modal';
import {
  EmptyState,
  FormField,
  PageHeader,
  TaskPriorityBadge,
  TaskStatusBadge
} from '../components/UiPrimitives';
import { formatDateAr, todayInputDate } from '../utils/format';

function emptyTaskForm(defaultAssignee = ''): TaskInput {
  return {
    title: '',
    assigneeName: defaultAssignee,
    dueDate: todayInputDate(),
    priority: 'medium',
    status: 'todo',
    caseId: '',
    notes: ''
  };
}

export function TasksPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');
  const canDelete = can('canDelete');
  const canSearch = can('canSearch');

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [users, setUsers] = useState<DemoUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [form, setForm] = useState<TaskInput>(emptyTaskForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deletingTask, setDeletingTask] = useState<TaskItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { showToast } = useToast();

  const loadRefs = useCallback(async () => {
    try {
      const [casesData, usersData] = await Promise.all([api.cases.list(), api.users.list()]);
      setCases(casesData);
      setUsers(usersData);
    } catch {
      // ignore
    }
  }, []);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.tasks.list({
        status: statusFilter,
        priority: priorityFilter,
        assignee: assigneeFilter,
        search
      });
      setTasks(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل المهام', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, assigneeFilter, search, showToast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const openCreateModal = () => {
    setEditingTask(null);
    setForm(emptyTaskForm(users[0]?.fullName ?? ''));
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (t: TaskItem) => {
    setEditingTask(t);
    setForm({
      title: t.title,
      assigneeName: t.assigneeName,
      dueDate: t.dueDate,
      priority: t.priority,
      status: t.status,
      caseId: t.caseId ?? '',
      notes: t.notes
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateTaskInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      showToast('يرجى استكمال الحقول المطلوبة للمهمة', 'error');
      return;
    }

    const matchedUser = users.find((u) => u.fullName === form.assigneeName);
    setSaving(true);
    try {
      if (editingTask) {
        await api.tasks.update(editingTask.id, { ...form, assigneeId: matchedUser?.id ?? null });
        showToast('تم تحديث المهمة بنجاح');
      } else {
        await api.tasks.create({ ...form, assigneeId: matchedUser?.id ?? null });
        showToast('تمت إضافة المهمة بنجاح');
      }
      setFormOpen(false);
      loadTasks();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      showToast(err instanceof Error ? err.message : 'تعذر حفظ المهمة', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleComplete = async (t: TaskItem) => {
    const nextStatus: TaskStatus = t.status === 'done' ? 'todo' : 'done';
    try {
      await api.tasks.update(t.id, {
        title: t.title,
        assigneeName: t.assigneeName,
        assigneeId: t.assigneeId,
        dueDate: t.dueDate,
        priority: t.priority,
        status: nextStatus,
        caseId: t.caseId,
        notes: t.notes
      });
      showToast(nextStatus === 'done' ? 'تم إنجاز المهمة' : 'تمت إعادة فتح المهمة');
      loadTasks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث المهمة', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deletingTask) return;
    setDeleting(true);
    try {
      await api.tasks.delete(deletingTask.id);
      showToast('تم حذف المهمة');
      setDeletingTask(null);
      loadTasks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف المهمة', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="المهام والتذكيرات"
        subtitle="إدارة مهام فريق المكتب ومتابعة المواعيد المتأخرة والمرتبطة بالقضايا."
        actions={
          canAdd ? (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={16} /> مهمة جديدة
            </button>
          ) : null
        }
      />

      {canSearch && (
        <div className="filters-bar">
        <div className="filter-control" style={{ minWidth: 210 }}>
          <label htmlFor="tasks-search">بحث في المهام</label>
          <input
            id="tasks-search"
            type="search"
            className="input"
            placeholder="عنوان المهمة، المسؤول، رقم القضية..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-control">
          <label htmlFor="tasks-status">الحالة</label>
          <select id="tasks-status" className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">كل الحالات</option>
            <option value="overdue">المتأخرة فقط</option>
            <option value="todo">{TASK_STATUS_LABELS.todo}</option>
            <option value="in_progress">{TASK_STATUS_LABELS.in_progress}</option>
            <option value="done">{TASK_STATUS_LABELS.done}</option>
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="tasks-priority">الأولوية</label>
          <select id="tasks-priority" className="select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="all">كل الأولويات</option>
            <option value="high">{TASK_PRIORITY_LABELS.high}</option>
            <option value="medium">{TASK_PRIORITY_LABELS.medium}</option>
            <option value="low">{TASK_PRIORITY_LABELS.low}</option>
          </select>
        </div>

        <div className="filter-control">
          <label htmlFor="tasks-assignee">المسؤول</label>
          <select id="tasks-assignee" className="select" value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
            <option value="all">جميع الأعضاء</option>
            {users.map((u) => <option key={u.id} value={u.fullName}>{u.fullName}</option>)}
          </select>
        </div>
      </div>
      )}

      <div className="card">
        {loading ? (
          <div className="card-body">جارٍ تحميل المهام...</div>
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={<CheckSquare size={24} />}
            title="لا توجد مهام مطابقة"
            description="أضف مهمة جديدة أو بدّل معايير التصفية."
            action={
              canAdd ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} /> إضافة مهمة
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 42 }}>إنجاز</th>
                  <th>عنوان المهمة</th>
                  <th>المسؤول</th>
                  <th>تاريخ الاستحقاق</th>
                  <th>الأولوية</th>
                  <th>الحالة</th>
                  <th>القضية المرتبطة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id} style={t.isOverdue ? { background: 'var(--color-danger-bg)' } : undefined}>
                    <td>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ border: 'none', background: 'transparent', cursor: canEdit ? 'pointer' : 'not-allowed', opacity: canEdit ? 1 : 0.45 }}
                        disabled={!canEdit}
                        onClick={() => toggleComplete(t)}
                        aria-label={t.status === 'done' ? `إعادة فتح ${t.title}` : `إنجاز ${t.title}`}
                      >
                        {t.status === 'done' ? (
                          <CheckCircle2 size={20} color="var(--color-success-fg)" />
                        ) : (
                          <Circle size={20} color="var(--color-ink-muted)" />
                        )}
                      </button>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, textDecoration: t.status === 'done' ? 'line-through' : 'none' }}>
                        {t.title}
                      </div>
                      {t.notes && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)' }}>
                          {t.notes}
                        </div>
                      )}
                    </td>
                    <td>{t.assigneeName}</td>
                    <td style={{ color: t.isOverdue ? 'var(--color-danger-fg)' : undefined, fontWeight: t.isOverdue ? 700 : 400 }}>
                      {formatDateAr(t.dueDate)}
                    </td>
                    <td>
                      <TaskPriorityBadge priority={t.priority} />
                    </td>
                    <td>
                      <TaskStatusBadge status={t.status} isOverdue={t.isOverdue} />
                    </td>
                    <td>
                      {t.caseId ? (
                        <button type="button" className="link-btn" onClick={() => onNavigate(`/cases/${t.caseId}`)}>
                          {t.caseNumber}
                        </button>
                      ) : (
                        'مهمة عامة'
                      )}
                    </td>
                    <td>
                      <div className="table-actions">
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm btn-icon"
                            aria-label={`تعديل ${t.title}`}
                            onClick={() => openEditModal(t)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`حذف ${t.title}`}
                            onClick={() => setDeletingTask(t)}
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

      <Modal
        open={formOpen}
        title={editingTask ? 'تعديل المهمة' : 'إضافة مهمة جديدة'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)}>إلغاء</button>
            <button type="submit" form="task-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'جارٍ الحفظ...' : editingTask ? 'حفظ التعديلات' : 'إنشاء المهمة'}
            </button>
          </>
        }
      >
        <form id="task-form" onSubmit={handleSubmit} className="form-grid" noValidate>
          <FormField label="عنوان المهمة" required fullSpan error={errors.title}>
            <input
              type="text"
              className={`input ${errors.title ? 'has-error' : ''}`}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="مثال: مراجعة لائحة الاعتراض قبل الموعد"
            />
          </FormField>

          <FormField label="المسؤول" required error={errors.assigneeName}>
            <select
              className={`select ${errors.assigneeName ? 'has-error' : ''}`}
              value={form.assigneeName}
              onChange={(e) => setForm({ ...form, assigneeName: e.target.value })}
            >
              <option value="">اختر المسؤول...</option>
              {users.map((u) => <option key={u.id} value={u.fullName}>{u.fullName}</option>)}
            </select>
          </FormField>

          <FormField label="تاريخ الاستحقاق" required error={errors.dueDate}>
            <input
              type="date"
              className={`input ${errors.dueDate ? 'has-error' : ''}`}
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
          </FormField>

          <FormField label="الأولوية" required error={errors.priority}>
            <select
              className="select"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
            >
              <option value="high">{TASK_PRIORITY_LABELS.high}</option>
              <option value="medium">{TASK_PRIORITY_LABELS.medium}</option>
              <option value="low">{TASK_PRIORITY_LABELS.low}</option>
            </select>
          </FormField>

          <FormField label="الحالة" required error={errors.status}>
            <select
              className="select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
            >
              <option value="todo">{TASK_STATUS_LABELS.todo}</option>
              <option value="in_progress">{TASK_STATUS_LABELS.in_progress}</option>
              <option value="done">{TASK_STATUS_LABELS.done}</option>
            </select>
          </FormField>

          <FormField label="القضية المرتبطة" fullSpan>
            <select
              className="select"
              value={form.caseId ?? ''}
              onChange={(e) => setForm({ ...form, caseId: e.target.value })}
            >
              <option value="">بدون ربط بقضية</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.caseNumber} — {c.title}</option>
              ))}
            </select>
          </FormField>

          <FormField label="ملاحظات" fullSpan>
            <textarea
              rows={2}
              className="textarea"
              value={form.notes ?? ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingTask)}
        title="تأكيد حذف المهمة"
        message={deletingTask ? `هل أنت متأكد من حذف المهمة "${deletingTask.title}"؟` : ''}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingTask(null)}
      />
    </div>
  );
}
