import { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../store';
import {
  smartSearch,
  fetchAutocomplete,
  fetchRecentSearches,
  saveRecentSearch,
  fetchQuerySuggestions,
  fetchRecommend,
  logAction,
} from '../api';
import { TrackCard } from '../components/TrackCard';
import { PlaylistBuilder } from '../components/PlaylistBuilder';
import type { Track } from '../types';

// ── Track Detail Panel ────────────────────────────────────────────────────────

interface TrackDetailProps {
  track: Track;
  onBack: () => void;
}

function TrackDetailPanel({ track, onBack }: TrackDetailProps) {
  const { authToken } = useStore();
  const [recs, setRecs] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchRecommend(track.track_key, 20, authToken)
      .then(data => setRecs(data.recommendations || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [track.track_key, authToken]);

  const title = track.title || track.track || track.track_name || '';
  const artist = track.artist || '';

  return (
    <div id="trackDetailPanel">
      <button className="track-detail-back" onClick={onBack}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
        뒤로
      </button>
      <div className="track-detail-hero">
        {track.cover_image_url && (
          <img src={track.cover_image_url} alt={title} className="track-detail-cover" />
        )}
        <div className="track-detail-info">
          <div className="track-detail-title">{title}</div>
          <div className="track-detail-artist">{artist}</div>
        </div>
      </div>
      {loading ? (
        <div className="search-loading-dots"><span/><span/><span/></div>
      ) : (
        <div className="search-entity-grid">
          {recs.map(r => (
            <TrackCard
              key={r.track_key}
              track={r}
              onOpenDetail={_t => {
                // nested detail navigation
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Search Tab ────────────────────────────────────────────────────────────────

interface Props {
  hidden: boolean;
}

function sampleTracks(tracks: Track[], n = 70): Track[] {
  if (!tracks || tracks.length <= n) return tracks || [];
  const shuffled = [...tracks].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, n);
}

export function SearchTab({ hidden }: Props) {
  const { lastMapData, authToken, lastFavorites } = useStore();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ entity: Track[]; mood: Track[]; query: string; suggestions?: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [homeTracks, setHomeTracks] = useState<Track[]>([]);
  const [autocomplete, setAutocomplete] = useState<string[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [querySuggestions, setQuerySuggestions] = useState<Array<{ query: string; tracks: Track[] }>>([]);

  // Navigation stack: 'home' | { type: 'detail'; track: Track }
  const [navStack, setNavStack] = useState<Array<{ type: 'detail'; track: Track }>>([]);

  const queryRef = useRef('');
  const inputRef = useRef<HTMLInputElement>(null);
  const acTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (lastMapData?.tracks) setHomeTracks(sampleTracks(lastMapData.tracks));
  }, [lastMapData]);

  // Load recent searches
  useEffect(() => {
    if (!authToken) return;
    fetchRecentSearches(authToken)
      .then(data => setRecentSearches(data.queries || []))
      .catch(() => {});
  }, [authToken]);

  // Load query suggestions on home
  useEffect(() => {
    if (!authToken || !lastFavorites.length) return;
    const favKeys = lastFavorites.slice(0, 20).map(f => f.track_key);
    fetchQuerySuggestions(favKeys, authToken)
      .then(data => setQuerySuggestions(data.suggestions || []))
      .catch(() => {});
  }, [authToken, lastFavorites]);

  const doSearch = useCallback(async (q: string) => {
    if (!q.trim()) { setResults(null); return; }
    setLoading(true);
    queryRef.current = q;
    try {
      const data = await smartSearch(q, authToken);
      if (queryRef.current !== q) return;
      setResults({
        entity: (data.entity_results || []).map(r => ({ ...r, _type: 'entity' as const })),
        mood: (data.mood_results || []).map(r => ({ ...r, _type: 'mood' as const })),
        query: q,
        suggestions: data.query_suggestions,
      });
      logAction('search', { query: q }, authToken);
      if (authToken) saveRecentSearch(q, authToken).catch(() => {});
    } catch (e) {
      console.error('search failed:', e);
    } finally {
      if (queryRef.current === q) setLoading(false);
    }
  }, [authToken]);

  // Debounce search
  useEffect(() => {
    if (!query) { setResults(null); setLoading(false); return; }
    const t = setTimeout(() => doSearch(query), 400);
    return () => clearTimeout(t);
  }, [query, doSearch]);

  // Autocomplete debounce 150ms
  useEffect(() => {
    if (acTimer.current) clearTimeout(acTimer.current);
    if (!query || query.length < 2) { setAutocomplete([]); return; }
    acTimer.current = setTimeout(async () => {
      try {
        const data = await fetchAutocomplete(query, authToken);
        setAutocomplete(data.suggestions || []);
      } catch { setAutocomplete([]); }
    }, 150);
    return () => { if (acTimer.current) clearTimeout(acTimer.current); };
  }, [query, authToken]);

  function openDetail(track: Track) {
    logAction('select_from_search', { selected_track_key: track.track_key }, authToken);
    setNavStack(s => [...s, { type: 'detail', track }]);
  }

  function navPop() {
    setNavStack(s => s.slice(0, -1));
  }

  const showHome = !query && !loading;
  const currentDetail = navStack.length > 0 ? navStack[navStack.length - 1] : null;

  return (
    <>
      {/* Search bar */}
      <div className={`search-interface${hidden ? ' hidden' : ''}`} id="initialSongInput">
        <div className="search-section">
          <div className="search-row">
            <input
              ref={inputRef}
              type="text"
              className="search-input"
              id="searchInput"
              placeholder="곡/아티스트/분위기 검색"
              value={query}
              onChange={e => { setQuery(e.target.value); setNavStack([]); }}
              onKeyDown={e => e.key === 'Escape' && setQuery('')}
            />
            {query && (
              <button
                className="search-clear-btn"
                id="searchClearBtn"
                onClick={() => { setQuery(''); setAutocomplete([]); setNavStack([]); }}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            )}
          </div>
          {/* Autocomplete */}
          {autocomplete.length > 0 && query && (
            <ul className="search-autocomplete-list">
              {autocomplete.map(s => (
                <li key={s}>
                  <button className="search-autocomplete-item" onClick={() => { setQuery(s); setAutocomplete([]); doSearch(s); }}>
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Body */}
      <div id="searchBody" className={hidden ? 'hidden' : ''}>
        {/* Detail panel nav */}
        {currentDetail && (
          <TrackDetailPanel track={currentDetail.track} onBack={navPop} />
        )}

        {!currentDetail && (
          <>
            {/* Back button (desktop) — only show when in search results with history */}
            {navStack.length > 0 && (
              <button className="track-detail-back" id="searchBackBtnDesktop" onClick={navPop}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6"/>
                </svg>
                뒤로
              </button>
            )}

            {/* Home state */}
            <div id="searchHome">
              {showHome && !homeTracks.length && (
                <p className="search-guide-text">음악을 검색하고 저장해서<br/>취향 지도를 만들어보세요</p>
              )}
              {showHome && !homeTracks.length && (
                <div className="search-loading-dots" id="searchLoadingDots">
                  <span/><span/><span/>
                </div>
              )}
              {showHome && homeTracks.length > 0 && (
                <>
                  {/* Query suggestions ("지금 이런 음악 어때요?") */}
                  {querySuggestions.length > 0 && (
                    <div className="query-suggest-section">
                      <div className="search-section-label">지금 이런 음악 어때요?</div>
                      <div className="query-suggest-list">
                        {querySuggestions.slice(0, 4).map(s => (
                          <button
                            key={s.query}
                            className="query-suggest-chip"
                            onClick={() => { setQuery(s.query); doSearch(s.query); }}
                          >
                            {s.query}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Recent searches */}
                  {recentSearches.length > 0 && (
                    <div className="recent-searches-section">
                      <div className="search-section-label">최근 검색</div>
                      <div className="recent-searches-list">
                        {recentSearches.slice(0, 8).map(q => (
                          <button
                            key={q}
                            className="recent-search-chip"
                            onClick={() => { setQuery(q); doSearch(q); }}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <PlaylistBuilder />
                  <div className="search-home-grid">
                    {homeTracks.map(track => (
                      <TrackCard
                        key={track.track_key}
                        track={track}
                        onSingleClick={t => openDetail(t)}
                        onOpenDetail={openDetail}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Search results */}
            <div id="searchResults" className={results && !loading ? '' : 'hidden'}>
              {results && !loading && (
                <>
                  {results.entity.length === 0 && results.mood.length === 0 && (
                    <p className="search-empty">검색 결과가 없습니다.</p>
                  )}
                  {results.entity.length > 0 && (
                    <>
                      <div className="search-section-label">검색 결과</div>
                      <div className="search-entity-grid">
                        {results.entity.map(r => (
                          <TrackCard
                            key={r.track_key}
                            track={r}
                            onSingleClick={t => openDetail(t)}
                            onOpenDetail={openDetail}
                          />
                        ))}
                      </div>
                    </>
                  )}
                  {results.mood.length > 0 && (
                    <>
                      {results.entity.length > 0 && <div className="search-results-divider" />}
                      <div className="search-section-label">'{results.query}' 키워드 검색 결과</div>
                      <div className="search-mood-grid">
                        {results.mood.map(r => (
                          <TrackCard
                            key={r.track_key}
                            track={r}
                            onSingleClick={t => openDetail(t)}
                            onOpenDetail={openDetail}
                          />
                        ))}
                      </div>
                    </>
                  )}
                  {/* Query suggestions in results */}
                  {results.suggestions && results.suggestions.length > 0 && (
                    <div className="query-suggest-in-results">
                      <div className="search-section-label">이런 검색어는 어때요?</div>
                      <div className="query-suggest-list">
                        {results.suggestions.map(s => (
                          <button key={s} className="query-suggest-chip" onClick={() => { setQuery(s); doSearch(s); }}>
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {loading && (
              <div className="search-loading-dots"><span/><span/><span/></div>
            )}
          </>
        )}
      </div>
    </>
  );
}
