import { useEffect, useRef, useState, useCallback } from 'react';
import { useStore } from '../store';
import { useMusicKit } from '../hooks/useMusicKit';
import { fetchMusicMap, fetchLatestMap, fetchRecommend, addFavorite, removeFavorite, logAction } from '../api';
import { openCommentModal, openCollectionModal } from './GlobalModals';
import type { Track, MapData } from '../types';

const COVER = 140;
const GAP = 32;
const LABEL_H = 42;
const STEP = COVER + GAP;
const VSTEP = COVER + LABEL_H + GAP;

function computePositions(tracks: Track[]) {
    const maxCol = Math.max(...tracks.map(t => t.grid_col ?? t.x ?? 0));
    const maxRow = Math.max(...tracks.map(t => t.grid_row ?? t.y ?? 0));
    const colOffset = maxCol / 2;
    const rowOffset = maxRow / 2;
    return tracks.map(track => {
        const col = track.grid_col ?? track.x ?? 0;
        const row = track.grid_row ?? track.y ?? 0;
        return {
            track,
            col,
            row,
            colOffset,
            rowOffset,
            px: col * STEP - colOffset * STEP,
            py: row * VSTEP - rowOffset * VSTEP,
        };
    });
}

type GridItem = ReturnType<typeof computePositions>[0];
type Transform = { x: number; y: number; k: number };
type MenuState = { track: Track; x: number; y: number } | null;

function perspectiveFactor(px: number, py: number, transform: Transform) {
    const lw = window.innerWidth;
    const lh = window.innerHeight;
    const cx = lw / 2, cy = lh / 2;
    const sx = px * transform.k + transform.x;
    const sy = py * transform.k + transform.y;
    const ndx = (sx - cx) / (lw * 0.48);
    const ndy = (sy - cy) / (lh * 0.48);
    return Math.max(0.55, 1 - Math.sqrt(ndx * ndx + ndy * ndy) * 0.35);
}

function TrackDotsMenu({ state, onClose, onFav, onRecommend, isFav }: {
    state: MenuState;
    onClose: () => void;
    onFav: (t: Track) => void;
    onRecommend: (t: Track) => void;
    isFav: boolean;
}) {
    if (!state) return null;
    const { track, x, y } = state;
    return (
        <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 299 }} onClick={onClose} />
            <div className="track-dots-menu" style={{ position: 'fixed', top: y, left: x, zIndex: 300 }}>
                <button className="track-dots-menu-item" onClick={() => { onRecommend(track); onClose(); }}>추천으로 채우기</button>
                <button className="track-dots-menu-item" onClick={() => { onFav(track); onClose(); }}>{isFav ? '저장 취소' : '저장하기'}</button>
                <button className="track-dots-menu-item" onClick={() => { openCollectionModal(track); onClose(); }}>컬렉션에 추가</button>
                <button className="track-dots-menu-item" onClick={() => { openCommentModal(track); onClose(); }}>코멘트 달기</button>
            </div>
        </>
    );
}

function TrackTile({ item, transform, onPlay, onDots, onExpand, onFav, isFav, didDragRef, pendingTimers }: {
    item: GridItem;
    transform: Transform;
    onPlay: (t: Track) => void;
    onDots: (t: Track, x: number, y: number) => void;
    onExpand: (t: Track) => void;
    onFav: (t: Track) => void;
    isFav: boolean;
    didDragRef: { current: boolean };
    pendingTimers: React.MutableRefObject<Set<ReturnType<typeof setTimeout>>>;
}) {
    const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const { track, px, py } = item;
    const title = track.title || track.track_name || track.track || '';
    const cover = track.cover_image_url || '';

    const pf = perspectiveFactor(px, py, transform);
    const size = COVER * pf;
    const offset = (COVER - size) / 2;
    // 바닐라: btnSize = max(20, size*0.28), iconSize = max(10, btnSize*0.55)
    const btnSize = Math.max(18, Math.round(size * 0.23));
    const iconSize = Math.max(10, Math.round(btnSize * 0.55));
    const btnStyle = { width: btnSize, height: btnSize };

    function handleCoverClick(e: React.MouseEvent) {
        if ((e.target as HTMLElement).closest('button')) return;
        e.stopPropagation();
        if (didDragRef.current) return;
        if (clickTimerRef.current) {
            // 더블클릭 → 재생
            clearTimeout(clickTimerRef.current);
            clickTimerRef.current = null;
            onPlay(track);
        } else {
            // 싱글클릭 → 추천으로 주변 채우기 (바닐라 동일)
            const tid = setTimeout(() => {
                clickTimerRef.current = null;
                pendingTimers.current.delete(tid);
                onExpand(track);
            }, 230);
            clickTimerRef.current = tid;
            pendingTimers.current.add(tid);
        }
    }

    return (
        <div className="map-tile" style={{
            position: 'absolute',
            left: px - COVER / 2 + offset,
            top: py - COVER / 2 + offset,
            width: size,
            height: size,
        }}>
            <div className="map-tile-cover" onClick={handleCoverClick}>
                {cover ? <img src={cover} alt={title} draggable={false} /> : <div className="map-tile-placeholder" />}
                {track.is_seed && <div className="map-tile-seed-ring" />}
                <div className="map-tile-actions">
                    <button
                        className="cover-action-btn track-dots-btn"
                        style={{ ...btnStyle, position: 'absolute', bottom: '8%', left: '8%' }}
                        onClick={e => {
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            onDots(track, r.right - 120, r.bottom + 4);
                        }}
                    >
                        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="currentColor">
                            <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
                        </svg>
                    </button>
                    <button
                        className="cover-action-btn"
                        style={{ ...btnStyle, position: 'absolute', top: '8%', right: '8%' }}
                        onClick={e => { e.stopPropagation(); onPlay(track); }}
                    >
                        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="currentColor">
                            <polygon points="5,3 19,12 5,21"/>
                        </svg>
                    </button>
                    <button
                        className="cover-action-btn"
                        style={{ ...btnStyle, position: 'absolute', bottom: '8%', right: '8%' }}
                        onClick={e => { e.stopPropagation(); onFav(track); }}
                    >
                        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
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
    const { authToken, lastFavorites, setLastMapData, toggleFavoriteOptimistic } = useStore();
    const { play } = useMusicKit();

    const itemsRef = useRef<GridItem[]>([]);
    const [, forceRender] = useState(0);
    const setItems = useCallback((updater: GridItem[] | ((prev: GridItem[]) => GridItem[])) => {
        const next = typeof updater === 'function' ? updater(itemsRef.current) : updater;
        itemsRef.current = next;
        forceRender(n => n + 1);
    }, []);
    const items = itemsRef.current;
    const [loading, setLoading] = useState(true);
    const [empty, setEmpty] = useState(false);
    const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 0.95 });
    const [menuState, setMenuState] = useState<MenuState>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const favRef = useRef<Track[]>([]);
    const loadedRef = useRef(false);
    const transformRef = useRef(transform);

    // pan/zoom state (native, D3 없음)
    const dragRef = useRef<{ startX: number; startY: number; tx: number; ty: number } | null>(null);
    const pinchRef = useRef<{ dist: number; tx: number; ty: number; k: number; cx: number; cy: number } | null>(null);
    // 드래그 여부 추적 (클릭과 구분)
    const didDragRef = useRef(false);

    useEffect(() => { favRef.current = lastFavorites; }, [lastFavorites]);
    useEffect(() => { transformRef.current = transform; }, [transform]);

    useEffect(() => {
        if (!authToken || loadedRef.current || lastFavorites.length === 0) return;
        loadedRef.current = true;
        loadMap();
    }, [authToken, lastFavorites]); // eslint-disable-line

    async function loadMap(forceRefresh = false) {
        setLoading(true);
        setEmpty(false);
        try {
            const favKeys = favRef.current.slice(0, 40).map(f => f.track_key);
            const cacheKey = 'mapCache_' + [...favKeys].sort().join(',');
            if (!forceRefresh) {
                const cached = sessionStorage.getItem(cacheKey);
                if (cached) {
                    const parsed = JSON.parse(cached);
                    console.log('[loadMap] from cache, sample:', parsed?.tracks?.[0], 'track_key:', parsed?.tracks?.[0]?.track_key);
                    initMap(parsed);
                    return;
                }
            }
            if (!forceRefresh) {
                try {
                    const { map } = await fetchLatestMap(authToken!);
                    if (map?.map_data && map.map_data.length > 0) {
                        const data: MapData = { tracks: map.map_data };
                        sessionStorage.setItem(cacheKey, JSON.stringify(data));
                        initMap(data);
                        return;
                    }
                } catch {}
            }
            const fillPerSeed = favKeys.length > 20 ? 2 : favKeys.length > 10 ? 3 : 5;
            const data = await fetchMusicMap(favKeys, fillPerSeed, authToken!);
            sessionStorage.setItem(cacheKey, JSON.stringify(data));
            initMap(data);
        } catch (e) {
            console.error('Map load failed:', e);
            setEmpty(true);
        } finally {
            setLoading(false);
        }
    }

    function initMap(data: MapData) {
        if (!data?.tracks?.length) { setEmpty(true); return; }
        // 디버그: track_key 타입 확인
        const sample = data.tracks[0];
        console.log('[initMap] sample track:', sample, 'track_key type:', typeof sample?.track_key, 'value:', sample?.track_key);
        const favKeySet = new Set(favRef.current.map(f => f.track_key));
        data.tracks.forEach(t => { t.is_favorite = favKeySet.has(t.track_key); });
        setLastMapData(data);
        const positioned = computePositions(data.tracks);
        setItems(positioned);
        const avgPx = positioned.reduce((s, g) => s + g.px, 0) / positioned.length;
        const avgPy = positioned.reduce((s, g) => s + g.py, 0) / positioned.length;
        const w = window.innerWidth, h = window.innerHeight;
        const k = w <= 768 ? 0.65 : 0.95;
        const newT = { x: w / 2 - avgPx * k, y: h / 2 - avgPy * k, k };
        setTransform(newT);
        transformRef.current = newT;
    }

    // Native pan/zoom — loading 끝난 후 container에 붙임
    useEffect(() => {
        if (loading) return;
        const el = containerRef.current;
        if (!el) return;

        function onMouseDown(e: MouseEvent) {
            // 버튼 클릭은 무시
            if ((e.target as HTMLElement).closest('button')) return;
            e.preventDefault();
            const t = transformRef.current;
            dragRef.current = { startX: e.clientX, startY: e.clientY, tx: t.x, ty: t.y };
            didDragRef.current = false;
        }

        function onMouseMove(e: MouseEvent) {
            if (!dragRef.current) return;
            const dx = e.clientX - dragRef.current.startX;
            const dy = e.clientY - dragRef.current.startY;
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) didDragRef.current = true;
            const next = { ...transformRef.current, x: dragRef.current.tx + dx, y: dragRef.current.ty + dy };
            transformRef.current = next;
            setTransform({ ...next });
        }

        function onMouseUp() {
            dragRef.current = null;
            // click 이벤트가 mouseup 직후 발생하므로 다음 프레임에 리셋
            setTimeout(() => { didDragRef.current = false; }, 0);
        }

        function onWheel(e: WheelEvent) {
            e.preventDefault();
            const t = transformRef.current;
            if (e.ctrlKey) {
                const rect = el!.getBoundingClientRect();
                const cx = e.clientX - rect.left;
                const cy = e.clientY - rect.top;
                const newK = Math.max(0.4, Math.min(2.0, t.k * (1 - e.deltaY * 0.005)));
                const sf = newK / t.k;
                const next = { x: cx - (cx - t.x) * sf, y: cy - (cy - t.y) * sf, k: newK };
                transformRef.current = next;
                setTransform({ ...next });
            } else {
                const next = { ...t, x: t.x - e.deltaX, y: t.y - e.deltaY };
                transformRef.current = next;
                setTransform({ ...next });
            }
        }

        function onTouchStart(e: TouchEvent) {
            if (e.touches.length === 2) {
                e.preventDefault();
                const t = transformRef.current;
                const dx = e.touches[1].clientX - e.touches[0].clientX;
                const dy = e.touches[1].clientY - e.touches[0].clientY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                pinchRef.current = { dist, tx: t.x, ty: t.y, k: t.k, cx, cy };
                dragRef.current = null;
            } else if (e.touches.length === 1) {
                const t = transformRef.current;
                dragRef.current = { startX: e.touches[0].clientX, startY: e.touches[0].clientY, tx: t.x, ty: t.y };
            }
        }

        function onTouchMove(e: TouchEvent) {
            if (e.touches.length === 2 && pinchRef.current) {
                e.preventDefault();
                const dx = e.touches[1].clientX - e.touches[0].clientX;
                const dy = e.touches[1].clientY - e.touches[0].clientY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const newK = Math.max(0.4, Math.min(2.0, pinchRef.current.k * (dist / pinchRef.current.dist)));
                const sf = newK / pinchRef.current.k;
                const { cx, cy } = pinchRef.current;
                const next = { x: cx - (cx - pinchRef.current.tx) * sf, y: cy - (cy - pinchRef.current.ty) * sf, k: newK };
                transformRef.current = next;
                setTransform({ ...next });
            } else if (e.touches.length === 1 && dragRef.current) {
                const dx = e.touches[0].clientX - dragRef.current.startX;
                const dy = e.touches[0].clientY - dragRef.current.startY;
                const next = { ...transformRef.current, x: dragRef.current.tx + dx, y: dragRef.current.ty + dy };
                transformRef.current = next;
                setTransform({ ...next });
            }
        }

        function onTouchEnd() {
            pinchRef.current = null;
            dragRef.current = null;
        }

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        el.addEventListener('mousedown', onMouseDown);
        el.addEventListener('wheel', onWheel, { passive: false });
        el.addEventListener('touchstart', onTouchStart, { passive: false });
        el.addEventListener('touchmove', onTouchMove, { passive: false });
        el.addEventListener('touchend', onTouchEnd);

        return () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            el.removeEventListener('mousedown', onMouseDown);
            el.removeEventListener('wheel', onWheel);
            el.removeEventListener('touchstart', onTouchStart);
            el.removeEventListener('touchmove', onTouchMove);
            el.removeEventListener('touchend', onTouchEnd);
        };
    }, [loading]);

    // 확장 중 전역 잠금 + 대기 타이머 목록
    const expandingRef = useRef(false);
    const pendingTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

    const handlePlay = useCallback((track: Track) => {
        if (expandingRef.current) return;
        logAction('play', { selected_track_key: track.track_key }, authToken);
        play(track);
    }, [play, authToken]);

    const handleFav = useCallback(async (track: Track) => {
        if (expandingRef.current) return;
        if (!authToken) return;
        const wasFav = favRef.current.some(f => f.track_key === track.track_key);
        toggleFavoriteOptimistic(track);
        try {
            if (wasFav) await removeFavorite(track.track_key, authToken);
            else await addFavorite(track.track_key, authToken);
        } catch { toggleFavoriteOptimistic(track); }
    }, [authToken, toggleFavoriteOptimistic]);

    const handleRecommend = useCallback(async (track: Track) => {
        if (!authToken) return;
        if (expandingRef.current) return;
        expandingRef.current = true;
        // 다른 타일의 대기 타이머 모두 취소
        pendingTimers.current.forEach(tid => clearTimeout(tid));
        pendingTimers.current.clear();

        const EXPAND = 20;
        const cur = itemsRef.current;
        const origin = cur.find(i => i.track.track_key === track.track_key);
        if (!origin) { expandingRef.current = false; return; }

        const { col: centerCol, row: centerRow, colOffset, rowOffset } = origin;

        // 바닐라 _spiralCells: BFS로 주변 셀 탐색
        const cells: [number, number][] = [];
        const visited = new Set([`${centerCol},${centerRow}`]);
        const queue: [number, number][] = [[centerCol, centerRow]];
        const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        while (queue.length > 0 && cells.length < EXPAND) {
            const [c, r] = queue.shift()!;
            for (const [dc, dr] of dirs) {
                const nc = c + dc, nr = r + dr;
                const key = `${nc},${nr}`;
                if (visited.has(key)) continue;
                visited.add(key);
                queue.push([nc, nr]);
                cells.push([nc, nr]);
                if (cells.length >= EXPAND) break;
            }
        }

        // 바닐라: 해당 셀의 기존 타일 제거 (origin 제외), 추천 ghost로 채움
        setItems(prev => {
            const cellSet = new Set(cells.map(([c, r]) => `${c},${r}`));
            // origin이 아닌 셀의 기존 타일 제거
            const kept = prev.filter(i => !cellSet.has(`${i.col},${i.row}`));
            // ghost 아이템 추가
            const ghosts: GridItem[] = cells.map(([col, row]) => ({
                track: { track_key: `__ghost_${col}_${row}`, isLoading: true } as Track,
                col, row, colOffset, rowOffset,
                px: col * STEP - colOffset * STEP,
                py: row * VSTEP - rowOffset * VSTEP,
            }));
            const result = [...kept, ...ghosts];
            const pos = result.map(i => `${i.col},${i.row}`);
            const dupPos = pos.filter((k, idx) => pos.indexOf(k) !== idx);
            if (dupPos.length) console.error('[ghost] duplicate col,row:', dupPos, result.filter(i => dupPos.includes(`${i.col},${i.row}`)).map(i => i.track.track_key));
            return result;
        });

        // 카메라 이동
        const k = transformRef.current.k;
        const w = window.innerWidth, h = window.innerHeight;
        const newT = { x: w / 2 - origin.px * k, y: h / 2 - origin.py * k, k };
        setTransform(newT);
        transformRef.current = newT;

        try {
            const raw = await fetchRecommend(track.track_key, EXPAND, authToken);
            const recs: Track[] = raw.recommendations || [];
            console.log(`[recommend] requested=${EXPAND}, received=${recs.length}`, recs.map(r => r.track_key));

            setItems(prev => {
                const favKeySet = new Set(prev
                    .filter(i => i.track.is_favorite)
                    .map(i => i.track.track_key));

                const placedCells = cells.slice(0, recs.length);
                // ghost 및 확장 셀 전체 제거 (recs 미배치 셀도 포함)
                const allCellSet = new Set(cells.map(([c, r]) => `${c},${r}`));
                const base = prev.filter(i =>
                    !i.track.track_key.startsWith('__ghost_') &&
                    !allCellSet.has(`${i.col},${i.row}`)
                );

                const newItems: GridItem[] = placedCells.map(([col, row], i) => {
                    const rec = recs[i];
                    return {
                        track: { ...rec, title: rec.title || rec.track, is_favorite: favKeySet.has(rec.track_key) },
                        col, row, colOffset, rowOffset,
                        px: col * STEP - colOffset * STEP,
                        py: row * VSTEP - rowOffset * VSTEP,
                    };
                });

                const result = [...base, ...newItems];
                const pos = result.map(i => `${i.col},${i.row}`);
                const dupPos = pos.filter((k, idx) => pos.indexOf(k) !== idx);
                if (dupPos.length) console.error('[real] duplicate col,row:', dupPos, result.filter(i => dupPos.includes(`${i.col},${i.row}`)).map(i => i.track.track_key));
                return result;
            });
        } catch (e) {
            // 실패 시 ghost 제거
            setItems(prev => prev.filter(i => !i.track.track_key.startsWith('__ghost_')));
            console.error('recommend failed', e);
        } finally {
            expandingRef.current = false;
        }
    }, [authToken]);

    const handleDots = useCallback((track: Track, x: number, y: number) => {
        if (expandingRef.current) return;
        setMenuState({ track, x, y });
    }, []);

    if (loading) return (
        <div className="map-view">
            <div className="map-loading">
                <div className="search-loading-dots"><span /><span /><span /></div>
                <p>취향 지도를 그리는 중...</p>
            </div>
        </div>
    );

    if (empty) return (
        <div className="map-view">
            <div className="map-empty">
                <p>찜한 곡이 없어요. 곡을 저장하면 취향 지도가 생성됩니다.</p>
            </div>
        </div>
    );

    const favKeySet = new Set(lastFavorites.map(f => f.track_key));

    return (
        <div className="map-view">
            <div
                ref={containerRef}
                style={{ position: 'absolute', inset: 0, cursor: 'grab', overflow: 'hidden', touchAction: 'none' }}
            >
                <div style={{
                    position: 'absolute',
                    transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`,
                    transformOrigin: '0 0',
                }}>
                    {items.map(item => (
                        <TrackTile
                            key={item.track.track_key}
                            item={item}
                            transform={transform}
                            onPlay={handlePlay}
                            onDots={handleDots}
                            onExpand={handleRecommend}
                            onFav={handleFav}
                            isFav={favKeySet.has(item.track.track_key)}
                            didDragRef={didDragRef}
                            pendingTimers={pendingTimers}
                        />
                    ))}
                </div>
            </div>

            <TrackDotsMenu
                state={menuState}
                onClose={() => setMenuState(null)}
                onFav={handleFav}
                onRecommend={handleRecommend}
                isFav={menuState ? favKeySet.has(menuState.track.track_key) : false}
            />

            <button className="map-refresh-btn" title="취향 지도 새로 만들기" onClick={() => {
                Object.keys(sessionStorage).filter(k => k.startsWith('mapCache_')).forEach(k => sessionStorage.removeItem(k));
                loadedRef.current = false;
                setItems([]);
                loadMap(true);
            }}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 4 23 10 17 10"/>
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                </svg>
            </button>
        </div>
    );
}

export function _setMapHoveredItem(_: unknown) {}
