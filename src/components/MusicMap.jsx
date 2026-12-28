import { useEffect, useRef, useState, useCallback } from 'react';
import * as d3 from 'd3';
import { useStore } from '../store';
import { useFavorites } from '../hooks/useFavorites';
import { useMusicKit } from '../hooks/useMusicKit';
import { apiFetch, logAction } from '../api';

const COVER = 140;
const GAP = 32;
const LABEL_H = 42;
const STEP = COVER + GAP;
const VSTEP = COVER + LABEL_H + GAP;

function computePositions(tracks) {
    const maxCol = Math.max(...tracks.map(t => t.grid_col ?? t.x ?? 0));
    const maxRow = Math.max(...tracks.map(t => t.grid_row ?? t.y ?? 0));
    const colOffset = maxCol / 2;
    const rowOffset = maxRow / 2;
    return tracks.map(track => ({
        track,
        col: track.grid_col ?? track.x ?? 0,
        row: track.grid_row ?? track.y ?? 0,
        px: (track.grid_col ?? track.x ?? 0) * STEP - colOffset * STEP,
        py: (track.grid_row ?? track.y ?? 0) * VSTEP - rowOffset * VSTEP,
    }));
}

function TrackTile({ item, onPlay, onFavToggle, isFavorite }) {
    const { track, px, py } = item;
    const title = track.title || track.track_name || '';
    const cover = track.cover_image_url || '';
    const isFav = isFavorite(track.track_key);

    return (
        <div
            className="map-tile"
            style={{
                position: 'absolute',
                left: px - COVER / 2,
                top: py - COVER / 2,
                width: COVER,
                height: COVER,
            }}
        >
            <div className="map-tile-cover">
                {cover
                    ? <img src={cover} alt={title} draggable={false} />
                    : <div className="map-tile-placeholder" />
                }
                {track.is_seed && <div className="map-tile-seed-ring" />}
                {/* 호버 버튼 — CSS :hover로 표시, JS 없음 */}
                <div className="map-tile-actions">
                    <button
                        className="cover-action-btn track-dots-btn"
                        style={{ position: 'absolute', bottom: '8%', left: '8%' }}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => { e.stopPropagation(); onFavToggle(track); }}
                    >
                        <svg viewBox="0 0 24 24" width="14" height="14"
                            fill={isFav ? 'currentColor' : 'none'}
                            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                        </svg>
                    </button>
                    <button
                        className="cover-action-btn"
                        style={{ position: 'absolute', top: '8%', right: '8%' }}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => { e.stopPropagation(); onPlay(track); }}
                    >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                            <polygon points="5,3 19,12 5,21"/>
                        </svg>
                    </button>
                </div>
            </div>
            <div className="map-tile-label">
                <div className="map-tile-title">{title}</div>
                <div className="map-tile-artist">{track.artist || ''}</div>
            </div>
        </div>
    );
}

export function MusicMap() {
    const { authToken, lastFavorites, setLastMapData } = useStore();
    const { isFavorite, toggle } = useFavorites();
    const { play } = useMusicKit();

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [empty, setEmpty] = useState(false);
    const [transform, setTransform] = useState({ x: 0, y: 0, k: 0.95 });

    const containerRef = useRef(null);
    const svgRef = useRef(null); // d3 zoom target (invisible overlay)
    const zoomRef = useRef(null);

    // 데이터 로드
    useEffect(() => {
        if (!authToken) return;
        loadMap();
    }, [authToken]);

    async function loadMap(forceRefresh = false) {
        setLoading(true);
        setEmpty(false);
        try {
            // 1. sessionStorage 캐시
            const favKeys = lastFavorites.slice(0, 40).map(f => f.track_key);
            const cacheKey = 'mapCache_' + [...favKeys].sort().join(',');
            if (!forceRefresh) {
                const cached = sessionStorage.getItem(cacheKey);
                if (cached) {
                    initMap(JSON.parse(cached));
                    return;
                }
            }
            // 2. DB 캐시
            if (!forceRefresh) {
                try {
                    const { map } = await apiFetch('/user-maps/latest');
                    if (map?.map_data?.length > 0) {
                        const data = { tracks: map.map_data };
                        sessionStorage.setItem(cacheKey, JSON.stringify(data));
                        initMap(data);
                        return;
                    }
                } catch {}
            }
            // 3. 재계산
            const fillPerSeed = favKeys.length > 20 ? 2 : favKeys.length > 10 ? 3 : 5;
            const data = await apiFetch('/music-map', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ track_keys: favKeys, fill_per_seed: fillPerSeed }),
            });
            sessionStorage.setItem(cacheKey, JSON.stringify(data));
            initMap(data);
        } catch (e) {
            console.error('Map load failed:', e);
            setEmpty(true);
        } finally {
            setLoading(false);
        }
    }

    function initMap(data) {
        if (!data?.tracks?.length) { setEmpty(true); return; }
        const favKeySet = new Set(lastFavorites.map(f => f.track_key));
        data.tracks.forEach(t => { t.is_favorite = favKeySet.has(t.track_key); });
        setLastMapData(data);
        const positioned = computePositions(data.tracks);
        setItems(positioned);
        // 초기 카메라: 모든 트랙 중심
        const avgPx = positioned.reduce((s, g) => s + g.px, 0) / positioned.length;
        const avgPy = positioned.reduce((s, g) => s + g.py, 0) / positioned.length;
        const w = window.innerWidth, h = window.innerHeight;
        const k = w <= 768 ? 0.65 : 0.95;
        setTransform({ x: w / 2 - avgPx * k, y: h / 2 - avgPy * k, k });
    }

    // D3 zoom 세팅
    useEffect(() => {
        if (!svgRef.current) return;
        const zoom = d3.zoom()
            .scaleExtent([0.15, 2.0])
            .on('zoom', (event) => {
                setTransform({ x: event.transform.x, y: event.transform.y, k: event.transform.k });
            });
        d3.select(svgRef.current).call(zoom);
        zoomRef.current = zoom;
        return () => d3.select(svgRef.current).on('.zoom', null);
    }, []);

    // transform 초기값 D3에 반영
    useEffect(() => {
        if (!svgRef.current || !zoomRef.current || transform.k === 0) return;
        d3.select(svgRef.current).call(
            zoomRef.current.transform,
            d3.zoomIdentity.translate(transform.x, transform.y).scale(transform.k)
        );
    }, [items]); // items 바뀔 때 (최초 로드) 한 번만

    const handlePlay = useCallback((track) => {
        logAction('play', { selected_track_key: track.track_key });
        play(track);
    }, [play]);

    const handleFav = useCallback((track) => {
        toggle(track);
    }, [toggle]);

    if (loading) return (
        <div className="map-loading">
            <div className="search-loading-dots"><span /><span /><span /></div>
            <p>취향 지도를 그리는 중...</p>
        </div>
    );

    if (empty) return (
        <div className="map-empty">
            <p>찜한 곡이 없어요. 곡을 저장하면 취향 지도가 생성됩니다.</p>
        </div>
    );

    return (
        <div ref={containerRef} style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', background: 'var(--color-bg-primary)' }}>
            {/* 트랙 타일 레이어 */}
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                <div style={{
                    position: 'absolute',
                    transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`,
                    transformOrigin: '0 0',
                    pointerEvents: 'auto',
                }}>
                    {items.map((item) => (
                        <TrackTile
                            key={item.track.track_key}
                            item={item}
                            onPlay={handlePlay}
                            onFavToggle={handleFav}
                            isFavorite={isFavorite}
                        />
                    ))}
                </div>
            </div>

            {/* D3 zoom 이벤트 수신용 투명 SVG 오버레이 */}
            <svg
                ref={svgRef}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'grab' }}
            />

            {/* 새로고침 버튼 */}
            <button
                className="map-refresh-btn"
                title="취향 지도 새로 만들기"
                onClick={() => {
                    Object.keys(sessionStorage).filter(k => k.startsWith('mapCache_')).forEach(k => sessionStorage.removeItem(k));
                    loadMap(true);
                }}
            >↺</button>
        </div>
    );
}
