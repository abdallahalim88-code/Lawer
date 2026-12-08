import { useEffect, useRef, useState } from 'react';
import { Briefcase, ClipboardList, FileSignature, FileText, Search, Users, X } from 'lucide-react';
import type { GlobalSearchResults } from '@shared/types';
import { api } from '../services/api';

interface GlobalSearchBarProps {
  onNavigate: (path: string) => void;
}

export function GlobalSearchBar({ onNavigate }: GlobalSearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResults | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await api.globalSearch(trimmed);
        setResults(data);
        setOpen(true);
      } catch {
        setResults(null);
      } finally {
        setLoading(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [query]);

  const hasMatches =
    results &&
    (results.clients.length > 0 ||
      results.cases.length > 0 ||
      results.documents.length > 0 ||
      (results.poas?.length ?? 0) > 0 ||
      (results.adminWorks?.length ?? 0) > 0);

  const navigateAndClose = (path: string) => {
    setOpen(false);
    onNavigate(path);
  };

  return (
    <div className="global-search-wrapper" ref={containerRef}>
      <div className="global-search-input-box">
        <Search size={17} color="var(--color-ink-muted)" />
        <input
          ref={inputRef}
          type="text"
          className="global-search-input"
          placeholder="بحث عام سريع عن العملاء، القضايا، والمستندات..."
          aria-label="بحث عام سريع"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (results) setOpen(true);
          }}
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults(null);
              setOpen(false);
            }}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 2 }}
            aria-label="مسح البحث"
          >
            <X size={15} color="var(--color-ink-muted)" />
          </button>
        ) : (
          <span className="kbd-hint">Ctrl+K</span>
        )}
      </div>

      {open && (
        <div className="global-search-dropdown" role="listbox" aria-label="نتائج البحث العام">
          {loading && (
            <div style={{ padding: 14, textAlign: 'center', color: 'var(--color-ink-muted)' }}>
              جارٍ البحث...
            </div>
          )}

          {!loading && !hasMatches && (
            <div style={{ padding: 16, textAlign: 'center', color: 'var(--color-ink-secondary)', fontSize: '0.88rem' }}>
              لا توجد نتائج مطابقة لعبارة "{query}"
            </div>
          )}

          {!loading && results && results.clients.length > 0 && (
            <div>
              <div className="search-group-title">العملاء ({results.clients.length})</div>
              {results.clients.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="search-result-item"
                  onClick={() => navigateAndClose(`/clients?search=${encodeURIComponent(c.fileNumber)}`)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Users size={15} color="var(--color-navy-700)" />
                    <span>{c.name}</span>
                  </span>
                  <span className="badge badge-neutral">{c.fileNumber}</span>
                </button>
              ))}
            </div>
          )}

          {!loading && results && results.cases.length > 0 && (
            <div>
              <div className="search-group-title">القضايا ({results.cases.length})</div>
              {results.cases.map((cs) => (
                <button
                  key={cs.id}
                  type="button"
                  className="search-result-item"
                  onClick={() => navigateAndClose(`/cases/${cs.id}`)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Briefcase size={15} color="var(--color-gold-600)" />
                    <span>{cs.title}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {cs.paperFileNumber && (
                      <span className="badge badge-gold">فايل {cs.paperFileNumber}</span>
                    )}
                    <span className="badge badge-navy">{cs.caseNumber}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {!loading && results && (results.poas?.length ?? 0) > 0 && (
            <div>
              <div className="search-group-title">التوكيلات ({results.poas!.length})</div>
              {results.poas!.map((poa) => (
                <button
                  key={poa.id}
                  type="button"
                  className="search-result-item"
                  onClick={() => navigateAndClose(`/poa?search=${encodeURIComponent(poa.poaNumber)}`)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileSignature size={15} color="var(--color-navy-700)" />
                    <span>{poa.clientName} — {poa.poaType}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {poa.paperFileNumber && (
                      <span className="badge badge-gold">فايل {poa.paperFileNumber}</span>
                    )}
                    <span className="badge badge-navy">{poa.poaNumber}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {!loading && results && (results.adminWorks?.length ?? 0) > 0 && (
            <div>
              <div className="search-group-title">الأعمال الإدارية ({results.adminWorks!.length})</div>
              {results.adminWorks!.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className="search-result-item"
                  onClick={() => navigateAndClose('/admin-works')}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ClipboardList size={15} color="var(--color-gold-600)" />
                    <span>{w.title}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {w.paperFileNumber && (
                      <span className="badge badge-gold">فايل {w.paperFileNumber}</span>
                    )}
                    <span className="badge badge-neutral">{w.workNumber}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {!loading && results && results.documents.length > 0 && (
            <div>
              <div className="search-group-title">المستندات ({results.documents.length})</div>
              {results.documents.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  className="search-result-item"
                  onClick={() => navigateAndClose(`/archive?search=${encodeURIComponent(doc.title)}`)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileText size={15} color="var(--color-success-fg)" />
                    <span>{doc.title}</span>
                  </span>
                  <span className="badge badge-gold">{doc.fileType}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
