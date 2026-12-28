import { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../store';
import { apiFetch, logAction } from '../api';
import { TrackCard } from '../components/TrackCard';

function sampleTracks(tracks, n = 70) {
    if (!tracks || tracks.length <= n) return tracks || [];
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, n);
}

export function SearchTab({ hidden }) {
    const { lastMapData, authToken } = useStore();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState(null);
    const [loading, setLoading] = useState(false);
    const [homeTracks, setHomeTracks] = useState([]);
    const queryRef = useRef('');
    const inputRef = useRef(null);

    useEffect(() => {
        if (lastMapData?.tracks) setHomeTracks(sampleTracks(lastMapData.tracks));
    }, [lastMapData]);

    const search = useCallback(async (q) => {
        if (!q.trim()) { setResults(null); return; }
        setLoading(true);
        queryRef.current = q;
        try {
            const data = await apiFetch(`/search/smart?q=${encodeURIComponent(q)}`, {
                headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
            });
            if (queryRef.current !== q) return;
            setResults({
                entity: (data.entity_results || []).map(r => ({ ...r, _type: 'entity' })),
                mood: (data.mood_results || []).map(r => ({ ...r, _type: 'mood' })),
                query: q,
            });
            logAction('search', { query: q });
        } catch (e) {
            console.error('search failed:', e);
        } finally {
            if (queryRef.current === q) setLoading(false);
        }
    }, [authToken]);

    useEffect(() => {
        if (!query) { setResults(null); setLoading(false); return; }
        const t = setTimeout(() => search(query), 400);
        return () => clearTimeout(t);
    }, [query]);

    const showHome = !query && !loading;

    return (
        <>
            {/* 검색창 */}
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
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
                        />
                        <button
                            className={`search-clear-btn${query ? '' : ' hidden'}`}
                            id="searchClearBtn"
                            onClick={() => setQuery('')}
                        >
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                            </svg>
                        </button>
                    </div>
                </div>
            </div>

            {/* 검색 홈/결과 */}
            <div id="searchBody" className={hidden ? 'hidden' : ''}>
                <button className="track-detail-back hidden" id="searchBackBtnDesktop">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="15 18 9 12 15 6"/>
                    </svg> 뒤로
                </button>
                <div id="searchHome">
                    {showHome && !homeTracks.length && (
                        <p className="search-guide-text">음악을 검색하고 저장해서<br/>취향 지도를 만들어보세요</p>
                    )}
                    <div className={`search-loading-dots${(!showHome || homeTracks.length > 0) ? ' hidden' : ''}`} id="searchLoadingDots">
                        <span/><span/><span/>
                    </div>
                    {showHome && homeTracks.length > 0 && (
                        <div className="search-home-grid">
                            {homeTracks.map((track) => (
                                <TrackCard key={track.track_key} track={track} />
                            ))}
                        </div>
                    )}
                </div>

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
                        </>
                    )}
                </div>

                {loading && (
                    <div className="search-loading-dots"><span/><span/><span/></div>
                )}

                <div id="trackDetailPanel" className="hidden"/>
            </div>
        </>
    );
}
