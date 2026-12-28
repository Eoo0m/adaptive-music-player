import { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../store';
import { apiFetch, logAction } from '../api';
import { TrackCard } from '../components/TrackCard';

const API_BASE = 'https://api.caromusic.kr';

// 취향지도 트랙에서 70개 랜덤 샘플
function sampleTracks(tracks, n = 70) {
    if (!tracks || tracks.length <= n) return tracks || [];
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, n);
}

export function SearchTab() {
    const { lastMapData, authToken } = useStore();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState(null); // null = home, [] = no results
    const [loading, setLoading] = useState(false);
    const [homeTracks, setHomeTracks] = useState([]);
    const queryRef = useRef('');
    const inputRef = useRef(null);

    // 홈 그리드: lastMapData에서 샘플링
    useEffect(() => {
        if (lastMapData?.tracks) {
            setHomeTracks(sampleTracks(lastMapData.tracks));
        }
    }, [lastMapData]);

    const search = useCallback(async (q) => {
        if (!q.trim()) { setResults(null); return; }
        setLoading(true);
        queryRef.current = q;
        try {
            const data = await apiFetch(`/search/smart?q=${encodeURIComponent(q)}`, {
                headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
            });
            if (queryRef.current !== q) return; // stale
            const entity = (data.entity_results || []).map(r => ({ ...r, _type: 'entity' }));
            const mood = (data.mood_results || []).map(r => ({ ...r, _type: 'mood' }));
            setResults({ entity, mood, query: q });
            logAction('search', { query: q });
        } catch (e) {
            console.error('search failed:', e);
        } finally {
            if (queryRef.current === q) setLoading(false);
        }
    }, [authToken]);

    // debounce
    useEffect(() => {
        if (!query) { setResults(null); setLoading(false); return; }
        const t = setTimeout(() => search(query), 400);
        return () => clearTimeout(t);
    }, [query]);

    const showHome = !query && !loading;

    return (
        <div className="search-tab" id="initialSongInput">
            <div className="search-bar-wrap">
                <input
                    ref={inputRef}
                    className="search-input"
                    placeholder="곡, 아티스트, 무드 검색"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
                />
                {query && (
                    <button className="search-clear-btn" onClick={() => setQuery('')}>✕</button>
                )}
            </div>

            <div className="search-body" id="searchBody">
                {loading && (
                    <div className="search-loading-dots">
                        <span /><span /><span />
                    </div>
                )}

                {showHome && (
                    <div id="searchHome">
                        {homeTracks.length > 0 ? (
                            <div className="search-home-grid">
                                {homeTracks.map((track) => (
                                    <TrackCard key={track.track_key} track={track} />
                                ))}
                            </div>
                        ) : (
                            <div className="search-loading-dots">
                                <span /><span /><span />
                            </div>
                        )}
                    </div>
                )}

                {results && !loading && (
                    <div id="searchResults">
                        {results.entity.length === 0 && results.mood.length === 0 && (
                            <p className="search-empty">검색 결과가 없습니다.</p>
                        )}
                        {results.entity.length > 0 && (
                            <>
                                <div className="search-section-label">검색 결과</div>
                                <div className="search-entity-grid">
                                    {results.entity.map((r) => (
                                        <TrackCard key={r.track_key} track={r} />
                                    ))}
                                </div>
                            </>
                        )}
                        {results.mood.length > 0 && (
                            <>
                                {results.entity.length > 0 && <div className="search-results-divider" />}
                                <div className="search-section-label">'{results.query}' 키워드 검색 결과</div>
                                <div className="search-mood-grid">
                                    {results.mood.map((r) => (
                                        <TrackCard key={r.track_key} track={r} />
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
