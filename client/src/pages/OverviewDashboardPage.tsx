import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  FileText,
  FolderCheck,
  FolderOpen,
  Plus,
  Users
} from 'lucide-react';
import type { DashboardSummary, TaskItem } from '@shared/types';
import { api } from '../services/api';
import { useCurrentUser } from '../contexts/CurrentUserContext';
import { useToast } from '../components/ToastProvider';
import { CaseStatusBadge, EmptyState, PageHeader, TaskPriorityBadge } from '../components/UiPrimitives';
import { formatDateAr, formatDateTimeAr } from '../utils/format';

export function OverviewDashboardPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();
  const { can } = useCurrentUser();
  const canAdd = can('canAdd');
  const canEdit = can('canEdit');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const summary = await api.getDashboard();
      setData(summary);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحميل لوحة التحكم', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCompleteTask = async (task: TaskItem) => {
    try {
      await api.tasks.update(task.id, {
        title: task.title,
        assigneeName: task.assigneeName,
        assigneeId: task.assigneeId,
        dueDate: task.dueDate,
        priority: task.priority,
        status: 'done',
        caseId: task.caseId,
        notes: task.notes
      });
      showToast('تم تعليم المهمة كمكتملة');
      loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث المهمة', 'error');
    }
  };

  if (loading) {
    return <div className="card card-body">جارٍ تحميل بيانات لوحة التحكم...</div>;
  }

  if (!data) {
    return (
      <EmptyState
        icon={<AlertTriangle size={24} />}
        title="تعذر تحميل المؤشرات"
        description="يرجى التأكد من تشغيل الخادم المحلي ثم إعادة المحاولة."
        action={
          <button type="button" className="btn btn-primary" onClick={loadDashboard}>
            إعادة المحاولة
          </button>
        }
      />
    );
  }

  const { stats } = data;

  return (
    <div>
      <PageHeader
        title="لوحة التحكم العامة"
        subtitle="نظرة شاملة على القضايا المفتوحة والمغلقة، الجلسات القادمة، المهام المتأخرة، وآخر الملفات المضافة."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/')}>
              <ArrowRight size={16} /> الشاشة الرئيسية
            </button>
            {canAdd && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/clients')}>
                  <Plus size={16} /> عميل جديد
                </button>
                <button type="button" className="btn btn-primary" onClick={() => onNavigate('/cases')}>
                  <Plus size={16} /> قضية جديدة
                </button>
                <button type="button" className="btn btn-accent" onClick={() => onNavigate('/archive')}>
                  <Plus size={16} /> إضافة مستند للأرشيف
                </button>
              </>
            )}
          </>
        }
      />

      <section className="stats-grid" aria-label="إحصائيات المكتب">
        <div className="stat-card">
          <div>
            <div className="stat-value">{stats.openCases}</div>
            <div className="stat-label">القضايا المفتوحة</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-success-bg)', color: 'var(--color-success-fg)' }}>
            <FolderOpen size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value">{stats.closedCases}</div>
            <div className="stat-label">القضايا المغلقة</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-neutral-bg)', color: 'var(--color-neutral-fg)' }}>
            <FolderCheck size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value">{stats.upcomingHearingsCount}</div>
            <div className="stat-label">الجلسات القادمة</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-navy-50)', color: 'var(--color-navy-700)' }}>
            <CalendarClock size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value" style={{ color: stats.overdueTasksCount > 0 ? 'var(--color-danger-fg)' : undefined }}>
              {stats.overdueTasksCount}
            </div>
            <div className="stat-label">المهام المتأخرة</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger-fg)' }}>
            <AlertTriangle size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value">{stats.totalDocuments}</div>
            <div className="stat-label">المستندات المؤرشفة</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-gold-100)', color: 'var(--color-gold-600)' }}>
            <Archive size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-value">{stats.totalClients}</div>
            <div className="stat-label">العملاء المسجلون</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--color-navy-50)', color: 'var(--color-navy-700)' }}>
            <Users size={22} />
          </div>
        </div>
      </section>

      <div className="dashboard-grid">
        {/* Upcoming Hearings */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <CalendarClock size={18} color="var(--color-navy-700)" />
              الجلسات القادمة
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('/hearings')}>
              عرض كل الجلسات
            </button>
          </div>
          <div className="card-body">
            {data.upcomingHearings.length === 0 ? (
              <EmptyState
                icon={<CalendarClock size={22} />}
                title="لا توجد جلسات قادمة"
                description="يمكنك جدولة جلسة جديدة من سجل الجلسات."
              />
            ) : (
              <div className="list-stack">
                {data.upcomingHearings.map((h) => (
                  <div key={h.id} className="list-row">
                    <div>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onNavigate(`/cases/${h.caseId}`)}
                      >
                        {h.caseNumber} — {h.caseTitle}
                      </button>
                      <div style={{ fontSize: '0.82rem', color: 'var(--color-ink-secondary)', marginTop: 3 }}>
                        {h.court}
                      </div>
                    </div>
                    <span className="badge badge-navy">{formatDateTimeAr(h.sessionDateTime)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Overdue Tasks */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <AlertTriangle size={18} color="var(--color-danger-fg)" />
              المهام المتأخرة
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('/tasks')}>
              إدارة المهام
            </button>
          </div>
          <div className="card-body">
            {data.overdueTasks.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 size={22} />}
                title="لا توجد مهام متأخرة"
                description="جميع المهام الحالية ضمن المواعيد المحددة."
              />
            ) : (
              <div className="list-stack">
                {data.overdueTasks.map((t) => (
                  <div key={t.id} className="list-row" style={{ borderColor: 'var(--color-danger-border)', background: 'var(--color-danger-bg)' }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{t.title}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-ink-secondary)', marginTop: 3 }}>
                        المسؤول: {t.assigneeName} • الاستحقاق: <strong style={{ color: 'var(--color-danger-fg)' }}>{formatDateAr(t.dueDate)}</strong>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <TaskPriorityBadge priority={t.priority} />
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleCompleteTask(t)}
                        >
                          <CheckCircle2 size={14} /> إنجاز
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Recent Documents */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <FileText size={18} color="var(--color-gold-600)" />
              آخر الملفات المضافة للأرشيف
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('/archive')}>
              فتح الأرشيف
            </button>
          </div>
          <div className="card-body">
            {data.recentDocuments.length === 0 ? (
              <EmptyState
                icon={<FileText size={22} />}
                title="لا توجد ملفات مضافة بعد"
                description="ابدأ بإضافة مستند تجريبي إلى الأرشيف."
              />
            ) : (
              <div className="list-stack">
                {data.recentDocuments.map((doc) => (
                  <div key={doc.id} className="list-row">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{doc.title}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-ink-secondary)', marginTop: 2 }}>
                        {doc.fileName} • {doc.docCategory}
                        {doc.clientName ? ` • ${doc.clientName}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="badge badge-gold">{doc.fileType}</span>
                      <span className="badge badge-neutral">{formatDateAr(doc.addedAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Open Cases Summary */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Briefcase size={18} color="var(--color-navy-700)" />
              القضايا المفتوحة حاليًا
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('/cases')}>
              كل القضايا
            </button>
          </div>
          <div className="card-body">
            {data.activeCases.length === 0 ? (
              <EmptyState
                icon={<Briefcase size={22} />}
                title="لا توجد قضايا مفتوحة"
                description="أضف قضية جديدة للبدء."
              />
            ) : (
              <div className="list-stack">
                {data.activeCases.map((cs) => (
                  <div key={cs.id} className="list-row">
                    <div>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onNavigate(`/cases/${cs.id}`)}
                      >
                        {cs.caseNumber} — {cs.title}
                      </button>
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-ink-secondary)', marginTop: 2 }}>
                        العميل: {cs.clientName} • المحامي: {cs.assignedLawyerName}
                      </div>
                    </div>
                    <CaseStatusBadge status={cs.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

