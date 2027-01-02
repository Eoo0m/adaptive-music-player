import type { ReactNode } from 'react';
import type { Track, QuerySuggestion } from '../types';

export function SearchGridCover({ track, children }: { track: Track; children?: ReactNode }) {
  const title = track.title || track.track || track.track_name || '';
  const artist = track.artist || '';

  return (
    <div className="search-grid-cover">
      {track.cover_image_url
        ? <img src={track.cover_image_url} alt={title} />
        : <div className="search-grid-cover-placeholder" />
      }
      <div className="search-grid-gradient" />
      <div className="search-grid-info">
        <div className="search-grid-title">{title}</div>
        <div className="search-grid-artist">{artist}</div>
      </div>
      {children}
    </div>
  );
}

// ── Query Suggest Banner Card (바닐라 query-suggest-card: 커버 스택 배너) ────

export function QuerySuggestSection({ suggestions, label, onChoose }: {
  suggestions: QuerySuggestion[];
  label?: string;
  onChoose: (suggestion: QuerySuggestion) => void;
}) {
  if (!suggestions.length) return null;
  return (
    <section className="query-suggest-section">
      {label && <div className="search-section-label search-home-label">{label}</div>}
      <div className="query-suggest-cards">
        {suggestions.slice(0, 3).map(s => (
          <QuerySuggestCard key={s.query} {...s} onClick={() => onChoose(s)} />
        ))}
      </div>
    </section>
  );
}

function QuerySuggestCard({ query, tracks, onClick }: QuerySuggestion & { onClick: () => void }) {
  const coverCount = typeof window !== 'undefined' && window.innerWidth < 600 ? 4 : 8;
  return (
    <button className="query-suggest-card" onClick={onClick}>
      <div className="query-suggest-cover-stack">
        {tracks.slice(0, coverCount).map((t, i) => (
          t.cover_image_url
            ? <img key={i} src={t.cover_image_url} alt="" onError={e => { (e.target as HTMLImageElement).style.background = '#e8e8e4'; }} />
            : <div key={i} style={{ flex: '1 1 0', background: '#e8e8e4' }} />
        ))}
      </div>
      <div className="query-suggest-query">{query}</div>
    </button>
  );
}
