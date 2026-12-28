// ===== Music Map =====

window._mapRefresh = async function() {
    if (!authToken) { alert('로그인이 필요합니다.'); return; }
    const refreshBtn = document.getElementById('mapRefreshBtn');
    if (refreshBtn) refreshBtn.classList.add('loading');
    lastMapData = null;
    mapPrefetchPromise = null;
    Object.keys(sessionStorage).filter(k => k.startsWith('mapCache_')).forEach(k => sessionStorage.removeItem(k));

    const loading = document.getElementById('mapLoading');
    const loadingMsg = document.getElementById('mapLoadingMsg');
    if (loading) { loading.classList.remove('hidden'); if (loadingMsg) loadingMsg.textContent = '취향 지도 생성 중...'; }

    try {
        const canvas = document.getElementById('mapCanvas');
        const data = await fetchMusicMapData(true);
        if (!data) return;
        lastMapData = window.lastMapData = data;
        const favKeys = new Set((lastFavorites || []).map(f => f.track_key));
        data.tracks.forEach(t => { t.is_favorite = favKeys.has(t.track_key); });
        if (canvas) renderMusicMap(canvas, data.tracks);
    } catch(e) {
        console.error('지도 새로고침 실패:', e);
    } finally {
        if (loading) loading.classList.add('hidden');
        if (refreshBtn) refreshBtn.classList.remove('loading');
    }
};

function mapCacheKey(trackKeys) {
    return 'mapCache_' + trackKeys.slice().sort().join(',');
}

function loadMapCache(trackKeys) {
    try {
        const key = mapCacheKey(trackKeys);
        const raw = sessionStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch(e) { return null; }
}

function saveMapCache(trackKeys, data) {
    try {
        const key = mapCacheKey(trackKeys);
        sessionStorage.setItem(key, JSON.stringify(data));
    } catch(e) {}
}

async function fetchMusicMapData(forceRefresh = false) {
    let trackKeys = [];

    if (lastFavorites && lastFavorites.length > 0) {
        trackKeys = lastFavorites.slice(0, 40).map(f => f.track_key);
    } else {
        try {
            const res = await fetch(`${API_BASE_URL}/favorites`, { headers: getAuthHeaders() });
            if (res.ok) {
                const data = await res.json();
                trackKeys = (data.favorites || []).slice(0, 40).map(f => f.track_key);
            }
        } catch(e) {}
    }

    if (trackKeys.length === 0) {
        try {
            const res = await fetch(`${API_BASE_URL}/top-tracks?limit=10`);
            if (res.ok) {
                const data = await res.json();
                trackKeys = (data.tracks || []).map(t => t.track_key);
            }
        } catch(e) {}
    }

    if (trackKeys.length === 0) return null;

    if (!forceRefresh) {
        const cached = loadMapCache(trackKeys);
        if (cached) { console.log('Map cache hit (session)'); return cached; }
    }

    if (!forceRefresh) {
        try {
            const dbRes = await fetch(`${API_BASE_URL}/user-maps/latest`, { headers: getAuthHeaders() });
            if (dbRes.ok) {
                const { map } = await dbRes.json();
                if (map && map.map_data?.length > 0) {
                    const savedKeys = [...new Set(map.map_data.map(t => t.track_key))];
                    const currentSet = new Set(trackKeys);
                    const isSame = trackKeys.every(k => savedKeys.includes(k)) && trackKeys.length === savedKeys.filter(k => currentSet.has(k)).length;
                    if (isSame) {
                        console.log('Map cache hit (DB)');
                        const data = { tracks: map.map_data, seed_count: trackKeys.length, fill_count: map.map_data.length - trackKeys.length, total: map.map_data.length };
                        saveMapCache(trackKeys, data);
                        return data;
                    }
                }
            }
        } catch(e) {}
    }

    const res = await fetch(`${API_BASE_URL}/music-map`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ track_keys: trackKeys, fill_per_seed: trackKeys.length > 20 ? 2 : trackKeys.length > 10 ? 3 : 5 })
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();

    saveMapCache(trackKeys, data);
    _saveMapToDB(data).catch(() => {});
    return data;
}

async function _saveMapToDB(data) {
    if (!authToken || !data?.tracks?.length) return;
    await fetch(`${API_BASE_URL}/user-maps`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
            name: '내 취향지도',
            map_data: data.tracks.map(t => ({
                track_key: t.track_key,
                title: t.title || t.track_name || '',
                track_name: t.title || t.track_name || '',
                artist: t.artist || '',
                cover_image_url: t.cover_image_url || null,
                apple_music_id: t.apple_music_id || null,
                x: t.x ?? t.grid_col ?? 0,
                y: t.y ?? t.grid_row ?? 0,
                is_favorite: t.is_favorite || false,
            }))
        })
    });
    console.log('Map saved to DB');
}

function prefetchMusicMap() {
    if (!authToken) return;
    mapPrefetchPromise = fetchMusicMapData().then(data => {
        if (!data) return null;
        lastMapData = window.lastMapData = data;
        const searchHome = document.getElementById('searchHome');
        if (searchHome && searchHome.style.display !== 'none') {
            searchHome.querySelector('.search-map-wrap')?.remove();
            searchHome.querySelector('.search-map-overlay')?.remove();
            searchHome.querySelector('.search-home-grid')?.remove();
            if (typeof _renderSearchHomeGrid === 'function') _renderSearchHomeGrid();
        }
        return data;
    }).catch(e => {
        console.warn('Map prefetch failed:', e);
        return null;
    });
}

async function showMusicMap() {
    const canvas = document.getElementById('mapCanvas');
    const wrap = document.getElementById('mapCanvasWrap');
    const loading = document.getElementById('mapLoading');
    const empty = document.getElementById('mapEmpty');

    if (lastMapData) {
        const favKeys = new Set((lastFavorites || []).map(f => f.track_key));
        lastMapData.tracks.forEach(t => { t.is_favorite = favKeys.has(t.track_key); });
        wrap.classList.remove('hidden');
        loading.classList.add('hidden');
        empty.classList.add('hidden');
        renderMusicMap(canvas, lastMapData.tracks);
        return;
    }

    wrap.classList.add('hidden');
    loading.classList.remove('hidden');
    empty.classList.add('hidden');

    try {
        const prefetched = mapPrefetchPromise ? await mapPrefetchPromise : null;
        const data = prefetched || await fetchMusicMapData();
        if (!data || !data.tracks || data.tracks.length === 0) {
            loading.classList.add('hidden');
            empty.classList.remove('hidden');
            return;
        }
        lastMapData = window.lastMapData = data;
        const favKeys = new Set((lastFavorites || []).map(f => f.track_key));
        data.tracks.forEach(t => { t.is_favorite = favKeys.has(t.track_key); });
        loading.classList.add('hidden');
        wrap.classList.remove('hidden');
        renderMusicMap(canvas, data.tracks);
        const searchHome = document.getElementById('searchHome');
        if (searchHome && searchHome.style.display !== 'none') {
            searchHome.querySelector('.search-map-wrap')?.remove();
            searchHome.querySelector('.search-map-overlay')?.remove();
            searchHome.querySelector('.search-home-grid')?.remove();
            if (typeof _renderSearchHomeGrid === 'function') _renderSearchHomeGrid();
        }
        if (playerCurrentTrack) _prefetchNextTracks(playerCurrentTrack.track_key);
    } catch(e) {
        console.error('Map load error:', e);
        loading.classList.add('hidden');
        empty.classList.remove('hidden');
    }
}

function renderMusicMap(canvas, tracks) {
    if (_mapLoopDestroy) { _mapLoopDestroy(); _mapLoopDestroy = null; }

    const COVER = 140, GAP = 50, LABEL_H = 42, STEP = COVER + GAP;
    const VSTEP = COVER + LABEL_H + GAP;

    window.mapCamTarget = null;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const lw = () => window.innerWidth;
    const lh = () => window.innerHeight;

    const maxCol = Math.max(...tracks.map(t => t.grid_col ?? t.x ?? 0));
    const maxRow = Math.max(...tracks.map(t => t.grid_row ?? t.y ?? 0));

    // col/row 오프셋 — 그리드 확장 시 px 계산 기준점
    let colOffset = maxCol / 2;
    let rowOffset = maxRow / 2;

    let grid = tracks.map(track => {
        const col = track.grid_col ?? track.x ?? 0;
        const row = track.grid_row ?? track.y ?? 0;
        const px = col * STEP - colOffset * STEP;
        const py = row * VSTEP - rowOffset * VSTEP;
        const spread = 2.5;
        return { track, col, row, px, py, apx: px * spread, apy: py * spread, animT: 0 };
    });

    // 점유 셀 추적
    const occupiedCells = new Set(grid.map(g => `${g.col},${g.row}`));
    // 추천 로딩 중인 track_key Set
    const loadingSeeds = new Set();

    const images = {};
    const TARGET_SCALE = window.innerWidth <= 768 ? 0.65 : 0.95;
    const MIN_SCALE = 0.15, MAX_SCALE = 2.0;
    // 모든 트랙의 실제 평균 좌표를 구해 화면 중앙에 맞춤
    const avgPx = grid.reduce((s, g) => s + g.px, 0) / grid.length;
    const avgPy = grid.reduce((s, g) => s + g.py, 0) / grid.length;
    const initX = lw() / 2 - avgPx * TARGET_SCALE;
    const initY = lh() / 2 - avgPy * TARGET_SCALE;
    let cam = { x: initX, y: initY, scale: TARGET_SCALE, tx: initX, ty: initY };
    let destroyed = false;

    const PAD = COVER * 2;
    let camBounds = { gxMin: 0, gxMax: 0, gyMin: 0, gyMax: 0 };
    function recalcBounds() {
        camBounds.gxMin = Math.min(...grid.map(g=>g.px)) - PAD;
        camBounds.gxMax = Math.max(...grid.map(g=>g.px)) + PAD;
        camBounds.gyMin = Math.min(...grid.map(g=>g.py)) - PAD;
        camBounds.gyMax = Math.max(...grid.map(g=>g.py)) + PAD;
    }
    recalcBounds();

    function clampCam() {
        const s = cam.scale, w = lw(), h = lh();
        cam.tx = Math.max(-camBounds.gxMax * s, Math.min(w - camBounds.gxMin * s, cam.tx));
        cam.ty = Math.max(-camBounds.gyMax * s, Math.min(h - camBounds.gyMin * s, cam.ty));
    }
    let hoveredItem = null;
    let selectedItem = null;
    const hoverScales = new Map();
    let isDragging = false, dragStart = {x:0,y:0}, camStart = {x:0,y:0};

    const truncCache = new Map();
    let lastTruncScale = -1;
    function truncCached(ctx, text, maxW, key) {
        if (lastTruncScale !== cam.scale) { truncCache.clear(); lastTruncScale = cam.scale; }
        const ckey = key + '|' + maxW.toFixed(1);
        if (truncCache.has(ckey)) return truncCache.get(ckey);
        const result = truncate(ctx, text, maxW);
        truncCache.set(ckey, result);
        return result;
    }

    let drawOrder = [...grid];
    let lastHoveredItem = null;

    // ── 추천 확장: 클릭 트랙 주변 셀에 추천곡 채우기 ─────────────────────────
    function _spiralCells(centerCol, centerRow, count) {
        // BFS로 가까운 순서대로 주변 셀 탐색 (기존 커버 포함)
        const cells = [];
        const visited = new Set([`${centerCol},${centerRow}`]);
        const queue = [[centerCol, centerRow]];
        const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        while (queue.length > 0 && cells.length < count) {
            const [c, r] = queue.shift();
            for (const [dc, dr] of dirs) {
                const nc = c + dc, nr = r + dr;
                const key = `${nc},${nr}`;
                if (visited.has(key)) continue;
                visited.add(key);
                queue.push([nc, nr]);
                cells.push([nc, nr]);
                if (cells.length >= count) break;
            }
        }
        return cells;
    }

    function _colRowToPx(col, row) {
        return {
            px: col * STEP - colOffset * STEP,
            py: row * VSTEP - rowOffset * VSTEP,
        };
    }

    async function _expandWithRecommend(item) {
        const track = item.track;
        if (loadingSeeds.has(track.track_key)) return;
        loadingSeeds.add(track.track_key);

        const EXPAND = 20;
        const emptyCells = _spiralCells(item.col, item.row, EXPAND);
        if (emptyCells.length === 0) { loadingSeeds.delete(track.track_key); return; }

        // 1. ghost 로딩 아이템 추가 (기존 커버가 있으면 교체)
        const ghostItems = emptyCells.map(([col, row]) => {
            const { px, py } = _colRowToPx(col, row);
            const key = `${col},${row}`;
            // 해당 셀에 기존 아이템 있으면 제거 (seed 커버는 보존)
            const existIdx = grid.findIndex(g => g.col === col && g.row === row && !g.isGhost && g !== item);
            if (existIdx !== -1) grid.splice(existIdx, 1);
            const ghost = {
                track: { track_key: `__ghost_${col}_${row}`, isLoading: true, loadingPhase: Math.random() },
                col, row, px, py, apx: px, apy: py, animT: 1,
                isGhost: true,
                seedKey: track.track_key,
            };
            occupiedCells.add(key);
            grid.push(ghost);
            return ghost;
        });
        drawOrder = [...grid];
        recalcBounds();

        // 2. recommend API
        let recTracks = [];
        try {
            const res = await fetch(`${API_BASE_URL}/recommend`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
                body: JSON.stringify({ track_key: track.track_key, num_recommendations: EXPAND }),
            });
            if (res.ok) {
                const data = await res.json();
                recTracks = (data.recommendations || []).slice(0, EXPAND);
            }
        } catch(e) { console.warn('[expand] fetch failed:', e); }

        if (destroyed) return;

        // 3. ghost → 실제 트랙으로 교체
        const favKeys = new Set((lastFavorites || []).map(f => f.track_key));
        const existingKeys = new Set(grid.filter(g => !g.isGhost).map(g => g.track.track_key));
        recTracks.forEach((rec, i) => {
            const ghost = ghostItems[i];
            if (!ghost) return;
            const recTrack = { ...rec, title: rec.title || rec.track, is_favorite: favKeys.has(rec.track_key), is_seed: false };
            ghost.track = recTrack;
            ghost.isGhost = false;
            ghost.animT = 0;
            // 이미지 프리로드
            if (rec.cover_image_url) {
                const img = new Image(); img.crossOrigin = 'anonymous';
                img.onload = () => { images[rec.track_key] = img; };
                img.onerror = () => { images[rec.track_key] = null; };
                img.src = rec.cover_image_url;
            }
        });
        // 남은 ghost 제거 (추천곡이 부족할 경우)
        ghostItems.slice(recTracks.length).forEach(ghost => {
            const idx = grid.indexOf(ghost);
            if (idx !== -1) { grid.splice(idx, 1); occupiedCells.delete(`${ghost.col},${ghost.row}`); }
        });

        drawOrder = [...grid];
        recalcBounds();
        loadingSeeds.delete(track.track_key);
    }

    Promise.all(tracks.map(t => {
        if (!t.cover_image_url) return Promise.resolve();
        return new Promise(resolve => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { images[t.track_key] = img; resolve(); };
            img.onerror = () => { images[t.track_key] = null; resolve(); };
            img.src = t.cover_image_url;
        });
    })).then(() => {
        for (const item of grid) item.animT = 0;
        _mapLoopDestroy = () => {
            destroyed = true;
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('resize', onResize);
            onMapDestroy();
        };
        requestAnimationFrame(loop);
    });

    function toScreen(px, py) {
        return { sx: px * cam.scale + cam.x, sy: py * cam.scale + cam.y };
    }

    function roundRect(ctx, x, y, w, h, r) {
        const tl = typeof r === 'object' ? (r.tl||0) : r;
        const tr = typeof r === 'object' ? (r.tr||0) : r;
        const br = typeof r === 'object' ? (r.br||0) : r;
        const bl = typeof r === 'object' ? (r.bl||0) : r;
        ctx.beginPath();
        ctx.moveTo(x+tl,y); ctx.lineTo(x+w-tr,y);
        ctx.quadraticCurveTo(x+w,y,x+w,y+tr); ctx.lineTo(x+w,y+h-br);
        ctx.quadraticCurveTo(x+w,y+h,x+w-br,y+h); ctx.lineTo(x+bl,y+h);
        ctx.quadraticCurveTo(x,y+h,x,y+h-bl); ctx.lineTo(x,y+tl);
        ctx.quadraticCurveTo(x,y,x+tl,y); ctx.closePath();
    }

    function truncate(ctx, text, maxW) {
        if (!text) return '';
        if (ctx.measureText(text).width <= maxW) return text;
        let t = text;
        while (t.length > 1 && ctx.measureText(t+'…').width > maxW) t = t.slice(0,-1);
        return t+'…';
    }

    let mousePos = { x: -1, y: -1 };
    let velocity = { x: 0, y: 0 };
    let lastDragPos = { x: 0, y: 0 };

    function loop() {
        if (destroyed) return;
        requestAnimationFrame(loop);
        if (document.getElementById('mapView').classList.contains('hidden')) return;

        if (!isDragging && mousePos.x >= 0) {
            const EDGE = 0.1;
            const SPEED = 16;
            const rect = canvas.getBoundingClientRect();
            const cx = mousePos.x - rect.left, cy = mousePos.y - rect.top;
            const w = rect.width, h = rect.height;
            const nx = cx / w, ny = cy / h;
            if (nx < EDGE)        cam.tx += SPEED * (EDGE - nx) / EDGE;
            else if (nx > 1-EDGE) cam.tx -= SPEED * (nx - (1-EDGE)) / EDGE;
            if (ny < EDGE)        cam.ty += SPEED * (EDGE - ny) / EDGE;
            else if (ny > 1-EDGE) cam.ty -= SPEED * (ny - (1-EDGE)) / EDGE;
        }

        if (!isDragging) {
            cam.tx += velocity.x;
            cam.ty += velocity.y;
            velocity.x *= 0.88;
            velocity.y *= 0.88;
            if (Math.abs(velocity.x) < 0.1) velocity.x = 0;
            if (Math.abs(velocity.y) < 0.1) velocity.y = 0;
        }

        if (window.mapCamTarget) {
            const t = window.mapCamTarget;
            cam.tx = lw() / 2 - t.px * cam.scale;
            cam.ty = lh() / 2 - t.py * cam.scale;
            window.mapCamTarget = null;
        }

        clampCam();
        cam.x += (cam.tx - cam.x) * 0.22;
        cam.y += (cam.ty - cam.y) * 0.22;

        for (const item of grid) {
            if (item.animT < 1) item.animT = Math.min(1, item.animT + 0.014);
        }

        ctx.clearRect(0, 0, lw(), lh());

        const cx = lw() / 2, cy = lh() / 2;

        if (hoveredItem !== lastHoveredItem) {
            lastHoveredItem = hoveredItem;
            drawOrder = [...grid].sort((a,b) => {
                const r = t => hoveredItem===t?3:t.isGhost?-1:t.track.is_seed?1:0;
                return r(a)-r(b);
            });
        }


        for (const item of drawOrder) {
            const { track, px, py, apx, apy, animT } = item;
            const e = 1 - Math.pow(1 - animT, 3);
            const curPx = apx + (px - apx) * e;
            const curPy = apy + (py - apy) * e;
            const { sx, sy } = toScreen(curPx, curPy);
            const ndx = (sx - cx) / (lw() * 0.48);
            const ndy = (sy - cy) / (lh() * 0.48);
            const pf = Math.max(0.3, 1 - Math.sqrt(ndx*ndx+ndy*ndy) * 0.58);
            const size = COVER * cam.scale * pf;
            const half = size / 2;

            item.screenX = sx; item.screenY = sy; item.screenHalf = half;

            if (sx+half < 0 || sx-half > lw() || sy+half < 0 || sy-half > lh()) continue;

            const r = size * 0.12;

            // ── ghost 로딩 셀 렌더 ──
            if (item.isGhost) {
                const shimmer = 0.38 + 0.15 * Math.sin(Date.now() / 900 + item.track.loadingPhase * Math.PI * 2);
                ctx.save();
                ctx.translate(sx, sy);
                ctx.beginPath(); roundRect(ctx, -half, -half, size, size, r); ctx.clip();
                ctx.fillStyle = `rgba(200,200,200,${shimmer})`;
                ctx.fillRect(-half, -half, size, size);
                ctx.restore();
                continue;
            }

            const img = images[track.track_key];
            const isHov = hoveredItem === item;
            const isSeed = track.is_seed;
            const isFav = track.is_favorite;
            const isBridge = track.is_bridge;

            ctx.save();
            ctx.translate(sx, sy);
            ctx.beginPath(); roundRect(ctx,-half,-half,size,size,r); ctx.clip();
            if (img) { ctx.drawImage(img,-half,-half,size,size); }
            else { ctx.fillStyle='#e8e8e4'; ctx.fill(); }
            if (!isSeed && !isFav && !isHov) { ctx.fillStyle='rgba(0,0,0,.18)'; ctx.fillRect(-half,-half,size,size); }
            if (isHov) { ctx.fillStyle='rgba(0,0,0,.12)'; ctx.fillRect(-half,-half,size,size); }
            ctx.restore();

            const txtAlpha = Math.min(1, Math.max(0, (animT - 0.7) / 0.3));
            if (txtAlpha > 0) {
                const lblSz = Math.max(11, size * 0.14);
                const lblY = sy + half + 5;
                ctx.save();
                ctx.globalAlpha = txtAlpha;
                ctx.textAlign='center'; ctx.textBaseline='top';
                ctx.font=`600 ${lblSz}px -apple-system,sans-serif`;
                ctx.fillStyle=isHov?'rgba(0,0,0,1)':'rgba(0,0,0,0.75)';
                ctx.fillText(truncCached(ctx, track.title || track.track_name, size*1.1, track.track_key+'t'), sx, lblY);
                ctx.font=`${lblSz*.85}px -apple-system,sans-serif`;
                ctx.fillStyle=isHov?'rgba(0,0,0,0.6)':'rgba(0,0,0,0.42)';
                ctx.fillText(truncCached(ctx, track.artist, size*1.1, track.track_key+'a'), sx, lblY+lblSz+4);
                ctx.restore();
            }

            if (!isSeed && isHov) {
                ctx.save(); ctx.translate(sx,sy);
                ctx.beginPath(); roundRect(ctx,-half,-half,size,size,r);
                ctx.strokeStyle='rgba(0,0,0,.35)'; ctx.lineWidth=Math.max(1.5,size*.03); ctx.shadowColor='transparent'; ctx.shadowBlur=0;
                ctx.stroke(); ctx.restore();
            }
        }

        // hover 버튼 맨 마지막에 그리기 (다른 모든 요소 위)
        if (hoveredItem && !hoveredItem.isGhost) _drawHoverButtons(hoveredItem);
    }

    const newWrap = canvas.parentElement;

    function hitTest(mx, my) {
        const rect = canvas.getBoundingClientRect();
        const cx = mx - rect.left;
        const cy = my - rect.top;
        for (let i=grid.length-1; i>=0; i--) {
            const item = grid[i];
            const { screenX: sx, screenY: sy, screenHalf: half } = item;
            if (sx===undefined) continue;
            if (cx>=sx-half&&cx<=sx+half&&cy>=sy-half&&cy<=sy+half) return item;
        }
        return null;
    }

    const mapTooltip = document.getElementById('mapTooltip');

    // ── hover 버튼 영역 (canvas draw, DOM 없음) ───────────────────────────────
    // hover 중인 아이템의 하단에 하트/dots 버튼을 canvas에 직접 그림
    // 클릭 판정은 mouseup에서 좌표로 직접 계산
    let _mapHoverTrack = null;

    function _drawHoverButtons(item) {
        if (!item || item.isGhost) return;
        const { screenX: sx, screenY: sy, screenHalf: half } = item;
        if (!sx) return;
        const size = half * 2;
        const r = size * 0.12;

        // ── 하단 버튼 바 (dots 왼쪽 / 하트 오른쪽) ──
        const btnH = Math.max(22, size * 0.26);
        const btnW = size * 0.44;
        const by = sy + half - btnH;

        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath(); roundRect(ctx, sx - half, by, btnW, btnH, { tl:0, tr:r*0.6, bl:r, br:0 }); ctx.fill();
        ctx.beginPath(); roundRect(ctx, sx + half - btnW, by, btnW, btnH, { tl:r*0.6, tr:0, bl:0, br:r }); ctx.fill();
        ctx.restore();

        // dots (가로 3개 원)
        const dotR = Math.max(1.5, size * 0.025);
        const dotCy = by + btnH / 2;
        const dotCx = sx - half + btnW / 2;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        [-1, 0, 1].forEach(i => {
            ctx.beginPath();
            ctx.arc(dotCx + i * dotR * 2.8, dotCy, dotR, 0, Math.PI * 2);
            ctx.fill();
        });

        // 하트
        const isFav = !!(lastFavorites||[]).find(f=>f.track_key===item.track.track_key);
        const hcx = sx + half - btnW / 2;
        const hcy = by + btnH / 2;
        const hs = Math.max(5, size * 0.095) / 12;
        ctx.save();
        ctx.translate(hcx - 12 * hs, hcy - 12 * hs);
        ctx.scale(hs, hs);
        const heartPath = new Path2D('M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z');
        if (isFav) {
            ctx.fillStyle = '#fff';
            ctx.fill(heartPath);
        } else {
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
            ctx.lineWidth = 2 / hs;
            ctx.lineJoin = 'round'; ctx.lineCap = 'round';
            ctx.stroke(heartPath);
        }
        ctx.restore();

        // ── 오른쪽 위 재생 버튼 ──
        const playSize = Math.max(20, size * 0.28);
        const playCx = sx + half - playSize * 0.6;
        const playCy = sy - half + playSize * 0.6;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath(); ctx.arc(playCx, playCy, playSize * 0.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        {
            const ts = playSize * 0.22;
            ctx.beginPath();
            ctx.moveTo(playCx - ts * 0.5, playCy - ts);
            ctx.lineTo(playCx + ts, playCy);
            ctx.lineTo(playCx - ts * 0.5, playCy + ts);
            ctx.closePath(); ctx.fill();
        }
        ctx.restore();

        // 클릭 판정용 영역
        item._btnDotsRect  = { x: sx - half,        y: by, w: btnW, h: btnH };
        item._btnHeartRect = { x: sx + half - btnW, y: by, w: btnW, h: btnH };
        item._btnPlayRect  = { x: playCx - playSize*0.5, y: playCy - playSize*0.5, w: playSize, h: playSize };
    }

    function _rectHit(rect, cx, cy) {
        return cx >= rect.x && cx <= rect.x + rect.w && cy >= rect.y && cy <= rect.y + rect.h;
    }

    function _updateHoverOverlay(item) {
        _mapHoverTrack = (item && !item.isGhost) ? item.track : null;
    }

    const onMapDestroy = () => {};

    const onMouseMove = e => {
        if (!isDragging) return;
        velocity={x:e.clientX-lastDragPos.x, y:e.clientY-lastDragPos.y};
        lastDragPos={x:e.clientX,y:e.clientY};
        cam.tx=camStart.x+(e.clientX-dragStart.x);
        cam.ty=camStart.y+(e.clientY-dragStart.y);
    };
    const onResize = () => {
        const d = window.devicePixelRatio || 1;
        canvas.width = window.innerWidth * d;
        canvas.height = window.innerHeight * d;
        canvas.style.width = window.innerWidth + 'px';
        canvas.style.height = window.innerHeight + 'px';
        ctx.scale(d, d);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('resize', onResize);

    new MutationObserver(() => {
        if (!document.contains(newWrap)) {
            destroyed = true;
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('resize', onResize);
            onMapDestroy();
        }
    }).observe(document.getElementById('mapView'), { childList: true, subtree: true });

    // 모든 이벤트를 canvas에 직접 등록 (newWrap이 클릭을 못 받는 문제 우회)
    canvas.addEventListener('mousemove', e => {
        mousePos = { x: e.clientX, y: e.clientY };
        if (isDragging) { hoveredItem=null; canvas.style.cursor='grabbing'; if (mapTooltip) mapTooltip.style.display='none'; _updateHoverOverlay(null); return; }
        const item=hitTest(e.clientX,e.clientY);
        hoveredItem=item;
        _updateHoverOverlay(item && !item.isGhost ? item : null);
        canvas.style.cursor=item?'pointer':'grab';
        if (mapTooltip) {
            if (item && !item.isGhost && !item.track.is_seed) {
                const t = item.track;
                let html = '';
                if (t.is_bridge && t.bridge_seed_a && t.bridge_seed_b) {
                    const a = t.bridge_seed_a, b = t.bridge_seed_b;
                    html = `<span style="color:#2a7ee8;font-size:10px;letter-spacing:.05em">◆ 브릿지</span><br>`
                         + `<b>${a.title || a.key}</b> <span style="color:rgba(0,0,0,.45);font-size:10px">${a.artist || ''}</span> <span style="color:#2a7ee8;font-size:10px">${(a.sim*100).toFixed(0)}%</span><br>`
                         + `<b>${b.title || b.key}</b> <span style="color:rgba(0,0,0,.45);font-size:10px">${b.artist || ''}</span> <span style="color:#2a7ee8;font-size:10px">${(b.sim*100).toFixed(0)}%</span>`;
                }
                if (html) { mapTooltip.innerHTML=html; mapTooltip.style.left=(e.clientX+14)+'px'; mapTooltip.style.top=(e.clientY-10)+'px'; mapTooltip.style.display='block'; }
                else mapTooltip.style.display='none';
            } else mapTooltip.style.display='none';
        }
    });
    canvas.addEventListener('mouseleave', () => { mousePos={x:-1,y:-1}; hoveredItem=null; if (mapTooltip) mapTooltip.style.display='none'; _updateHoverOverlay(null); });
    let clickDownItem = null;
    let _singleClickTimer = null;
    canvas.onmousedown = e => {
        isDragging=true; dragStart={x:e.clientX,y:e.clientY}; camStart={x:cam.tx,y:cam.ty};
        lastDragPos={x:e.clientX,y:e.clientY}; velocity={x:0,y:0};
        canvas.style.cursor='grabbing';
        selectedItem=null;
        clickDownItem = hitTest(e.clientX, e.clientY);
    };
    window.addEventListener('mouseup', e => {
        if (!isDragging) return;
        const dx=Math.abs(e.clientX-dragStart.x), dy=Math.abs(e.clientY-dragStart.y);
        const moved=dx>8||dy>8;
        isDragging=false; canvas.style.cursor='grab';
        if (!moved) {
            velocity={x:0,y:0};
            const item = clickDownItem;
            clickDownItem = null;
            if (item && !item.isGhost) {
                const rect = canvas.getBoundingClientRect();
                const cx = e.clientX - rect.left;
                const cy = e.clientY - rect.top;
                if (item._btnPlayRect && _rectHit(item._btnPlayRect, cx, cy)) {
                    if (playerCurrentTrack && playerCurrentTrack.track_key === item.track.track_key) {
                        playerTogglePlayPause();
                    } else {
                        playWithAppleMusic(item.track);
                    }
                } else if (item._btnHeartRect && _rectHit(item._btnHeartRect, cx, cy)) {
                    toggleFavorite(item.track, null).then(() => {
                        item.track.is_favorite = !!(lastFavorites||[]).find(f=>f.track_key===item.track.track_key);
                    });
                } else if (item._btnDotsRect && _rectHit(item._btnDotsRect, cx, cy)) {
                    const fakeEl = { getBoundingClientRect: () => ({ left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY, width: 0, height: 0 }) };
                    _openTrackMenu(e, item.track, fakeEl, {});
                } else {
                    // 더블클릭이 올 수 있으므로 짧게 대기 후 추천 확장
                    clearTimeout(_singleClickTimer);
                    const _item = item;
                    _singleClickTimer = setTimeout(() => {
                        cam.tx = lw()/2 - _item.px*cam.scale;
                        cam.ty = lh()/2 - _item.py*cam.scale;
                        cam.x = cam.tx;
                        cam.y = cam.ty;
                        _expandWithRecommend(_item);
                    }, 230);
                }
            }
            selectedItem = null;
            if (window._closeMapSearchIfOpen) window._closeMapSearchIfOpen();
        } else {
            clickDownItem = null;
        }
    });
    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        cam.tx -= e.deltaX * 1.2;
        cam.ty -= e.deltaY * 1.2;
        clampCam();
    },{passive:false});
    canvas.addEventListener('dblclick', e => {
        clearTimeout(_singleClickTimer);
        const item=hitTest(e.clientX,e.clientY);
        if (!item) return;
        const flash = document.createElement('div');
        flash.style.cssText = `position:fixed;left:${item.screenX}px;top:${item.screenY}px;transform:translate(-50%,-50%) scale(0.6);width:56px;height:56px;border-radius:50%;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:999;transition:transform .18s ease,opacity .3s ease;`;
        flash.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22" fill="white"><polygon points="6,3 19,11 6,19"/></svg>';
        document.body.appendChild(flash);
        requestAnimationFrame(() => {
            flash.style.transform = 'translate(-50%,-50%) scale(1)';
            flash.style.opacity = '1';
        });
        setTimeout(() => {
            flash.style.opacity = '0';
            flash.style.transform = 'translate(-50%,-50%) scale(1.3)';
            setTimeout(() => flash.remove(), 300);
        }, 350);
        openTrackOnYouTube(item.track);
    });

    // 터치 이벤트
    let touchStartX = 0, touchStartY = 0, touchCamX = 0, touchCamY = 0;
    let lastTouchDist = 0, pinching = false;
    let touchMoved = false;

    canvas.addEventListener('touchstart', e => {
        if (e.touches.length === 1) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            touchCamX = cam.tx; touchCamY = cam.ty;
            touchMoved = false;
            velocity = { x: 0, y: 0 };
            pinching = false;
        } else if (e.touches.length === 2) {
            pinching = true;
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            lastTouchDist = Math.sqrt(dx*dx + dy*dy);
        }
    }, { passive: true });

    canvas.addEventListener('touchmove', e => {
        e.preventDefault();
        if (e.touches.length === 1 && !pinching) {
            const dx = e.touches[0].clientX - touchStartX;
            const dy = e.touches[0].clientY - touchStartY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) touchMoved = true;
            velocity = { x: e.touches[0].clientX - (touchStartX + (cam.tx - touchCamX)), y: e.touches[0].clientY - (touchStartY + (cam.ty - touchCamY)) };
            cam.tx = touchCamX + dx;
            cam.ty = touchCamY + dy;
            clampCam();
        } else if (e.touches.length === 2 && pinching) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const dist = Math.sqrt(dx*dx + dy*dy);
            const scale = dist / lastTouchDist;
            const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            const my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cam.scale * scale));
            const sf = newScale / cam.scale;
            cam.tx = mx - (mx - cam.tx) * sf;
            cam.ty = my - (my - cam.ty) * sf;
            cam.x = mx - (mx - cam.x) * sf;
            cam.y = my - (my - cam.y) * sf;
            cam.scale = newScale;
            lastTouchDist = dist;
            clampCam();
        }
    }, { passive: false });

    canvas.addEventListener('touchend', e => {
        if (!touchMoved && !pinching && e.changedTouches.length === 1) {
            velocity = { x: 0, y: 0 };
            const item = hitTest(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
            if (item) {
                if (playerCurrentTrack && playerCurrentTrack.track_key === item.track.track_key) {
                    playerTogglePlayPause();
                } else {
                    openTrackOnYouTube(item.track);
                }
            }
            if (window._closeMapSearchIfOpen) window._closeMapSearchIfOpen();
        }
        pinching = false;
    }, { passive: true });
}

// ===== Search Home Map (원근 없는 균일 격자) =====
let _searchMapLoopDestroy = null;

function renderSearchMap(canvas, tracks, overlay) {
    if (_searchMapLoopDestroy) { _searchMapLoopDestroy(); _searchMapLoopDestroy = null; }

    const COVER = 130, GAP = 14, LABEL_H = 36, STEP = COVER + GAP;
    const VSTEP = COVER + LABEL_H + GAP;

    const dpr = window.devicePixelRatio || 1;
    // searchBody 크기 기준 (canvas.offsetWidth는 초기화 타이밍 문제)
    const sbody = document.getElementById('searchBody');
    const bodyW = () => sbody ? sbody.offsetWidth : window.innerWidth;
    const bodyH = () => sbody ? sbody.offsetHeight : window.innerHeight;
    const setSize = () => {
        const w = bodyW(), h = bodyH();
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
    };
    setSize();
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const lw = bodyW;
    const lh = bodyH;

    const maxCol = Math.max(...tracks.map(t => t.grid_col ?? t.x ?? 0));
    const maxRow = Math.max(...tracks.map(t => t.grid_row ?? t.y ?? 0));
    let colOffset = maxCol / 2;
    let rowOffset = maxRow / 2;

    let grid = tracks.map(track => {
        const col = track.grid_col ?? track.x ?? 0;
        const row = track.grid_row ?? track.y ?? 0;
        const px = col * STEP - colOffset * STEP;
        const py = row * VSTEP - rowOffset * VSTEP;
        return { track, col, row, px, py, animT: 0 };
    });

    const occupiedCells = new Set(grid.map(g => `${g.col},${g.row}`));
    const loadingSeeds = new Set();
    const images = {};

    const TARGET_SCALE = window.innerWidth <= 768 ? 0.7 : 1.0;
    const MIN_SCALE = 0.2, MAX_SCALE = 2.5;
    const avgPx = grid.reduce((s, g) => s + g.px, 0) / grid.length;
    const avgPy = grid.reduce((s, g) => s + g.py, 0) / grid.length;
    const initX = lw() / 2 - avgPx * TARGET_SCALE;
    const initY = lh() / 2 - avgPy * TARGET_SCALE;
    let cam = { x: initX, y: initY, scale: TARGET_SCALE, tx: initX, ty: initY };
    let destroyed = false;

    const PAD = COVER * 2;
    let camBounds = { gxMin: 0, gxMax: 0, gyMin: 0, gyMax: 0 };
    function recalcBounds() {
        camBounds.gxMin = Math.min(...grid.map(g=>g.px)) - PAD;
        camBounds.gxMax = Math.max(...grid.map(g=>g.px)) + PAD;
        camBounds.gyMin = Math.min(...grid.map(g=>g.py)) - PAD;
        camBounds.gyMax = Math.max(...grid.map(g=>g.py)) + PAD;
    }
    recalcBounds();

    function clampCam() {
        const s = cam.scale, w = lw(), h = lh();
        cam.tx = Math.max(-camBounds.gxMax * s, Math.min(w - camBounds.gxMin * s, cam.tx));
        cam.ty = Math.max(-camBounds.gyMax * s, Math.min(h - camBounds.gyMin * s, cam.ty));
    }

    let hoveredItem = null;
    let isDragging = false, dragStart = {x:0,y:0}, camStart = {x:0,y:0};
    let velocity = {x:0, y:0}, lastDragPos = {x:0,y:0};
    let drawOrder = [...grid];
    let lastHoveredItem = null;

    const truncCache = new Map();
    let lastTruncScale = -1;
    function truncate(ctx, text, maxW) {
        if (!text) return '';
        if (ctx.measureText(text).width <= maxW) return text;
        let t = text;
        while (t.length > 1 && ctx.measureText(t+'…').width > maxW) t = t.slice(0,-1);
        return t+'…';
    }
    function truncCached(ctx, text, maxW, key) {
        if (lastTruncScale !== cam.scale) { truncCache.clear(); lastTruncScale = cam.scale; }
        const ckey = key + '|' + maxW.toFixed(1);
        if (truncCache.has(ckey)) return truncCache.get(ckey);
        const r = truncate(ctx, text, maxW);
        truncCache.set(ckey, r);
        return r;
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y);
        ctx.quadraticCurveTo(x+w,y,x+w,y+r); ctx.lineTo(x+w,y+h-r);
        ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h); ctx.lineTo(x+r,y+h);
        ctx.quadraticCurveTo(x,y+h,x,y+h-r); ctx.lineTo(x,y+r);
        ctx.quadraticCurveTo(x,y,x+r,y); ctx.closePath();
    }

    function toScreen(px, py) {
        return { sx: px * cam.scale + cam.x, sy: py * cam.scale + cam.y };
    }

    function hitTest(mx, my) {
        const rect = canvas.getBoundingClientRect();
        const cx = mx - rect.left, cy = my - rect.top;
        for (let i = grid.length-1; i >= 0; i--) {
            const item = grid[i];
            const { screenX: sx, screenY: sy, screenHalf: half } = item;
            if (sx===undefined) continue;
            if (cx>=sx-half&&cx<=sx+half&&cy>=sy-half&&cy<=sy+half) return item;
        }
        return null;
    }

    // 오버레이 접힘 상태
    let overlayCollapsed = false;
    function collapseOverlay() {
        if (overlayCollapsed || !overlay) return;
        overlayCollapsed = true;
        overlay.classList.add('search-map-overlay--collapsed');
    }

    // 추천 확장 (취향지도와 동일)
    function _spiralCells(centerCol, centerRow, count) {
        const cells = [];
        const visited = new Set([`${centerCol},${centerRow}`]);
        const queue = [[centerCol, centerRow]];
        const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        while (queue.length > 0 && cells.length < count) {
            const [c, r] = queue.shift();
            for (const [dc, dr] of dirs) {
                const nc = c+dc, nr = r+dr;
                const key = `${nc},${nr}`;
                if (visited.has(key)) continue;
                visited.add(key); queue.push([nc,nr]); cells.push([nc,nr]);
                if (cells.length >= count) break;
            }
        }
        return cells;
    }

    async function _expandWithRecommend(item) {
        const track = item.track;
        if (loadingSeeds.has(track.track_key)) return;
        loadingSeeds.add(track.track_key);
        const EXPAND = 20;
        const emptyCells = _spiralCells(item.col, item.row, EXPAND);
        if (!emptyCells.length) { loadingSeeds.delete(track.track_key); return; }
        const ghostItems = emptyCells.map(([col, row]) => {
            const px = col * STEP - colOffset * STEP;
            const py = row * VSTEP - rowOffset * VSTEP;
            const existIdx = grid.findIndex(g => g.col===col && g.row===row && !g.isGhost && g!==item);
            if (existIdx !== -1) grid.splice(existIdx, 1);
            const ghost = { track: { track_key: `__ghost_${col}_${row}`, isLoading:true, loadingPhase:Math.random() }, col, row, px, py, animT:1, isGhost:true, seedKey:track.track_key };
            occupiedCells.add(`${col},${row}`);
            grid.push(ghost);
            return ghost;
        });
        drawOrder = [...grid];
        recalcBounds();
        let recTracks = [];
        try {
            const res = await fetch(`${API_BASE_URL}/recommend`, { method:'POST', headers:{'Content-Type':'application/json',...getAuthHeaders()}, body:JSON.stringify({track_key:track.track_key,num_recommendations:EXPAND}) });
            if (res.ok) { const data = await res.json(); recTracks = (data.recommendations||[]).slice(0,EXPAND); }
        } catch(e) {}
        if (destroyed) return;
        const favKeys = new Set((lastFavorites||[]).map(f=>f.track_key));
        recTracks.forEach((rec,i) => {
            const ghost = ghostItems[i]; if (!ghost) return;
            ghost.track = {...rec, title:rec.title||rec.track, is_favorite:favKeys.has(rec.track_key), is_seed:false};
            ghost.isGhost = false; ghost.animT = 0;
            if (rec.cover_image_url) { const img=new Image(); img.crossOrigin='anonymous'; img.onload=()=>{images[rec.track_key]=img;}; img.onerror=()=>{images[rec.track_key]=null;}; img.src=rec.cover_image_url; }
        });
        ghostItems.slice(recTracks.length).forEach(ghost => { const idx=grid.indexOf(ghost); if(idx!==-1){grid.splice(idx,1);occupiedCells.delete(`${ghost.col},${ghost.row}`);}});
        drawOrder = [...grid];
        recalcBounds();
        loadingSeeds.delete(track.track_key);
    }

    // 이미지 프리로드 후 루프 시작
    Promise.all(tracks.map(t => {
        if (!t.cover_image_url) return Promise.resolve();
        return new Promise(resolve => {
            const img = new Image(); img.crossOrigin='anonymous';
            img.onload=()=>{images[t.track_key]=img;resolve();}; img.onerror=()=>{images[t.track_key]=null;resolve();}; img.src=t.cover_image_url;
        });
    })).then(() => {
        for (const item of grid) item.animT = 0;
        requestAnimationFrame(loop);
    });

    function loop() {
        if (destroyed) return;
        requestAnimationFrame(loop);
        // searchHome이 숨겨지면 그리기 중단
        const home = document.getElementById('searchHome');
        if (!home || home.style.display === 'none') return;

        if (!isDragging) {
            cam.tx += velocity.x; cam.ty += velocity.y;
            velocity.x *= 0.88; velocity.y *= 0.88;
            if (Math.abs(velocity.x) < 0.1) velocity.x = 0;
            if (Math.abs(velocity.y) < 0.1) velocity.y = 0;
        }
        clampCam();
        cam.x += (cam.tx - cam.x) * 0.22;
        cam.y += (cam.ty - cam.y) * 0.22;

        for (const item of grid) {
            if (item.animT < 1) item.animT = Math.min(1, item.animT + 0.016);
        }

        ctx.clearRect(0, 0, lw(), lh());

        if (hoveredItem !== lastHoveredItem) {
            lastHoveredItem = hoveredItem;
            drawOrder = [...grid].sort((a,b) => {
                const r = t => hoveredItem===t?3:t.isGhost?-1:t.track.is_seed?1:0;
                return r(a)-r(b);
            });
        }

        for (const item of drawOrder) {
            const { track, px, py, animT } = item;
            const e = 1 - Math.pow(1 - animT, 3);
            const { sx, sy } = toScreen(px, py);
            // 원근 없음 — 균일 크기
            const size = COVER * cam.scale;
            const half = size / 2;

            item.screenX = sx; item.screenY = sy; item.screenHalf = half;
            if (sx+half < 0 || sx-half > lw() || sy+half < 0 || sy-half > lh()) continue;

            const r = size * 0.1;

            if (item.isGhost) {
                const shimmer = 0.3 + 0.12 * Math.sin(Date.now()/900 + item.track.loadingPhase * Math.PI * 2);
                ctx.save(); ctx.translate(sx, sy);
                ctx.beginPath(); roundRect(ctx,-half,-half,size,size,r); ctx.clip();
                ctx.globalAlpha = e;
                ctx.fillStyle = `rgba(200,200,200,${shimmer})`; ctx.fillRect(-half,-half,size,size);
                ctx.restore();
                continue;
            }

            const img = images[track.track_key];
            const isHov = hoveredItem === item;
            const isSeed = track.is_seed;

            ctx.save();
            ctx.translate(sx, sy);
            ctx.globalAlpha = e;
            ctx.beginPath(); roundRect(ctx,-half,-half,size,size,r); ctx.clip();
            if (img) { ctx.drawImage(img,-half,-half,size,size); }
            else { ctx.fillStyle='#e8e8e4'; ctx.fill(); }
            if (!isSeed && !isHov) { ctx.fillStyle='rgba(0,0,0,.12)'; ctx.fillRect(-half,-half,size,size); }
            if (isHov) { ctx.fillStyle='rgba(0,0,0,.18)'; ctx.fillRect(-half,-half,size,size); }
            ctx.restore();

            const txtAlpha = Math.min(1, Math.max(0, (animT - 0.6) / 0.4)) * e;
            if (txtAlpha > 0 && size > 40) {
                const lblSz = Math.max(10, size * 0.12);
                const lblY = sy + half + 4;
                ctx.save();
                ctx.globalAlpha = txtAlpha;
                ctx.textAlign='center'; ctx.textBaseline='top';
                ctx.font=`600 ${lblSz}px -apple-system,sans-serif`;
                ctx.fillStyle = isHov ? 'rgba(0,0,0,0.9)' : 'rgba(0,0,0,0.72)';
                ctx.fillText(truncCached(ctx, track.title||track.track_name, size*1.05, track.track_key+'t'), sx, lblY);
                ctx.font=`${lblSz*.85}px -apple-system,sans-serif`;
                ctx.fillStyle = isHov ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.42)';
                ctx.fillText(truncCached(ctx, track.artist, size*1.05, track.track_key+'a'), sx, lblY+lblSz+3);
                ctx.restore();
            }

            if (isHov) {
                ctx.save(); ctx.translate(sx,sy);
                ctx.beginPath(); roundRect(ctx,-half,-half,size,size,r);
                ctx.strokeStyle='rgba(0,0,0,.3)'; ctx.lineWidth=Math.max(1.5,size*.025); ctx.stroke();
                ctx.restore();
                _drawSearchHoverButtons(item, size, half, r, ctx, sx, sy);
            }
        }
    }

    function _drawSearchHoverButtons(item, size, half, r, ctx, sx, sy) {
        const btnH = Math.max(22, size * 0.26);
        const btnW = size * 0.44;
        const by = sy + half - btnH;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        // dots bg
        ctx.moveTo(sx-half+r,by); ctx.lineTo(sx-half+btnW,by); ctx.lineTo(sx-half+btnW,by+btnH); ctx.lineTo(sx-half+r,by+btnH); ctx.quadraticCurveTo(sx-half,by+btnH,sx-half,by+btnH-r*0.6); ctx.lineTo(sx-half,by+r*0.6); ctx.quadraticCurveTo(sx-half,by,sx-half+r,by); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(sx+half-btnW,by); ctx.lineTo(sx+half-r,by); ctx.quadraticCurveTo(sx+half,by,sx+half,by+r*0.6); ctx.lineTo(sx+half,by+btnH-r*0.6); ctx.quadraticCurveTo(sx+half,by+btnH,sx+half-r,by+btnH); ctx.lineTo(sx+half-btnW,by+btnH); ctx.closePath(); ctx.fill();
        ctx.restore();

        const dotR = Math.max(1.5, size*0.025);
        const dotCy = by+btnH/2, dotCx = sx-half+btnW/2;
        ctx.fillStyle='rgba(255,255,255,0.9)';
        [-1,0,1].forEach(i => { ctx.beginPath(); ctx.arc(dotCx+i*dotR*2.8,dotCy,dotR,0,Math.PI*2); ctx.fill(); });

        const isFav = !!(lastFavorites||[]).find(f=>f.track_key===item.track.track_key);
        const hcx=sx+half-btnW/2, hcy=by+btnH/2;
        const hs=Math.max(5,size*0.095)/12;
        ctx.save(); ctx.translate(hcx-12*hs,hcy-12*hs); ctx.scale(hs,hs);
        const heartPath=new Path2D('M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z');
        if (isFav) { ctx.fillStyle='#fff'; ctx.fill(heartPath); }
        else { ctx.strokeStyle='rgba(255,255,255,0.9)'; ctx.lineWidth=2/hs; ctx.lineJoin='round'; ctx.lineCap='round'; ctx.stroke(heartPath); }
        ctx.restore();

        const playSize=Math.max(20,size*0.28), playCx=sx+half-playSize*0.6, playCy=sy-half+playSize*0.6;
        ctx.save(); ctx.fillStyle='rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(playCx,playCy,playSize*0.5,0,Math.PI*2); ctx.fill();
        ctx.fillStyle='#fff'; const ts=playSize*0.22;
        ctx.beginPath(); ctx.moveTo(playCx-ts*0.5,playCy-ts); ctx.lineTo(playCx+ts,playCy); ctx.lineTo(playCx-ts*0.5,playCy+ts); ctx.closePath(); ctx.fill(); ctx.restore();

        item._btnDotsRect  = { x:sx-half,        y:by, w:btnW, h:btnH };
        item._btnHeartRect = { x:sx+half-btnW,   y:by, w:btnW, h:btnH };
        item._btnPlayRect  = { x:playCx-playSize*0.5, y:playCy-playSize*0.5, w:playSize, h:playSize };
    }

    function _rectHit(rect,cx,cy) { return cx>=rect.x&&cx<=rect.x+rect.w&&cy>=rect.y&&cy<=rect.y+rect.h; }

    // ── 이벤트 ──
    let _singleClickTimer = null;
    let clickDownItem = null;

    canvas.addEventListener('mousemove', e => {
        if (isDragging) { hoveredItem=null; canvas.style.cursor='grabbing'; return; }
        const item=hitTest(e.clientX,e.clientY);
        hoveredItem=item; canvas.style.cursor=item?'pointer':'grab';
    });
    canvas.addEventListener('mouseleave', () => { hoveredItem=null; });

    canvas.onmousedown = e => {
        isDragging=true; dragStart={x:e.clientX,y:e.clientY}; camStart={x:cam.tx,y:cam.ty};
        lastDragPos={x:e.clientX,y:e.clientY}; velocity={x:0,y:0};
        canvas.style.cursor='grabbing';
        clickDownItem=hitTest(e.clientX,e.clientY);
        collapseOverlay();
    };

    const onMouseMove = e => {
        if (!isDragging) return;
        velocity={x:e.clientX-lastDragPos.x,y:e.clientY-lastDragPos.y};
        lastDragPos={x:e.clientX,y:e.clientY};
        cam.tx=camStart.x+(e.clientX-dragStart.x);
        cam.ty=camStart.y+(e.clientY-dragStart.y);
    };
    window.addEventListener('mousemove', onMouseMove);

    window.addEventListener('mouseup', e => {
        if (!isDragging) return;
        const dx=Math.abs(e.clientX-dragStart.x), dy=Math.abs(e.clientY-dragStart.y);
        const moved=dx>8||dy>8;
        isDragging=false; canvas.style.cursor='grab';
        if (!moved) {
            velocity={x:0,y:0};
            const item=clickDownItem; clickDownItem=null;
            if (item && !item.isGhost) {
                const rect=canvas.getBoundingClientRect(), cx=e.clientX-rect.left, cy=e.clientY-rect.top;
                if (item._btnPlayRect && _rectHit(item._btnPlayRect,cx,cy)) {
                    if (playerCurrentTrack&&playerCurrentTrack.track_key===item.track.track_key) playerTogglePlayPause();
                    else playWithAppleMusic(item.track);
                } else if (item._btnHeartRect && _rectHit(item._btnHeartRect,cx,cy)) {
                    toggleFavorite(item.track,null).then(()=>{ item.track.is_favorite=!!(lastFavorites||[]).find(f=>f.track_key===item.track.track_key); });
                } else if (item._btnDotsRect && _rectHit(item._btnDotsRect,cx,cy)) {
                    const fakeEl={getBoundingClientRect:()=>({left:e.clientX,top:e.clientY,right:e.clientX,bottom:e.clientY,width:0,height:0})};
                    _openTrackMenu(e,item.track,fakeEl,{});
                } else {
                    clearTimeout(_singleClickTimer);
                    const _item=item;
                    _singleClickTimer=setTimeout(()=>{
                        cam.tx=lw()/2-_item.px*cam.scale; cam.ty=lh()/2-_item.py*cam.scale;
                        cam.x=cam.tx; cam.y=cam.ty;
                        _expandWithRecommend(_item);
                    },230);
                }
            }
        } else { clickDownItem=null; }
    });

    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
        const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cam.scale * zoomFactor));
        const sf = newScale / cam.scale;
        cam.tx = e.clientX - (e.clientX - cam.tx) * sf;
        cam.ty = e.clientY - (e.clientY - cam.ty) * sf;
        cam.x = e.clientX - (e.clientX - cam.x) * sf;
        cam.y = e.clientY - (e.clientY - cam.y) * sf;
        cam.scale = newScale;
        collapseOverlay();
    }, { passive: false });

    canvas.addEventListener('dblclick', e => {
        clearTimeout(_singleClickTimer);
        const item=hitTest(e.clientX,e.clientY);
        if (item && !item.isGhost) openTrackOnYouTube(item.track);
    });

    // 터치
    let touchStartX=0,touchStartY=0,touchCamX=0,touchCamY=0,lastTouchDist=0,pinching=false,touchMoved=false;
    canvas.addEventListener('touchstart', e => {
        if (e.touches.length===1) {
            touchStartX=e.touches[0].clientX; touchStartY=e.touches[0].clientY;
            touchCamX=cam.tx; touchCamY=cam.ty;
            touchMoved=false; velocity={x:0,y:0}; pinching=false;
        } else if (e.touches.length===2) {
            pinching=true;
            const dx=e.touches[0].clientX-e.touches[1].clientX, dy=e.touches[0].clientY-e.touches[1].clientY;
            lastTouchDist=Math.sqrt(dx*dx+dy*dy);
        }
    },{passive:true});
    canvas.addEventListener('touchmove', e => {
        e.preventDefault();
        if (e.touches.length===1&&!pinching) {
            const dx=e.touches[0].clientX-touchStartX, dy=e.touches[0].clientY-touchStartY;
            if (Math.abs(dx)>5||Math.abs(dy)>5) { touchMoved=true; collapseOverlay(); }
            velocity={x:dx-(cam.tx-touchCamX),y:dy-(cam.ty-touchCamY)};
            cam.tx=touchCamX+dx; cam.ty=touchCamY+dy; clampCam();
        } else if (e.touches.length===2&&pinching) {
            const dx=e.touches[0].clientX-e.touches[1].clientX, dy=e.touches[0].clientY-e.touches[1].clientY;
            const dist=Math.sqrt(dx*dx+dy*dy), scale=dist/lastTouchDist;
            const mx=(e.touches[0].clientX+e.touches[1].clientX)/2, my=(e.touches[0].clientY+e.touches[1].clientY)/2;
            const newScale=Math.max(MIN_SCALE,Math.min(MAX_SCALE,cam.scale*scale)), sf=newScale/cam.scale;
            cam.tx=mx-(mx-cam.tx)*sf; cam.ty=my-(my-cam.ty)*sf;
            cam.x=mx-(mx-cam.x)*sf; cam.y=my-(my-cam.y)*sf;
            cam.scale=newScale; lastTouchDist=dist; clampCam(); collapseOverlay();
        }
    },{passive:false});
    canvas.addEventListener('touchend', e => {
        if (!touchMoved&&!pinching&&e.changedTouches.length===1) {
            velocity={x:0,y:0};
            const item=hitTest(e.changedTouches[0].clientX,e.changedTouches[0].clientY);
            if (item&&!item.isGhost) openTrackOnYouTube(item.track);
        }
        pinching=false;
    },{passive:true});

    const onResize = () => {
        const d=window.devicePixelRatio||1;
        const w=bodyW(), h=bodyH();
        canvas.width=w*d; canvas.height=h*d;
        canvas.style.width=w+'px'; canvas.style.height=h+'px';
        ctx.scale(d,d);
    };
    window.addEventListener('resize', onResize);

    _searchMapLoopDestroy = () => {
        destroyed=true;
        window.removeEventListener('mousemove',onMouseMove);
        window.removeEventListener('resize',onResize);
    };
}

function playerMoveCamToTrack(trackKey) {
    if (!lastMapData) return;
    const tracks = lastMapData.tracks;
    const target = tracks.find(t => t.track_key === trackKey);
    if (!target) return;

    const COVER = 140, GAP = 50, LABEL_H = 42;
    const STEP = COVER + GAP;
    const VSTEP = COVER + LABEL_H + GAP;

    const maxCol = Math.max(...tracks.map(t => t.grid_col ?? t.x ?? 0));
    const maxRow = Math.max(...tracks.map(t => t.grid_row ?? t.y ?? 0));

    const col = target.grid_col ?? target.x ?? 0;
    const row = target.grid_row ?? target.y ?? 0;
    const px = col * STEP - maxCol * STEP / 2;
    const py = row * VSTEP - maxRow * VSTEP / 2;

    window.mapCamTarget = { px, py, trackKey };
}

// ===== Map Rebuild Animation =====
function showMapRebuildAnimation(coverUrls) {
    const overlay = document.createElement('div');
    overlay.className = 'map-rebuild-overlay';

    const msg = document.createElement('div');
    msg.className = 'map-rebuild-msg';
    msg.textContent = '취향 지도를 다시 그리는 중...';
    overlay.appendChild(msg);
    document.body.appendChild(overlay);

    requestAnimationFrame(() => {
        overlay.classList.add('visible');
        setTimeout(() => { msg.style.opacity = '1'; }, 300);
    });

    const W = window.innerWidth, H = window.innerHeight;
    const PADDING = 40;
    const urls = coverUrls.length > 0 ? coverUrls : [];
    if (urls.length === 0) {
        return {
            finish() {
                msg.style.opacity = '0';
                overlay.classList.remove('visible');
                setTimeout(() => overlay.remove(), 400);
            }
        };
    }

    const count = Math.min(urls.length * 3, 80);
    const cols = Math.ceil(Math.sqrt(count * (W / H)));
    const rows = Math.ceil(count / cols);
    const cellW = (W - PADDING * 2) / cols;
    const cellH = (H - PADDING * 2) / rows;
    const SIZE = Math.floor(Math.min(cellW, cellH) * 0.82);
    const GAP_X = (W - PADDING * 2 - cols * SIZE) / Math.max(cols - 1, 1);
    const GAP_Y = (H - PADDING * 2 - rows * SIZE) / Math.max(rows - 1, 1);

    const imgs = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const idx = (r * cols + c) % urls.length;
            const img = document.createElement('img');
            img.className = 'map-rebuild-cover';
            img.style.width = SIZE + 'px';
            img.style.height = SIZE + 'px';
            img.style.left = (PADDING + c * (SIZE + GAP_X)) + 'px';
            img.style.top  = (PADDING + r * (SIZE + GAP_Y)) + 'px';
            img.src = urls[idx];
            overlay.appendChild(img);
            imgs.push({ el: img, row: r, col: c });
        }
    }

    imgs.forEach(({ el, row, col }) => {
        const delay = (row + col) * 60;
        setTimeout(() => { el.classList.add('visible'); }, 300 + delay);
    });

    return {
        finish() {
            msg.style.opacity = '0';
            overlay.classList.remove('visible');
            setTimeout(() => overlay.remove(), 400);
        }
    };
}

// ===== Map Intro =====
function showMapIntro() {
    const overlay = document.getElementById('mapIntroOverlay');
    const scroller = document.getElementById('mapIntroScrollOuter');
    const canvas = document.getElementById('mapIntroCanvas');
    if (!overlay || !canvas) { mapIntroShown = true; showMusicMap(); return; }

    overlay.style.display = 'block';
    overlay.scrollTop = 0;

    const dpr = window.devicePixelRatio || 1;
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const BASE = 'https://yxihvsnrszafmluyjqke.supabase.co/storage/v1/object/public/new_cover_image/';

    const CLUSTERS = [
        {
            cx: 0.18, cy: 0.28,
            tracks: [
                {seed:true,  url:'0sf12qNH5qcw8qpgymFOqD', title:'Blinding Lights',   artist:'The Weeknd',    dx:0,    dy:0},
                {seed:false, url:'1A6OTy97kk0mMdm78rHsm8', title:'Sunflower',          artist:'Post Malone',   dx:-72,  dy:60},
                {seed:false, url:'1niP7DB1WHgskkr8LrRjXS', title:'Mood',               artist:'24kGoldn',      dx:68,   dy:52},
                {seed:false, url:'2Pner0zYKaSPQ3YeYYXdup', title:'INDUSTRY BABY',      artist:'Lil Nas X',     dx:-58,  dy:-58},
                {seed:false, url:'1rgnBhdG2JDFTbYkYRZAku', title:'Dance Monkey',       artist:'Tones And I',   dx:62,   dy:-50},
                {seed:false, url:'463CkQjx2Zk1yXoBuierM9', title:'Levitating',         artist:'Dua Lipa',      dx:10,   dy:-72},
            ]
        },
        {
            cx: 0.78, cy: 0.22,
            tracks: [
                {seed:true,  url:'2QfznFotJNZmnIEYFdzE5T', title:'Heartbreak Anniversary', artist:'GIVĒON',     dx:0,    dy:0},
                {seed:false, url:'0tziUvXJBqjdmV8gWxOjfV', title:'Love Songs',         artist:'Kaash Paige',   dx:-70,  dy:55},
                {seed:false, url:'3fX3N9yUo3hNatc2BbJDLs', title:'Who Hurt You?',      artist:'Daniel Caesar', dx:65,   dy:48},
                {seed:false, url:'6N3qHjcwly8ZuhE4bPYJAX', title:'Get You',            artist:'Daniel Caesar', dx:-60,  dy:-55},
                {seed:false, url:'3f3cliOygeuUpGRwdohy12', title:'Comfortable',        artist:'H.E.R.',        dx:58,   dy:-60},
                {seed:false, url:'47isJpIIO8m7BJEhiFhnaf', title:'double take',         artist:'Dhruv',         dx:5,    dy:72},
            ]
        },
        {
            cx: 0.50, cy: 0.60,
            tracks: [
                {seed:true,  url:'1Qrg8KqiBpW07V7PNxwwwL', title:'Kill Bill',          artist:'SZA',           dx:0,    dy:0},
                {seed:false, url:'6dOtVTDdiauQNBQEDOtlAB', title:'BIRDS OF A FEATHER', artist:'Billie Eilish', dx:-72,  dy:50},
                {seed:false, url:'4pryE6cN2gFL1FVF5fYINl', title:'Leave The Door Open',artist:'Bruno Mars',    dx:68,   dy:45},
                {seed:false, url:'09mC49exdvPmL1y7tusWhd', title:'like JENNIE',        artist:'jen',           dx:0,    dy:-70},
                {seed:false, url:'3xVZYkcuWalGudeKl861wb', title:'Smokin Out The Window',artist:'Bruno Mars',  dx:-65,  dy:-52},
                {seed:false, url:'7ne4VBA60CxGM75vw0EYad', title:"That's So True",     artist:'Gracie Abrams', dx:60,   dy:-58},
            ]
        },
        {
            cx: 0.20, cy: 0.76,
            tracks: [
                {seed:true,  url:'4BSluGpjdLQihMmKgHXMxp', title:'홀로',               artist:'이하이',        dx:0,    dy:0},
                {seed:false, url:'6FZAc2XaVYc8G8jaDnBshv', title:'비도 오고 그래서',    artist:'헤이즈',        dx:-70,  dy:52},
                {seed:false, url:'1Zv6zo71iDXH07Lin7hxMg', title:'널 너무 모르고',      artist:'헤이즈',        dx:65,   dy:48},
                {seed:false, url:'5i6gHFXg4aLK5xvc2jJJC5', title:'너였다면',           artist:'정승환',        dx:-55,  dy:-58},
                {seed:false, url:'3P3UA61WRQqwCXaoFOTENd', title:'밤편지',             artist:'아이유',        dx:60,   dy:-55},
                {seed:false, url:'3uFDwY5EPKxnVhfjKHhnCP', title:'밤이 되니까',         artist:'펀치',          dx:5,    dy:-75},
            ]
        },
        {
            cx: 0.80, cy: 0.78,
            tracks: [
                {seed:true,  url:'7saJl9V0kRYGWuyeURHYNU', title:'양화대교',           artist:'Zion.T',        dx:0,    dy:0},
                {seed:false, url:'0THW04vlFAkfflASMFam0t', title:'잊어버리지마',        artist:'Crush',         dx:-72,  dy:50},
                {seed:false, url:'3yUNSNlU0h7ag5DTABjr2a', title:'가끔',               artist:'Crush',         dx:65,   dy:52},
                {seed:false, url:'09Nhl3YQnChjlq8WmJz7FS', title:'꺼내 먹어요',        artist:'Zion.T',        dx:-58,  dy:-55},
                {seed:false, url:'2TfsNTyC4uuamXBZJnU0ga', title:'Nerdy Love',         artist:'pH-1',          dx:62,   dy:-58},
                {seed:false, url:'06ZjtFrSVuESKVe9bnZrNp', title:'바라봐줘요',         artist:'죠지',          dx:5,    dy:72},
            ]
        },
    ];

    const nodes = [];
    const imgCache = {};

    CLUSTERS.forEach((cl, ci) => {
        const cx = cl.cx * W, cy = cl.cy * H;
        cl.tracks.forEach(t => {
            nodes.push({
                x: cx + t.dx - W / 2,
                y: cy + t.dy - H / 2,
                size: t.seed ? 76 : 60,
                isSeed: t.seed,
                cluster: ci,
                coverUrl: BASE + t.url + '.webp',
                title: t.title,
                artist: t.artist,
            });
        });
    });

    nodes.forEach(n => {
        if (!n.coverUrl || imgCache[n.coverUrl] !== undefined) return;
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => { imgCache[n.coverUrl] = im; };
        im.onerror = () => { imgCache[n.coverUrl] = null; };
        im.src = n.coverUrl;
        imgCache[n.coverUrl] = im;
    });

    let focusIdx = 0;
    let pulseT = 0;
    let camX = 0, camY = 0, camScale = 1;
    let camTX = 0, camTY = 0, camTScale = 1;
    let introStep = 0;
    let jumpT = 0;
    let jumpTo = null;
    let destroyed = false;

    function focusOn(nodeIdx, scale) {
        const n = nodes[nodeIdx];
        camTX = -n.x * scale;
        camTY = -n.y * scale;
        camTScale = scale;
    }

    const centerSeedIdx = nodes.reduce((best, n, i) => {
        if (!n.isSeed) return best;
        const d = Math.sqrt(n.x * n.x + n.y * n.y);
        return d < (best.d ?? Infinity) ? { i, d } : best;
    }, {}).i ?? 0;

    camX = camTX = 0; camY = camTY = 0; camScale = camTScale = 1.0;

    function introRoundRect(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y);
        ctx.quadraticCurveTo(x+w,y,x+w,y+r); ctx.lineTo(x+w,y+h-r);
        ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h); ctx.lineTo(x+r,y+h);
        ctx.quadraticCurveTo(x,y+h,x,y+h-r); ctx.lineTo(x,y+r);
        ctx.quadraticCurveTo(x,y,x+r,y); ctx.closePath();
    }

    function drawIntro() {
        if (destroyed) return;
        requestAnimationFrame(drawIntro);
        if (overlay.style.display === 'none') return;

        camX += (camTX - camX) * 0.07;
        camY += (camTY - camY) * 0.07;
        camScale += (camTScale - camScale) * 0.07;
        pulseT += 0.04;

        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#f7f7f5';
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        ctx.translate(camX + W/2, camY + H/2);
        ctx.scale(camScale, camScale);

        nodes.forEach((n, i) => {
            const isFocus = (i === focusIdx);
            const isJumpDest = (jumpTo && n === jumpTo);
            const pulse = (isFocus && introStep === 1) ? (1 + 0.07 * Math.sin(pulseT * 2)) : 1;
            const sz = n.size * pulse;
            const sx = n.x, sy = n.y;

            const ndx = sx / (W * 0.5), ndy = sy / (H * 0.5);
            const pf = Math.max(0.4, 1 - Math.sqrt(ndx*ndx + ndy*ndy) * 0.35);
            const finalSz = sz * pf;
            const fhalf = finalSz / 2;
            const fr = finalSz * 0.12;

            ctx.save();
            ctx.translate(sx, sy);

            if (isFocus || n.isSeed) {
                ctx.shadowColor = 'rgba(0,0,0,.2)';
                ctx.shadowBlur = isFocus ? finalSz * 0.5 : finalSz * 0.2;
            }
            if (isJumpDest && jumpT > 0.5) {
                ctx.shadowColor = 'rgba(0,0,0,.2)';
                ctx.shadowBlur = finalSz * 0.8 * (jumpT - 0.5) * 2;
            }

            ctx.beginPath(); introRoundRect(-fhalf, -fhalf, finalSz, finalSz, fr); ctx.clip();
            ctx.shadowBlur = 0;
            const im = n.coverUrl ? imgCache[n.coverUrl] : null;
            if (im && im.complete && im.naturalWidth > 0) {
                ctx.drawImage(im, -fhalf, -fhalf, finalSz, finalSz);
            } else {
                ctx.fillStyle = '#e8e8e4'; ctx.fill();
            }
            if (!n.isSeed && !isFocus) {
                ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(-fhalf, -fhalf, finalSz, finalSz);
            }
            ctx.restore();

            if (isFocus && n.title) {
                const lblSz = Math.max(11, finalSz * 0.14);
                ctx.save();
                ctx.translate(sx, sy);
                ctx.textAlign = 'center'; ctx.textBaseline = 'top';
                ctx.font = `600 ${lblSz}px -apple-system,sans-serif`;
                ctx.fillStyle = 'rgba(0,0,0,0.85)';
                ctx.fillText(n.title, 0, fhalf + 6);
                ctx.font = `${lblSz * 0.85}px -apple-system,sans-serif`;
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fillText(n.artist || '', 0, fhalf + 6 + lblSz + 3);
                ctx.restore();
            }

            if (n.isSeed || isFocus) {
                ctx.save(); ctx.translate(sx, sy);
                ctx.beginPath(); introRoundRect(-fhalf, -fhalf, finalSz, finalSz, fr);
                ctx.strokeStyle = isFocus ? 'rgba(0,0,0,0.7)' : 'rgba(0,0,0,0.5)';
                ctx.lineWidth = isFocus ? Math.max(3, finalSz * 0.065) : Math.max(2, finalSz * 0.045);
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                ctx.stroke(); ctx.restore();
            }

            if (isFocus && introStep === 1) {
                ctx.save(); ctx.translate(sx, sy);
                ctx.fillStyle = 'rgba(0,0,0,0.75)';
                const ps = finalSz * 0.22;
                ctx.beginPath();
                ctx.moveTo(-ps*0.4, -ps*0.6); ctx.lineTo(ps*0.8, 0); ctx.lineTo(-ps*0.4, ps*0.6);
                ctx.closePath(); ctx.fill(); ctx.restore();
            }
        });

        ctx.restore();
    }
    requestAnimationFrame(drawIntro);

    const panels = [0,1,2,3,4].map(i => document.getElementById('mapIntroPanel' + i));

    function showPanel(idx) {
        panels.forEach((p, i) => {
            if (!p) return;
            if (i === idx) { p.classList.remove('hidden'); }
            else { p.classList.add('hidden'); }
        });
        introStep = idx;
    }
    showPanel(0);

    const STEPS = 5;
    let lastStep = -1;

    function onIntroScroll() {
        const max = scroller.scrollHeight - H;
        const progress = max > 0 ? overlay.scrollTop / max : 0;
        const step = Math.min(STEPS - 1, Math.floor(progress * STEPS));

        if (step === lastStep) return;
        lastStep = step;
        showPanel(step);

        if (step === 0) {
            camTX = 0; camTY = 0; camTScale = 1.0;
            focusIdx = -1;
        } else if (step === 1) {
            focusIdx = centerSeedIdx;
            focusOn(centerSeedIdx, 1.6);
        } else if (step === 2) {
            const base = nodes[centerSeedIdx];
            let bestIdx = -1, bestDist = Infinity;
            nodes.forEach((n, i) => {
                if (i === centerSeedIdx) return;
                const dx = n.x - base.x, dy = n.y - base.y;
                const d = Math.sqrt(dx*dx + dy*dy);
                if (d < bestDist) { bestDist = d; bestIdx = i; }
            });
            focusIdx = bestIdx >= 0 ? bestIdx : centerSeedIdx;
            focusOn(focusIdx, 1.6);
        } else if (step === 3) {
            const base = nodes[centerSeedIdx];
            let bestIdx = -1, bestDist = 0;
            nodes.forEach((n, i) => {
                const dx = n.x - base.x, dy = n.y - base.y;
                const d = Math.sqrt(dx*dx + dy*dy);
                if (d > bestDist) { bestDist = d; bestIdx = i; }
            });
            jumpTo = nodes[bestIdx];
            jumpT = 0;
            camTX = -(nodes[centerSeedIdx].x + (jumpTo.x - nodes[centerSeedIdx].x) * 0.5) * 0.55;
            camTY = -(nodes[centerSeedIdx].y + (jumpTo.y - nodes[centerSeedIdx].y) * 0.5) * 0.55;
            camTScale = 0.55;
            setTimeout(() => {
                focusIdx = bestIdx;
                focusOn(bestIdx, 1.6);
                jumpT = 1;
            }, 800);
        } else if (step === 4) {
            focusIdx = -1;
            camTX = 0; camTY = 0; camTScale = 1.0;
        }
    }

    overlay.addEventListener('scroll', onIntroScroll, { passive: true });

    const closeIntro = () => {
        destroyed = true;
        overlay.removeEventListener('scroll', onIntroScroll);
        overlay.style.display = 'none';
        mapIntroShown = true;
        showMusicMap();
    };

    const startBtn = document.getElementById('mapIntroStartBtn');
    if (startBtn) startBtn.onclick = closeIntro;

    const closeBtn = document.getElementById('mapIntroCloseBtn');
    if (closeBtn) closeBtn.onclick = closeIntro;
}

// ===== Map Search Overlay =====
(function initMapSearch() {
    const API = 'https://api.caromusic.kr';
    let debounce = null;
    let selectedKey = null;
    let history = [];
    let favKeys = new Set();

    function syncFavKeys() {
        if (typeof lastFavorites !== 'undefined') {
            favKeys = new Set(lastFavorites.map(f => f.track_key));
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const input = document.getElementById('mapSearchInput');
        const results = document.getElementById('mapSearchResults');
        const status = document.getElementById('mapSearchStatus');

        if (!input) return;

        input.addEventListener('input', () => {
            clearTimeout(debounce);
            const q = input.value.trim();
            if (!q) { results.innerHTML = ''; status.textContent = ''; selectedKey = null; history = []; return; }
            debounce = setTimeout(() => mapSearch(q), 280);
        });

        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') { clearTimeout(debounce); const q = input.value.trim(); if (q) mapSearch(q); }
            if (e.key === 'Escape') closeMapSearch();
        });

        window._closeMapSearchIfOpen = () => {
            if (results.children.length > 0) closeMapSearch();
        };

        function closeMapSearch() {
            input.value = '';
            results.innerHTML = '';
            if (status) status.textContent = '';
            selectedKey = null; history = [];
            input.blur();
        }
    });

    async function mapSearch(q) {
        const results = document.getElementById('mapSearchResults');
        const status = document.getElementById('mapSearchStatus');
        status.textContent = '검색 중...';
        results.innerHTML = '';
        selectedKey = null; history = [];
        try {
            const res = await fetch(`${API}/smart-search`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query: q, entity_limit: 5, mood_top_k: 0, mood_candidates: 0 })
            });
            const data = await res.json();
            const hits = data.entity_results?.length ? data.entity_results : (data.mood_results || []);
            if (!hits.length) { status.textContent = '결과 없음'; return; }
            status.textContent = '';
            syncFavKeys();
            hits.slice(0, 5).forEach(track => results.appendChild(createItem(track)));
        } catch(e) { status.textContent = '검색 실패'; }
    }

    function renderResults(tracks, seedTrack) {
        const results = document.getElementById('mapSearchResults');
        results.innerHTML = '';

        const seedEl = createItem(seedTrack);
        seedEl.classList.add('seed');
        results.appendChild(seedEl);

        const div = document.createElement('div');
        div.className = 'map-result-divider';
        div.textContent = '이 곡과 비슷한 음악';
        results.appendChild(div);

        tracks.forEach(track => results.appendChild(createItem(track)));
    }

    function createItem(track) {
        const item = document.createElement('div');
        item.className = 'map-result-item' + (track.track_key === selectedKey ? ' selected' : '');

        const cover = document.createElement('div');
        cover.className = 'map-result-cover';
        if (track.cover_image_url) {
            const img = document.createElement('img');
            img.src = track.cover_image_url;
            img.alt = '';
            cover.appendChild(img);
        } else { cover.textContent = '♪'; }

        const info = document.createElement('div');
        info.className = 'map-result-info';
        info.innerHTML = `<div class="map-result-title">${track.title || track.track || ''}</div><div class="map-result-artist">${track.artist || ''}</div>`;

        const actions = document.createElement('div');
        actions.className = 'map-result-actions';

        const heart = document.createElement('button');
        heart.className = 'map-result-heart' + (favKeys.has(track.track_key) ? ' active' : '');
        heart.textContent = favKeys.has(track.track_key) ? '♥' : '♡';
        heart.onclick = async e => {
            e.stopPropagation();
            const token = authToken;
            if (!token) { alert('로그인이 필요합니다.'); return; }
            const isFav = favKeys.has(track.track_key);
            try {
                await fetch(`${API}/favorites`, {
                    method: isFav ? 'DELETE' : 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ track_key: track.track_key })
                });
                if (isFav) { favKeys.delete(track.track_key); heart.className = 'map-result-heart'; heart.textContent = '♡'; }
                else { favKeys.add(track.track_key); heart.className = 'map-result-heart active'; heart.textContent = '♥'; }
                if (typeof lastFavorites !== 'undefined') {
                    if (isFav) lastFavorites = lastFavorites.filter(f => f.track_key !== track.track_key);
                    else lastFavorites.push({ track_key: track.track_key, title: track.title || track.track, artist: track.artist });
                }
            } catch(e) { alert('찜 처리 실패'); }
        };

        const play = document.createElement('button');
        play.className = 'map-result-play';
        play.textContent = '▶';
        play.title = 'YouTube';
        play.onclick = e => {
            e.stopPropagation();
            window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent((track.title || track.track) + ' ' + track.artist)}`, '_blank');
        };

        actions.appendChild(heart);
        actions.appendChild(play);
        item.appendChild(cover);
        item.appendChild(info);
        item.appendChild(actions);

        item.onclick = () => onItemClick(track, item);
        return item;
    }

    async function onItemClick(track, itemEl) {
        document.querySelectorAll('.map-result-item').forEach(el => el.classList.remove('selected'));
        itemEl.classList.add('selected');
        selectedKey = track.track_key;
        history.push(track.track_key);

        const status = document.getElementById('mapSearchStatus');
        status.textContent = '추천 로드 중...';
        try {
            const res = await fetch(`${API}/recommend`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ track_keys: history.slice(-10), num_recommendations: 42, exclude_track_keys: history })
            });
            const data = await res.json();
            if (!data.recommendations?.length) throw new Error('empty');
            status.textContent = '';
            syncFavKeys();
            renderResults(data.recommendations, track);
        } catch(e) {
            try {
                const res2 = await fetch(`${API}/recommend`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ track_key: track.track_key, num_recommendations: 42 })
                });
                const data2 = await res2.json();
                if (data2.recommendations?.length) {
                    status.textContent = '';
                    syncFavKeys();
                    renderResults(data2.recommendations, track);
                } else { status.textContent = '추천 결과 없음'; }
            } catch(e2) { status.textContent = '추천 실패'; }
        }
    }
})();
