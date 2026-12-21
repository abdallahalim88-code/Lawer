export function formatDateAr(isoDate: string | undefined | null): string {
  if (!isoDate) return '—';
  const datePart = isoDate.slice(0, 10);
  const parsed = new Date(`${datePart}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  }).format(parsed);
}

export function formatDateTimeAr(isoDateTime: string | undefined | null): string {
  if (!isoDateTime) return '—';
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) return isoDateTime;
  return new Intl.DateTimeFormat('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(parsed);
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return 'ملف وصفي تجريبي';
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} م.ب`;
}

export function detectFileTypeFromName(fileName: string): string {
  const parts = fileName.trim().split('.');
  if (parts.length > 1) {
    const ext = parts[parts.length - 1].toUpperCase();
    if (ext) return ext.slice(0, 8);
  }
  return 'PDF';
}

export function todayInputDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
