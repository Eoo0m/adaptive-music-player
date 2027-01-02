import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fetchAutocomplete } from '../api';
import { useStore } from '../store';

interface SearchFieldProps {
  query: string;
  onChange: (query: string) => void;
  action?: ReactNode;
  children?: ReactNode;
}

export function SearchField({ query, onChange, action, children }: SearchFieldProps) {
  const token = useStore(s => s.authToken);
  const field = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState('');
  const [completions, setCompletions] = useState<string[]>([]);
  const suggestions = typed === query ? completions : [];
  const inline = Boolean(children);

  useEffect(() => {
    if (typed !== query || query.trim().length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      fetchAutocomplete(query, token)
        .then(data => { if (active) setCompletions(data.suggestions || []); })
        .catch(() => { if (active) setCompletions([]); });
    }, 150);
    return () => { active = false; clearTimeout(timer); };
  }, [query, token, typed]);

  function close() {
    setTyped('');
    setCompletions([]);
  }

  useEffect(() => {
    if (!query) return;
    function outside(e: PointerEvent) {
      if (field.current?.contains(e.target as Node)) return;
      close();
      if (inline) onChange('');
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [query, inline, onChange]);

  function submit(value: string) {
    close();
    onChange(value);
  }

  return (
    <div className="search-section" ref={field}>
      <div className="search-row">
        <div className="search-input-wrapper">
          <input
            type="text" className="search-input" id="searchInput" autoComplete="off"
            placeholder="곡/아티스트/분위기 검색" aria-label="곡/아티스트/분위기 검색"
            value={query}
            onChange={e => {
              setCompletions([]);
              setTyped(e.target.value);
              onChange(e.target.value);
            }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') { close(); onChange(''); }
              if (e.key === 'Enter') submit(query);
            }}
          />
          {query && (
            <button className="search-clear-btn" id="searchClearBtn" aria-label="검색 지우기"
              onClick={() => { close(); onChange(''); }}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          )}
        </div>
        {action}
      </div>
      {query && (suggestions.length > 0 || children) && (
        <div id="searchAutocomplete" className="search-autocomplete">
          {suggestions.slice(0, children ? 3 : 8).map((s, i) => (
            <div key={s}>
              {i > 0 && <div className="autocomplete-divider" />}
              <button className="autocomplete-row" onClick={() => submit(s)}>
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <span>{s}</span>
              </button>
            </div>
          ))}
          {children}
        </div>
      )}
    </div>
  );
}
