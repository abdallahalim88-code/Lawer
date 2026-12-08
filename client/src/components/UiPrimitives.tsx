import React from 'react';
import {
  CASE_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  USER_ROLE_LABELS,
  type CaseStatus,
  type TaskPriority,
  type TaskStatus,
  type UserRole
} from '@shared/types';

export function PageHeader({
  title,
  subtitle,
  actions
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <h2 className="page-title">{title}</h2>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function FormField({
  label,
  required,
  error,
  fullSpan,
  children
}: {
  label: string;
  required?: boolean;
  error?: string;
  fullSpan?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`form-field ${fullSpan ? 'full-span' : ''}`}>
      <label className="form-label">
        {label}
        {required && <span className="required-star">*</span>}
      </label>
      {children}
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}

export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  const variant = status === 'open' ? 'success' : status === 'pending' ? 'warning' : 'neutral';
  return <span className={`badge badge-${variant}`}>{CASE_STATUS_LABELS[status]}</span>;
}

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  const variant = priority === 'high' ? 'danger' : priority === 'medium' ? 'warning' : 'neutral';
  return <span className={`badge badge-${variant}`}>{TASK_PRIORITY_LABELS[priority]}</span>;
}

export function TaskStatusBadge({ status, isOverdue }: { status: TaskStatus; isOverdue?: boolean }) {
  if (isOverdue && status !== 'done') {
    return <span className="badge badge-danger">متأخرة</span>;
  }
  const variant = status === 'done' ? 'success' : status === 'in_progress' ? 'navy' : 'neutral';
  return <span className={`badge badge-${variant}`}>{TASK_STATUS_LABELS[status]}</span>;
}

export function RoleBadge({ role }: { role: UserRole }) {
  const variant = role === 'admin' ? 'gold' : role === 'lawyer' ? 'navy' : 'neutral';
  return <span className={`badge badge-${variant}`}>{USER_ROLE_LABELS[role]}</span>;
}
