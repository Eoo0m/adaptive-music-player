import { useEffect, useRef, useState } from 'react';
import { addFavorite, fetchPopularQueries, fetchQuerySuggestions, fetchRecommend, fetchTopTracks, removeFavorite, smartSearch } from '../api';
import { useStore } from '../store';
import { useQuerySuggestions } from '../hooks/useQuerySuggestions';
import type { Track, QuerySuggestion } from '../types';
import { CaroLogo } from './CaroLogo';
import { SearchField } from './SearchField';
import { QuerySuggestSection, SearchGridCover } from './SearchCards';
import { TrayCovers } from './TrayCovers';
import { GRID_SIZE, MIN_SAVES, initialCandidates, replaceCandidates, shuffledSlots, uniqueTracks } from './initialCandidates';
import './InitialBuilder.css';

function animateSave(logo: SVGSVGElement | null) {
  if (!logo || !logo.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // 연속으로 담으면 현재 회전각과 크기에서 이어서 시작한다.
  const { rotate, scale } = getComputedStyle(logo);
  const angle = parseFloat(rotate) || 0;
  const end = (Math.round(angle / 360) + 1) * 360;
  logo.getAnimations().forEach(animation => animation.cancel());
  logo.animate([
    { rotate: `${angle}deg`, scale: scale === 'none' ? '1' : scale, easing: 'cubic-bezier(.35,0,.68,.36)' },
    { rotate: `${angle + (end - angle) * .28}deg`, scale: '1.19', offset: .32, easing: 'cubic-bezier(.32,.37,.37,1)' },
    { rotate: `${end + 5}deg`, scale: '.96', offset: .8, easing: 'ease-in-out' },
    { rotate: `${end}deg`, scale: '1' },
  ], { duration: 760 });
}

function BuilderResults({ query, cached, saved, onPick }: {
  query: string;
  cached?: Track[];
  saved: Set<string>;
  onPick: (track: Track) => void;
}) {
  const token = useStore(s => s.authToken);
  const [results, setResults] = useState<Track[] | null>(null);
  const tracks = results ?? (cached?.length ? cached : null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      smartSearch(query, token).then(data => {
        if (!active) return;
        const entity = data.entity_results || [];
        const mood = data.mood_results || [];
        // 배너의 곡 순서를 유지하고 같은 분위기의 검색 결과를 이어 붙인다.
        setResults(cached
          ? uniqueTracks([...cached, ...mood, ...entity]).slice(0, 40)
          : uniqueTracks([...entity, ...mood]));
      }).catch(() => { if (active) setFailed(true); });
    }, cached ? 0 : 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, token, cached]);

  if (failed && !tracks?.length) return <p role="alert">검색 결과를 불러오지 못했어요.</p>;
  if (!tracks) return <div className="search-loading-dots"><span/><span/><span/></div>;
  if (!tracks.length) return <p>검색 결과가 없어요.</p>;
  return <>
    {tracks.map(t => (
      <button key={t.track_key} className="autocomplete-row" disabled={saved.has(t.track_key)}
        onClick={() => onPick(t)}>
        {t.cover_image_url && <img src={t.cover_image_url} alt="" />}
        <span>{t.title || t.track || t.track_name}<small>{t.artist}</small></span>
        {saved.has(t.track_key) ? '저장됨' : '+'}
      </button>
    ))}
    {cached && !results && !failed && <p role="status">더 불러오는 중…</p>}
  </>;
}

export function InitialBuilder({ onComplete }: { onComplete: (tracks: Track[]) => void }) {
  const { authToken, lastFavorites, toggleFavoriteOptimistic } = useStore();
  const [search, setSearch] = useState<string | QuerySuggestion>('');
  const query = typeof search === 'string' ? search : search.query;
  const [popular, setPopular] = useState<QuerySuggestion[]>([]);
  const [pool, setPool] = useState<Track[]>([]);
  const [candidates, setCandidates] = useState<Track[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(0);
  const saving = useRef(new Set<string>());
  const latestPick = useRef(0);
  const logoRef = useRef<SVGSVGElement>(null);
  const suggestions = useQuerySuggestions(lastFavorites, authToken);
  const [popularFallback, setPopularFallback] = useState(false);
  const saved = new Set(lastFavorites.map(t => t.track_key));
  const ready = saved.size >= MIN_SAVES;
  function complete() {
    const remaining = candidates.filter(t => !saved.has(t.track_key));
    onComplete(remaining.length ? remaining : lastFavorites);
  }

  useEffect(() => {
    let active = true;
    fetchTopTracks(1000).then(({ tracks }) => {
      if (!active) return;
      if (!tracks?.length) { setLoadFailed(true); return; }
      setPool(tracks);
      setCandidates(initialCandidates(tracks, useStore.getState().lastFavorites));
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    fetchPopularQueries().then(data => {
      if (active) setPopular(data.suggestions);
    }).catch(() => { if (active) setPopularFallback(true); });
    return () => { active = false; };
  }, []);

  // 인기 키워드 API가 없는 서버에서는 인기곡으로 기존 홈 추천을 요청한다.
  useEffect(() => {
    if (!popularFallback || !pool.length) return;
    let active = true;
    fetchQuerySuggestions(pool.slice(0, 40).map(t => t.track_key), authToken)
      .then(data => { if (active) setPopular(data.suggestions); })
      .catch(() => {});
    return () => { active = false; };
  }, [popularFallback, pool, authToken]);

  async function toggle(track: Track) {
    const key = track.track_key;
    if (saving.current.has(key)) return;
    const removing = saved.has(key);
    setError('');
    saving.current.add(key);
    setPending(n => n + 1);
    toggleFavoriteOptimistic(track);
    try {
      if (authToken) {
        if (removing) await removeFavorite(key, authToken);
        else await addFavorite(key, authToken);
      } else {
        sessionStorage.setItem('caro:guestFavorites', JSON.stringify(useStore.getState().lastFavorites));
      }
    } catch {
      toggleFavoriteOptimistic(track);
      setError('저장 변경에 실패했어요. 다시 시도해 주세요.');
      return;
    } finally {
      saving.current.delete(key);
      setPending(n => n - 1);
    }
    if (!removing) animateSave(logoRef.current);
  }

  async function pick(track: Track) {
    if (saved.has(track.track_key) || saving.current.has(track.track_key)) return;
    setSearch('');
    const request = ++latestPick.current;
    const [, result] = await Promise.all([
      toggle(track),
      fetchRecommend(track.track_key, 40, authToken).catch(() => null),
    ]);
    const favorites = useStore.getState().lastFavorites;
    // 연속으로 여러 곡을 골라도 마지막으로 누른 곡의 추천만 반영한다.
    if (request !== latestPick.current || !favorites.some(t => t.track_key === track.track_key)) return;
    const order = shuffledSlots();
    setCandidates(prev => replaceCandidates(prev, favorites, result?.recommendations || [], pool, order));
  }

  return (
    <main className="initial-builder">
      <div className="builder-content">
        <header>
          <h1 aria-label="Caro"><CaroLogo ref={logoRef} size={88} /></h1>
          <SearchField query={query} onChange={setSearch}>
            {query.trim() && (
              <BuilderResults key={typeof search === 'string' ? `input:${query}` : `banner:${query}`} query={query.trim()} saved={saved} onPick={pick}
                cached={typeof search === 'string' ? undefined : search.tracks} />
            )}
          </SearchField>
        </header>
        <h2 className="search-section-label">좋아하는 곡을 {MIN_SAVES}곡 이상 골라주세요</h2>
        <QuerySuggestSection
          suggestions={suggestions.length ? suggestions : popular}
          onChoose={setSearch}
        />
        {loadFailed && <button className="recent-search-chip" onClick={() => {
          setLoadFailed(false); setAttempt(n => n + 1);
        }}>인기곡 다시 불러오기</button>}
        <div className="search-home-grid">
          {!pool.length && !loadFailed && Array.from({ length: GRID_SIZE }, (_, i) =>
            <div key={i} className="search-skeleton-card" />)}
          {candidates.map(t => (
            <button className="search-grid-card" key={t.track_key} disabled={saved.has(t.track_key)}
              onClick={() => pick(t)}>
              <SearchGridCover track={t}>
                {saved.has(t.track_key) && <span className="builder-check">✓</span>}
              </SearchGridCover>
            </button>
          ))}
        </div>
      </div>
      <footer className="builder-tray">
        {error && <p role="alert">{error}</p>}
        <div className="ct-body">
          <TrayCovers tracks={lastFavorites} slots={MIN_SAVES} onRemove={toggle} />
          <span className="ct-count-label" aria-live="polite">{saved.size} / {MIN_SAVES}곡</span>
          <button className="ct-create-btn" disabled={!ready || pending > 0}
            onClick={complete}>완료</button>
        </div>
      </footer>
    </main>
  );
}
