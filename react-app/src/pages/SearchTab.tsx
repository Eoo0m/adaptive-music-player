import { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../store';
import { useMusicKit } from '../hooks/useMusicKit';
import {
  smartSearch,
  fetchAutocomplete,
  fetchRecentSearches,
  saveRecentSearch,
  fetchQuerySuggestions,
  fetchRecommend,
  logAction,
  addFavorite,
  removeFavorite,
  API_BASE,
} from '../api';
import { ctToggleTrack, ctIsInTray, ctIsOpen, ctSetOpen, ctSubscribe } from '../components/CollectionTray';
import { openCommentModal, openCollectionModal } from '../components/GlobalModals';
import type { Track } from '../types';

// ── Search Grid Card (바닐라 search-grid-card: 정사각형 커버 카드) ───────────

interface SearchGridCardProps {
  track: Track;
  onClick: (track: Track) => void;
  onOpenDetail: (track: Track) => void;
}

function SearchGridCard({ track, onClick, onOpenDetail }: SearchGridCardProps) {
  const { lastFavorites, authToken, toggleFavoriteOptimistic } = useStore();
  const [inTray, setInTray] = useState(() => ctIsInTray(track.track_key));
  const [trayOpen, setTrayOpen] = useState(() => ctIsOpen());
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isFav = lastFavorites.some(f => f.track_key === track.track_key);
  const title = track.title || track.track || track.track_name || '';
  const artist = track.artist || '';

  useEffect(() => {
    return ctSubscribe(() => {
      setInTray(ctIsInTray(track.track_key));
      setTrayOpen(ctIsOpen());
    });
  }, [track.track_key]);

  // 메뉴 외부 클릭 시 닫기
  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  async function handleFav(e: React.MouseEvent) {
    e.stopPropagation();
    if (!authToken) { alert('로그인 후 이용할 수 있습니다.'); return; }
    const wasInFav = lastFavorites.some(f => f.track_key === track.track_key);
    toggleFavoriteOptimistic(track);
    try {
      if (wasInFav) await removeFavorite(track.track_key, authToken);
      else await addFavorite(track.track_key, authToken);
    } catch { toggleFavoriteOptimistic(track); }
  }

  function handleCtAdd(e: React.MouseEvent) {
    e.stopPropagation();
    ctToggleTrack(track);
    setInTray(ctIsInTray(track.track_key));
  }

  function handleMenuFav(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen(false);
    handleFav(e);
  }

  function handleMenuAddToCollection(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen(false);
    openCollectionModal(track);
  }

  function handleMenuViewDetail(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen(false);
    onOpenDetail(track);
  }

  return (
    <div className="search-grid-card" onClick={() => onClick(track)}>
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
        {/* 하트와 + 버튼은 같은 위치 — trayOpen 상태에 따라 하나만 렌더 */}
        {trayOpen ? (
          <button
            className={`cover-action-btn ct-add-btn${inTray ? ' in-tray' : ''}`}
            onClick={handleCtAdd}
          >
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              {inTray
                ? <line x1="5" y1="12" x2="19" y2="12"/>
                : <><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></>
              }
            </svg>
          </button>
        ) : (
          <button
            className={`cover-action-btn search-grid-heart${isFav ? ' favorited' : ''}`}
            onClick={handleFav}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
            </svg>
          </button>
        )}
        <button
          className="cover-action-btn search-grid-dots"
          onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
        >
          <span/><span/><span/>
        </button>
      </div>
      {/* 메뉴는 search-grid-card 기준 absolute (overflow: visible) */}
      {menuOpen && (
        <div className="track-context-menu" ref={menuRef} onClick={e => e.stopPropagation()}>
          <button className="track-context-item" onClick={handleMenuViewDetail}>추천 보기</button>
          <button className="track-context-item" onClick={handleMenuFav}>
            {isFav ? '저장 취소' : '저장하기'}
          </button>
          <button className="track-context-item" onClick={handleMenuAddToCollection}>컬렉션에 추가</button>
          <button className="track-context-item" onClick={e => { e.stopPropagation(); setMenuOpen(false); openCommentModal(track); }}>코멘트 달기</button>
        </div>
      )}
    </div>
  );
}

// ── Query Suggest Banner Card (바닐라 query-suggest-card: 커버 스택 배너) ────

interface QuerySuggestCardProps {
  query: string;
  tracks: Track[];
  onClick: () => void;
}

function QuerySuggestCard({ query, tracks, onClick }: QuerySuggestCardProps) {
  const coverCount = typeof window !== 'undefined' && window.innerWidth < 600 ? 4 : 8;
  return (
    <div className="query-suggest-card" onClick={onClick}>
      <div className="query-suggest-cover-stack">
        {tracks.slice(0, coverCount).map((t, i) => (
          t.cover_image_url
            ? <img key={i} src={t.cover_image_url} alt="" onError={e => { (e.target as HTMLImageElement).style.background = '#e8e8e4'; }} />
            : <div key={i} style={{ flex: '1 1 0', background: '#e8e8e4' }} />
        ))}
      </div>
      <div className="query-suggest-query">{query}</div>
    </div>
  );
}

// ── Track Detail Panel ────────────────────────────────────────────────────────

interface TrackDetailProps {
  track: Track;
  onBack: () => void;
  onOpenDetail: (track: Track) => void;
}

function TrackDetailPanel({ track, onBack, onOpenDetail }: TrackDetailProps) {
  const { authToken, lastFavorites, toggleFavoriteOptimistic } = useStore();
  const { play } = useMusicKit();
  const [recs, setRecs] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isFav = lastFavorites.some(f => f.track_key === track.track_key);

  useEffect(() => {
    setLoading(true);
    fetchRecommend(track.track_key, 48, authToken)
      .then(data => setRecs(data.recommendations || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [track.track_key, authToken]);

  async function handleFav(e: React.MouseEvent) {
    e.stopPropagation();
    if (!authToken) { alert('로그인 후 이용할 수 있습니다.'); return; }
    const wasInFav = lastFavorites.some(f => f.track_key === track.track_key);
    toggleFavoriteOptimistic(track);
    try {
      if (wasInFav) await removeFavorite(track.track_key, authToken);
      else await addFavorite(track.track_key, authToken);
    } catch { toggleFavoriteOptimistic(track); }
  }

  function handlePlay() {
    play(track);
    logAction('play', { track_key: track.track_key }, authToken);
  }

  async function handleCommentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim() || !authToken) return;
    setSubmitting(true);
    try {
      await fetch(`${API_BASE}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ track_key: track.track_key, body: comment.trim() }),
      });
      setComment('');
    } catch { /* noop */ }
    setSubmitting(false);
  }

  const title = track.title || track.track || track.track_name || '';
  const artist = track.artist || '';

  return (
    <div>
      {/* 헤더 카드: 뒤로 + 커버 + 제목/아티스트 + 버튼 */}
      <div className="track-detail-hero-card">
        <button className="track-detail-back" onClick={onBack}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
          뒤로
        </button>
        <div className="track-detail-selected">
          {track.cover_image_url
            ? <img src={track.cover_image_url} alt={title} className="track-detail-selected-cover" />
            : <div className="track-detail-selected-cover" />
          }
          <div className="track-detail-selected-info">
            <div className="track-detail-selected-title">{title}</div>
            <div className="track-detail-selected-artist">{artist}</div>
          </div>
          <div className="track-detail-actions">
            <button className="track-detail-action-btn" onClick={handlePlay} title="재생">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
            </button>
            <button className={`track-detail-action-btn${isFav ? ' favorited' : ''}`} onClick={handleFav} title="저장">
              <svg viewBox="0 0 24 24" width="16" height="16" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
            <button className="track-detail-action-btn" title="더보기">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>
              </svg>
            </button>
          </div>
        </div>

        {/* 코멘트 입력 */}
        <form className="track-detail-comment-form" onSubmit={handleCommentSubmit}>
          <input
            className="track-detail-comment-input"
            placeholder="코멘트 달기"
            value={comment}
            onChange={e => setComment(e.target.value)}
            disabled={submitting}
          />
        </form>
      </div>

      {/* 유사한 곡 */}
      <div className="track-detail-similar-label">유사한 곡</div>
      {loading ? (
        <div className="search-skeleton-grid">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="search-skeleton-card" />
          ))}
        </div>
      ) : (
        <div className="track-detail-similar-grid">
          {recs.map(r => (
            <SearchGridCard
              key={r.track_key}
              track={r}
              onClick={onOpenDetail}
              onOpenDetail={onOpenDetail}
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
  const { lastMapData, authToken, lastFavorites, currentUser } = useStore();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ entity: Track[]; mood: Track[]; query: string; suggestions?: { query: string; tracks: Track[] }[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [homeTracks, setHomeTracks] = useState<Track[]>([]);
  const [autocomplete, setAutocomplete] = useState<string[]>([]);
  const [_recentSearches, setRecentSearches] = useState<string[]>([]);
  const [querySuggestions, setQuerySuggestions] = useState<Array<{ query: string; tracks: Track[] }>>([]);
  const [ctOpen, setCtOpen] = useState(() => ctIsOpen());
  // Subscribe to CollectionTray open state
  useEffect(() => {
    return ctSubscribe(() => {
      setCtOpen(ctIsOpen());
    });
  }, []);

  // Navigation stack: 'home' | { type: 'detail'; track: Track }
  const [navStack, setNavStack] = useState<Array<{ type: 'detail'; track: Track }>>([]);

  const queryRef = useRef('');
  const inputRef = useRef<HTMLInputElement>(null);
  const acTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipAcRef = useRef(false);

  useEffect(() => {
    if (lastMapData?.tracks) setHomeTracks(sampleTracks(lastMapData.tracks));
  }, [lastMapData]);

  // 검색탭 버튼 재클릭 시 초기화
  useEffect(() => {
    function handleReset() {
      setQuery('');
      setResults(null);
      setAutocomplete([]);
      setNavStack([]);
    }
    window.addEventListener('caro:resetSearch', handleReset);
    return () => window.removeEventListener('caro:resetSearch', handleReset);
  }, []);

  // Load recent searches
  useEffect(() => {
    if (!authToken) return;
    fetchRecentSearches(authToken)
      .then(data => setRecentSearches(data.queries || []))
      .catch(() => {});
  }, [authToken]);

  // Load query suggestions on home (바닐라: favKeys 최대 40개)
  useEffect(() => {
    if (!authToken || !lastFavorites.length) return;
    const favKeys = lastFavorites.slice(0, 40).map(f => f.track_key);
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
      setLoading(false);
    }
  }, [authToken]);

  // Debounce search
  useEffect(() => {
    if (!query) { setResults(null); setLoading(false); return; }
    const t = setTimeout(() => doSearch(query), 400);
    return () => clearTimeout(t);
  }, [query, doSearch]);

  // Autocomplete debounce 150ms — 타이핑할 때만 (skipAcRef=true면 스킵)
  useEffect(() => {
    if (acTimer.current) clearTimeout(acTimer.current);
    if (skipAcRef.current) { skipAcRef.current = false; return; }
    if (!query || query.length < 2) { setAutocomplete([]); return; }
    acTimer.current = setTimeout(async () => {
      try {
        const data = await fetchAutocomplete(query, authToken);
        setAutocomplete(data.suggestions || []);
      } catch { setAutocomplete([]); }
    }, 150);
    return () => { if (acTimer.current) clearTimeout(acTimer.current); };
  }, [query, authToken]);

  // 바깥 클릭 시 자동완성 닫기
  useEffect(() => {
    if (!autocomplete.length) return;
    function handleClick(e: MouseEvent) {
      const el = document.getElementById('searchAutocomplete');
      const input = document.getElementById('searchInput');
      if (el && !el.contains(e.target as Node) && input && !input.contains(e.target as Node)) {
        setAutocomplete([]);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [autocomplete.length]);

  function openDetail(track: Track) {
    logAction('select_from_search', { selected_track_key: track.track_key }, authToken);
    setNavStack(s => [...s, { type: 'detail', track }]);
  }

  function navPop() {
    setNavStack(s => s.slice(0, -1));
  }

  const currentDetail = navStack.length > 0 ? navStack[navStack.length - 1] : null;

  return (
    <>
      {/* Search bar */}
      <div className={`search-interface${hidden ? ' hidden' : ''}`} id="initialSongInput">
        <div className="search-section">
          <div className="search-row">
            <div className="search-input-wrapper">
              <input
                ref={inputRef}
                type="text"
                className="search-input"
                id="searchInput"
                placeholder="곡/아티스트/분위기 검색"
                value={query}
                onChange={e => { setQuery(e.target.value); setNavStack([]); }}
                onKeyDown={e => {
                  if (e.key === 'Escape') setQuery('');
                  if (e.key === 'Enter') { skipAcRef.current = true; setAutocomplete([]); }
                }}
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
            {/* ct-pill: 컬렉션 트레이 열기 버튼 (바닐라 검색창 옆 pill) */}
            <button
              className={`ct-pill${ctOpen ? ' ct-pill-open' : ''}`}
              id="ctPill"
              onClick={() => ctSetOpen(!ctOpen)}
              title="컬렉션 만들기"
            >
              <div className="ct-pill-covers" id="ctPillCovers" />
              <svg className="ct-pill-plus" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
          </div>
          {/* Autocomplete */}
          {autocomplete.length > 0 && query && (
            <div id="searchAutocomplete" className="search-autocomplete">
              {autocomplete.map((s, i) => (
                <div key={s}>
                  {i > 0 && <div className="autocomplete-divider" />}
                  <div className="autocomplete-row" onClick={() => { skipAcRef.current = true; setQuery(s); setAutocomplete([]); doSearch(s); }}>
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                    <span>{s}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      <div id="searchBody" className={hidden ? 'hidden' : ''}>
        {/* Detail panel — 항상 DOM에 있고 hidden으로 토글 (바닐라 동일) */}
        <div id="trackDetailPanel" className={currentDetail ? '' : 'hidden'}>
          {currentDetail && (
            <TrackDetailPanel track={currentDetail.track} onBack={navPop} onOpenDetail={openDetail} />
          )}
        </div>

        <div className={currentDetail ? 'hidden' : ''}>
            {/* Home: 쿼리 없을 때만 표시 */}
            <div id="searchHome" className={query ? 'hidden' : ''}>
              {!homeTracks.length && (
                <p className="search-guide-text">음악을 검색하고 저장해서<br/>취향 지도를 만들어보세요</p>
              )}
              {homeTracks.length > 0 && (
                <>
                  {querySuggestions.length > 0 && (
                    <div className="query-suggest-section">
                      <div className="search-section-label search-home-label">지금 이런 음악 어때요?</div>
                      <div className="query-suggest-cards">
                        {querySuggestions.slice(0, 3).map(s => (
                          <QuerySuggestCard
                            key={s.query}
                            query={s.query}
                            tracks={s.tracks}
                            onClick={() => { skipAcRef.current = true; setQuery(s.query); setAutocomplete([]); doSearch(s.query); }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="search-section-label search-home-label">
                    {currentUser?.display_name
                      ? `${currentUser.display_name}님을 위한 추천`
                      : '취향 기반 추천'}
                  </div>
                  <div className="search-home-grid">
                    {homeTracks.map(track => (
                      <SearchGridCard
                        key={track.track_key}
                        track={track}
                        onClick={t => openDetail(t)}
                        onOpenDetail={openDetail}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* 검색 로딩 dots */}
            {loading && (
              <div className="search-loading-dots"><span/><span/><span/></div>
            )}

            {/* Search results: 쿼리 있고 로딩 끝나면 표시 */}
            <div id="searchResults" className={query && !loading ? '' : 'hidden'}>
              {results ? (
                <>
                  {results.entity.length === 0 && results.mood.length === 0 && (
                    <p className="search-empty">검색 결과가 없습니다.</p>
                  )}
                  {results.suggestions && results.suggestions.length > 0 && (
                    <div className="query-suggest-section">
                      <div className="search-section-label">이런 음악도 찾아보세요</div>
                      <div className="query-suggest-cards">
                        {results.suggestions.map(s => (
                          <QuerySuggestCard
                            key={s.query}
                            query={s.query}
                            tracks={s.tracks}
                            onClick={() => { skipAcRef.current = true; setQuery(s.query); setAutocomplete([]); doSearch(s.query); }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                  {results.entity.length > 0 && (
                    <>
                      <div className="search-section-label">검색 결과</div>
                      <div className="search-entity-grid">
                        {results.entity.map(r => (
                          <SearchGridCard
                            key={r.track_key}
                            track={r}
                            onClick={t => openDetail(t)}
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
                          <SearchGridCard
                            key={r.track_key}
                            track={r}
                            onClick={t => openDetail(t)}
                            onOpenDetail={openDetail}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </>
              ) : null}
            </div>
        </div>
      </div>
    </>
  );
}
