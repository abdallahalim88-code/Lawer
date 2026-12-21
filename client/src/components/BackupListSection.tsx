import { useCallback, useEffect, useState } from 'react';
import type { BackupFileEntry, DbHealthReport } from '@shared/types';
import { ApiError, api } from '../services/api';

interface BackupListSectionProps {
  allowRestore?: boolean;
  onRestored?: (health: DbHealthReport, message: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupListSection({ allowRestore = false, onRestored }: BackupListSectionProps) {
  const [directory, setDirectory] = useState('');
  const [items, setItems] = useState<BackupFileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.backups.list();
      if (res && Array.isArray(res.items)) {
        setDirectory(res.directory ?? '');
        setItems(res.items);
      }
    } catch {
      // Keep quiet if running against a test mock without /api/system/backups
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  async function handleCreateSnapshot() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await api.backups.createNow();
      setItems(res.items);
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر إنشاء النسخة الاحتياطية');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadSaved(filename: string) {
    setError(null);
    try {
      await api.backups.downloadSaved(filename);
      setMessage(`تم تحميل النسخة الاحتياطية (${filename}) لحفظها خارج الجهاز.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تحميل النسخة الاحتياطية');
    }
  }

  async function handleRestoreSaved(filename: string) {
    if (
      !window.confirm(
        `هل تريد استعادة النسخة (${filename})؟ سيتم استبدال البيانات الحالية بمحتوى هذه النسخة مع الحفاظ على تفعيل الجهاز الجديد.`
      )
    ) {
      return;
    }
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await api.maintenance.restoreSavedBackup(filename);
      setMessage(res.message);
      onRestored?.(res.health, res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر استعادة النسخة الاحتياطية');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-md" style={{ marginTop: 14 }}>
      <div className="row-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <strong>النسخ الاحتياطي التلقائي اليومي (آخر 14 نسخة)</strong>
          {directory && (
            <div className="muted-caption" dir="ltr" style={{ marginTop: 2 }}>
              {directory}
            </div>
          )}
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateSnapshot} disabled={busy}>
            {busy ? 'جارٍ الحفظ...' : 'إنشاء نسخة فورية الآن'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadBackups()} disabled={loading}>
            تحديث القائمة
          </button>
        </div>
      </div>

      {message && (
        <div className="alert alert-success">
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-danger">
          <span>{error}</span>
        </div>
      )}

      {items.length === 0 ? (
        <p className="muted-caption">
          لا توجد نسخ تلقائية محفوظة بعد — يتم إنشاء نسخة يومية تلقائياً بمجرد بدء العمل، أو اضغط «إنشاء نسخة فورية الآن».
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>اسم النسخة</th>
                <th>النوع</th>
                <th>الحجم</th>
                <th>التاريخ</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.filename}>
                  <td dir="ltr" style={{ fontFamily: 'monospace', fontSize: '0.84rem' }}>
                    {item.filename}
                  </td>
                  <td>
                    <span className={`badge ${item.kind === 'auto' ? 'badge-navy' : 'badge-gold'}`}>
                      {item.kind === 'auto' ? 'تلقائي يومي' : 'يدوي'}
                    </span>
                  </td>
                  <td>{formatBytes(item.sizeBytes)}</td>
                  <td dir="ltr">{item.createdAt.slice(0, 16).replace('T', ' ')}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleDownloadSaved(item.filename)}
                      >
                        تحميل
                      </button>
                      {allowRestore && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void handleRestoreSaved(item.filename)}
                          disabled={busy}
                        >
                          استعادة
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
  );
}
