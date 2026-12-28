import { useEffect, useRef, useCallback } from 'react';
import { useStore } from '../store';
import { fetchMusicMap, fetchLatestMap, fetchRecommend } from '../api';
import { useMusicKit } from '../hooks/useMusicKit';
import type { Track, MapData } from '../types';

// ── Map cache (sessionStorage) ────────────────────────────────────────────────

function mapCacheKey(trackKeys: string[]) {
  return 'mapCache_' + trackKeys.slice().sort().join(',');
}
function loadMapCache(trackKeys: string[]): MapData | null {
  try {
    const raw = sessionStorage.getItem(mapCacheKey(trackKeys));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function saveMapCache(trackKeys: string[], data: MapData) {
  try { sessionStorage.setItem(mapCacheKey(trackKeys), JSON.stringify(data)); } catch {}
}

// ── Fetch map data ────────────────────────────────────────────────────────────

async function fetchMapData(
  authToken: string,
  lastFavorites: Track[],
  forceRefresh = false
): Promise<MapData | null> {
  let trackKeys: string[] = [];
  if (lastFavorites.length > 0) {
    trackKeys = lastFavorites.slice(0, 40).map(f => f.track_key);
  }
  if (trackKeys.length === 0) return null;

  if (!forceRefresh) {
    const cached = loadMapCache(trackKeys);
    if (cached) return cached;
  }

  if (!forceRefresh) {
    try {
      const { map } = await fetchLatestMap(authToken);
      if (map && map.map_data?.length > 0) {
        const savedKeys = [...new Set(map.map_data.map((t: Track) => t.track_key))];
        const currentSet = new Set(trackKeys);
        const isSame =
          trackKeys.every(k => savedKeys.includes(k)) &&
          trackKeys.length === savedKeys.filter(k => currentSet.has(k)).length;
        if (isSame) {
          const data: MapData = { tracks: map.map_data, seed_count: trackKeys.length, fill_count: map.map_data.length - trackKeys.length, total: map.map_data.length };
          saveMapCache(trackKeys, data);
          return data;
        }
      }
    } catch {}
  }

  const fillPerSeed = trackKeys.length > 20 ? 2 : trackKeys.length > 10 ? 3 : 5;
  const data = await fetchMusicMap(trackKeys, fillPerSeed, authToken);
  saveMapCache(trackKeys, data);
  return data;
}

// ── Main MusicMap component ───────────────────────────────────────────────────

export function MusicMap() {
  const { authToken, lastFavorites, lastMapData, setLastMapData } = useStore();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const destroyRef = useRef<(() => void) | null>(null);

  const loadAndRender = useCallback(async (forceRefresh = false) => {
    if (!authToken) return;
    const data = await fetchMapData(authToken, lastFavorites, forceRefresh).catch(() => null);
    if (!data) return;
    const favKeys = new Set(lastFavorites.map(f => f.track_key));
    data.tracks.forEach(t => { t.is_favorite = favKeys.has(t.track_key); });
    setLastMapData(data);
  }, [authToken, lastFavorites, setLastMapData]);

  // Load data on mount
  useEffect(() => {
    if (!authToken) return;
    if (!lastMapData) loadAndRender();
  }, [authToken, lastMapData, loadAndRender]);

  // Render canvas when data is ready
  useEffect(() => {
    if (!lastMapData || !canvasRef.current) return;
    if (destroyRef.current) { destroyRef.current(); destroyRef.current = null; }
    const cancel = renderMusicMapCanvas(canvasRef.current, lastMapData.tracks);
    destroyRef.current = cancel;
    return () => { if (destroyRef.current) destroyRef.current(); };
  }, [lastMapData]);

  async function handleRefresh() {
    if (!authToken) return;
    // Clear session cache
    Object.keys(sessionStorage).filter(k => k.startsWith('mapCache_')).forEach(k => sessionStorage.removeItem(k));
    setLastMapData(null);
    await loadAndRender(true);
  }

  const isEmpty = !lastMapData || lastMapData.tracks.length === 0;

  return (
    <div className="map-view" id="mapView">
      <div id="mapCanvasWrap" className={`map-canvas-wrap${isEmpty ? ' hidden' : ''}`}>
        <canvas ref={canvasRef} id="mapCanvas" />
      </div>
      <MapHoverOverlay />
      <MapSearchOverlay />
      <div id="mapLoading" className={lastMapData ? 'hidden' : ''}>
        <div className="map-loading-dots"><span/><span/><span/></div>
        <div id="mapLoadingMsg" className="map-loading-msg">취향 지도 불러오는 중...</div>
      </div>
      {isEmpty && lastMapData !== null && (
        <div id="mapEmpty" className="map-empty">저장한 곡이 없습니다. 곡을 찜해서 취향 지도를 만들어보세요.</div>
      )}
      <button id="mapRefreshBtn" className="map-refresh-btn" onClick={handleRefresh} title="새로고침">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="23 4 23 10 17 10"/>
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
        </svg>
      </button>
      <div id="mapTooltip" className="map-tooltip" style={{ display: 'none', position: 'fixed', pointerEvents: 'none', zIndex: 300, background: 'rgba(255,255,255,.95)', borderRadius: 8, padding: '6px 10px', fontSize: 11, boxShadow: '0 2px 8px rgba(0,0,0,.12)' }} />
    </div>
  );
}

// ── Hover overlay (DOM buttons positioned over canvas) ────────────────────────

type HoveredItem = {
  track: Track;
  screenX: number;
  screenY: number;
  screenHalf: number;
};

// We use a module-level mutable ref for the hovered item so the canvas loop can update it
// and the React overlay can read it.
export let _mapHoveredItem: HoveredItem | null = null;
export function _setMapHoveredItem(item: HoveredItem | null) { _mapHoveredItem = item; }

function MapHoverOverlay() {
  const overlayRef = useRef<HTMLDivElement>(null);
  const { play: playApple, togglePlayPause, currentTrack: playerTrack } = useMusicKit();

  // Poll for hovered item changes via requestAnimationFrame
  useEffect(() => {
    let raf: number;
    function update() {
      raf = requestAnimationFrame(update);
      const overlay = overlayRef.current;
      if (!overlay) return;
      const item = _mapHoveredItem;
      if (!item) {
        overlay.style.display = 'none';
        return;
      }
      const rect = document.getElementById('mapCanvas')?.getBoundingClientRect();
      if (!rect) return;
      const size = item.screenHalf * 2;
      const x = rect.left + item.screenX - item.screenHalf;
      const y = rect.top + item.screenY - item.screenHalf;
      overlay.style.transform = `translate(${x}px,${y}px)`;
      overlay.style.width = size + 'px';
      overlay.style.height = size + 'px';
      overlay.style.display = 'block';
    }
    raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, []);

  function handlePlay(e: React.MouseEvent) {
    e.stopPropagation();
    const item = _mapHoveredItem;
    if (!item) return;
    if (playerTrack?.track_key === item.track.track_key) togglePlayPause();
    else playApple(item.track);
  }

  function handleDots(e: React.MouseEvent) {
    e.stopPropagation();
    const item = _mapHoveredItem;
    if (!item) return;
    const event = new CustomEvent('caro:openTrackMenu', { detail: { track: item.track, x: e.clientX, y: e.clientY } });
    window.dispatchEvent(event);
  }

  return (
    <div
      ref={overlayRef}
      style={{ position: 'fixed', left: 0, top: 0, pointerEvents: 'auto', zIndex: 200, display: 'none' }}
      onMouseLeave={() => { _setMapHoveredItem(null); }}
    >
      <button
        className="cover-action-btn track-dots-btn"
        style={{ position: 'absolute', bottom: '8%', left: '8%', pointerEvents: 'auto', opacity: 1 }}
        onClick={handleDots}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
          <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
        </svg>
      </button>
      <button
        className="cover-action-btn"
        style={{ position: 'absolute', top: '8%', right: '8%', pointerEvents: 'auto', opacity: 1 }}
        onClick={handlePlay}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
          <polygon points="5,3 19,12 5,21"/>
        </svg>
      </button>
    </div>
  );
}

// ── Map Search Overlay ────────────────────────────────────────────────────────

function MapSearchOverlay() {
  return (
    <div id="mapSearchOverlay" className="map-search-overlay">
      <input id="mapSearchInput" className="map-search-input" placeholder="지도에서 검색..." type="text" />
      <div id="mapSearchStatus" className="map-search-status" />
      <div id="mapSearchResults" className="map-search-results" />
    </div>
  );
}

// ── Canvas render engine ──────────────────────────────────────────────────────

function renderMusicMapCanvas(canvas: HTMLCanvasElement, tracks: Track[]): () => void {
  const COVER = 140, GAP = 32, LABEL_H = 42;
  const STEP = COVER + GAP;
  const VSTEP = COVER + LABEL_H + GAP;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  const lw = () => window.innerWidth;
  const lh = () => window.innerHeight;

  const maxCol = Math.max(...tracks.map(t => t.grid_col ?? t.x ?? 0));
  const maxRow = Math.max(...tracks.map(t => t.grid_row ?? t.y ?? 0));
  const colOffset = maxCol / 2;
  const rowOffset = maxRow / 2;

  let grid = tracks.map(track => {
    const col = track.grid_col ?? track.x ?? 0;
    const row = track.grid_row ?? track.y ?? 0;
    const px = col * STEP - colOffset * STEP;
    const py = row * VSTEP - rowOffset * VSTEP;
    const spread = 2.5;
    return { track, col, row, px, py, apx: px * spread, apy: py * spread, animT: 0, screenX: 0, screenY: 0, screenHalf: 0, isGhost: false };
  });

  const occupiedCells = new Set(grid.map(g => `${g.col},${g.row}`));
  const loadingSeeds = new Set<string>();
  const images: Record<string, HTMLImageElement | null> = {};

  const TARGET_SCALE = window.innerWidth <= 768 ? 0.65 : 0.95;
  const MIN_SCALE = 0.15, MAX_SCALE = 2.0;
  const avgPx = grid.reduce((s, g) => s + g.px, 0) / grid.length;
  const avgPy = grid.reduce((s, g) => s + g.py, 0) / grid.length;
  const initX = lw() / 2 - avgPx * TARGET_SCALE;
  const initY = lh() / 2 - avgPy * TARGET_SCALE;
  let cam = { x: initX, y: initY, scale: TARGET_SCALE, tx: initX, ty: initY };

  const PAD = COVER * 2;
  let camBounds = { gxMin: 0, gxMax: 0, gyMin: 0, gyMax: 0 };
  function recalcBounds() {
    camBounds.gxMin = Math.min(...grid.map(g => g.px)) - PAD;
    camBounds.gxMax = Math.max(...grid.map(g => g.px)) + PAD;
    camBounds.gyMin = Math.min(...grid.map(g => g.py)) - PAD;
    camBounds.gyMax = Math.max(...grid.map(g => g.py)) + PAD;
  }
  recalcBounds();

  function clampCam() {
    const s = cam.scale, w = lw(), h = lh();
    cam.tx = Math.max(-camBounds.gxMax * s, Math.min(w - camBounds.gxMin * s, cam.tx));
    cam.ty = Math.max(-camBounds.gyMax * s, Math.min(h - camBounds.gyMin * s, cam.ty));
  }

  let hoveredGridItem: typeof grid[0] | null = null;
  let isDragging = false, dragStart = { x: 0, y: 0 }, camStart = { x: 0, y: 0 };
  let velocity = { x: 0, y: 0 };
  let lastDragPos = { x: 0, y: 0 };
  let mousePos = { x: -1, y: -1 };
  let drawOrder = [...grid];
  let lastHovered: typeof grid[0] | null = null;
  let destroyed = false;

  const truncCache = new Map<string, string>();
  let lastTruncScale = -1;
  function truncCached(ctx: CanvasRenderingContext2D, text: string, maxW: number, key: string) {
    if (lastTruncScale !== cam.scale) { truncCache.clear(); lastTruncScale = cam.scale; }
    const ckey = key + '|' + maxW.toFixed(1);
    if (truncCache.has(ckey)) return truncCache.get(ckey)!;
    if (!text) return '';
    if (ctx.measureText(text).width <= maxW) { truncCache.set(ckey, text); return text; }
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    const r = t + '…';
    truncCache.set(ckey, r);
    return r;
  }

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function toScreen(px: number, py: number) {
    return { sx: px * cam.scale + cam.x, sy: py * cam.scale + cam.y };
  }

  function hitTest(mx: number, my: number) {
    const rect = canvas.getBoundingClientRect();
    const cx = mx - rect.left, cy = my - rect.top;
    for (let i = grid.length - 1; i >= 0; i--) {
      const item = grid[i];
      if (!item.screenHalf) continue;
      if (cx >= item.screenX - item.screenHalf && cx <= item.screenX + item.screenHalf &&
          cy >= item.screenY - item.screenHalf && cy <= item.screenY + item.screenHalf) return item;
    }
    return null;
  }

  // ── Expand with recommendations ────────────────────────────────────────────

  function spiralCells(centerCol: number, centerRow: number, count: number) {
    const cells: [number, number][] = [];
    const visited = new Set([`${centerCol},${centerRow}`]);
    const queue: [number, number][] = [[centerCol, centerRow]];
    const dirs: [number, number][] = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    while (queue.length > 0 && cells.length < count) {
      const [c, r] = queue.shift()!;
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

  async function expandWithRecommend(item: typeof grid[0]) {
    const track = item.track;
    if (loadingSeeds.has(track.track_key)) return;
    loadingSeeds.add(track.track_key);

    const EXPAND = 20;
    const emptyCells = spiralCells(item.col, item.row, EXPAND);
    if (!emptyCells.length) { loadingSeeds.delete(track.track_key); return; }

    const ghostItems = emptyCells.map(([col, row]) => {
      const px = col * STEP - colOffset * STEP;
      const py = row * VSTEP - rowOffset * VSTEP;
      const key = `${col},${row}`;
      const existIdx = grid.findIndex(g => g.col === col && g.row === row && !g.isGhost && g !== item);
      if (existIdx !== -1) grid.splice(existIdx, 1);
      const ghost = {
        track: { track_key: `__ghost_${col}_${row}`, isLoading: true, loadingPhase: Math.random() } as unknown as Track,
        col, row, px, py, apx: px, apy: py, animT: 1,
        isGhost: true, screenX: 0, screenY: 0, screenHalf: 0,
      };
      occupiedCells.add(key);
      grid.push(ghost as typeof grid[0]);
      return ghost;
    });
    drawOrder = [...grid];
    recalcBounds();

    let recTracks: Track[] = [];
    try {
      const authToken = useStore.getState().authToken;
      const data = await fetchRecommend(track.track_key, EXPAND, authToken);
      recTracks = (data.recommendations || []).slice(0, EXPAND);
    } catch {}

    if (destroyed) return;

    const favKeys = new Set(useStore.getState().lastFavorites.map(f => f.track_key));
    recTracks.forEach((rec, i) => {
      const ghost = ghostItems[i];
      if (!ghost) return;
      const recTrack = { ...rec, title: rec.title || rec.track, is_favorite: favKeys.has(rec.track_key), is_seed: false };
      (ghost as typeof grid[0]).track = recTrack;
      (ghost as typeof grid[0]).isGhost = false;
      (ghost as typeof grid[0]).animT = 0;
      if (rec.cover_image_url) {
        const img = new Image(); img.crossOrigin = 'anonymous';
        img.onload = () => { images[rec.track_key] = img; };
        img.onerror = () => { images[rec.track_key] = null; };
        img.src = rec.cover_image_url;
      }
    });
    ghostItems.slice(recTracks.length).forEach(ghost => {
      const idx = grid.indexOf(ghost as typeof grid[0]);
      if (idx !== -1) { grid.splice(idx, 1); occupiedCells.delete(`${ghost.col},${ghost.row}`); }
    });
    drawOrder = [...grid];
    recalcBounds();
    loadingSeeds.delete(track.track_key);
  }

  // ── Load images ────────────────────────────────────────────────────────────

  Promise.all(tracks.map(t => {
    if (!t.cover_image_url) return Promise.resolve();
    return new Promise<void>(resolve => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { images[t.track_key] = img; resolve(); };
      img.onerror = () => { images[t.track_key] = null; resolve(); };
      img.src = t.cover_image_url!;
    });
  })).then(() => {
    for (const item of grid) item.animT = 0;
  });

  // ── Render loop ────────────────────────────────────────────────────────────

  function loop() {
    if (destroyed) return;
    requestAnimationFrame(loop);

    // Edge-scroll with mouse
    if (!isDragging && mousePos.x >= 0) {
      const EDGE = 0.1, SPEED = 16;
      const rect = canvas.getBoundingClientRect();
      const cx = mousePos.x - rect.left, cy = mousePos.y - rect.top;
      const w = rect.width, h = rect.height;
      const nx = cx / w, ny = cy / h;
      if (nx < EDGE) cam.tx += SPEED * (EDGE - nx) / EDGE;
      else if (nx > 1 - EDGE) cam.tx -= SPEED * (nx - (1 - EDGE)) / EDGE;
      if (ny < EDGE) cam.ty += SPEED * (EDGE - ny) / EDGE;
      else if (ny > 1 - EDGE) cam.ty -= SPEED * (ny - (1 - EDGE)) / EDGE;
    }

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
      if (item.animT < 1) item.animT = Math.min(1, item.animT + 0.014);
    }

    ctx.clearRect(0, 0, lw(), lh());

    if (hoveredGridItem !== lastHovered) {
      lastHovered = hoveredGridItem;
      drawOrder = [...grid].sort((a, b) => {
        const rank = (t: typeof grid[0]) => t === hoveredGridItem ? 3 : t.isGhost ? -1 : t.track.is_seed ? 1 : 0;
        return rank(a) - rank(b);
      });
    }

    const cx2 = lw() / 2, cy2 = lh() / 2;

    for (const item of drawOrder) {
      const { track, px, py, apx, apy, animT } = item;
      const e = 1 - Math.pow(1 - animT, 3);
      const curPx = apx + (px - apx) * e;
      const curPy = apy + (py - apy) * e;
      const { sx, sy } = toScreen(curPx, curPy);
      const ndx = (sx - cx2) / (lw() * 0.48);
      const ndy = (sy - cy2) / (lh() * 0.48);
      const pf = Math.max(0.55, 1 - Math.sqrt(ndx * ndx + ndy * ndy) * 0.35);
      const size = COVER * cam.scale * pf;
      const half = size / 2;

      item.screenX = sx; item.screenY = sy; item.screenHalf = half;

      if (sx + half < 0 || sx - half > lw() || sy + half < 0 || sy - half > lh()) continue;

      const r = size * 0.12;

      // Ghost shimmer
      if (item.isGhost) {
        const shimmer = 0.38 + 0.15 * Math.sin(Date.now() / 900 + ((track as unknown as { loadingPhase?: number }).loadingPhase ?? 0) * Math.PI * 2);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.beginPath(); roundRect(ctx, -half, -half, size, size, r); ctx.clip();
        ctx.fillStyle = `rgba(200,200,200,${shimmer})`;
        ctx.fillRect(-half, -half, size, size);
        ctx.restore();
        continue;
      }

      const img = images[track.track_key];
      const isHov = hoveredGridItem === item;
      const isSeed = track.is_seed;
      const isFav = track.is_favorite;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.beginPath(); roundRect(ctx, -half, -half, size, size, r); ctx.clip();
      if (img) ctx.drawImage(img, -half, -half, size, size);
      else { ctx.fillStyle = '#e8e8e4'; ctx.fill(); }
      if (!isSeed && !isFav && !isHov) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(-half, -half, size, size); }
      if (isHov) { ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(-half, -half, size, size); }
      ctx.restore();

      const txtAlpha = Math.min(1, Math.max(0, (animT - 0.7) / 0.3));
      if (txtAlpha > 0) {
        const lblSz = Math.max(11, size * 0.14);
        const lblY = sy + half + 5;
        ctx.save();
        ctx.globalAlpha = txtAlpha;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.font = `600 ${lblSz}px -apple-system,sans-serif`;
        ctx.fillStyle = isHov ? 'rgba(0,0,0,1)' : 'rgba(0,0,0,0.75)';
        ctx.fillText(truncCached(ctx, track.title || track.track_name || '', size * 1.1, track.track_key + 't'), sx, lblY);
        ctx.font = `${lblSz * 0.85}px -apple-system,sans-serif`;
        ctx.fillStyle = isHov ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.42)';
        ctx.fillText(truncCached(ctx, track.artist || '', size * 1.1, track.track_key + 'a'), sx, lblY + lblSz + 4);
        ctx.restore();
      }

      if (!isSeed && isHov) {
        ctx.save(); ctx.translate(sx, sy);
        ctx.beginPath(); roundRect(ctx, -half, -half, size, size, r);
        ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1.5, size * 0.03); ctx.stroke();
        ctx.restore();
      }
    }

    // Update hover overlay position
    if (hoveredGridItem && !hoveredGridItem.isGhost) {
      _setMapHoveredItem({
        track: hoveredGridItem.track,
        screenX: hoveredGridItem.screenX,
        screenY: hoveredGridItem.screenY,
        screenHalf: hoveredGridItem.screenHalf,
      });
    } else {
      _setMapHoveredItem(null);
    }
  }

  requestAnimationFrame(loop);

  // ── Event handlers ─────────────────────────────────────────────────────────

  const onMouseMove = (e: MouseEvent) => {
    if (!isDragging) return;
    velocity = { x: e.clientX - lastDragPos.x, y: e.clientY - lastDragPos.y };
    lastDragPos = { x: e.clientX, y: e.clientY };
    cam.tx = camStart.x + (e.clientX - dragStart.x);
    cam.ty = camStart.y + (e.clientY - dragStart.y);
  };
  const onResize = () => {
    const d = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * d;
    canvas.height = window.innerHeight * d;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.scale(d, d);
  };

  canvas.addEventListener('mousemove', e => {
    mousePos = { x: e.clientX, y: e.clientY };
    if (isDragging) { hoveredGridItem = null; canvas.style.cursor = 'grabbing'; return; }
    const item = hitTest(e.clientX, e.clientY);
    hoveredGridItem = item;
    canvas.style.cursor = item ? 'pointer' : 'grab';
  });
  canvas.addEventListener('mouseleave', () => { mousePos = { x: -1, y: -1 }; hoveredGridItem = null; _setMapHoveredItem(null); });

  let clickDownItem: typeof grid[0] | null = null;
  let singleClickTimer: ReturnType<typeof setTimeout> | null = null;

  canvas.addEventListener('mousedown', e => {
    isDragging = true;
    dragStart = { x: e.clientX, y: e.clientY };
    camStart = { x: cam.tx, y: cam.ty };
    lastDragPos = { x: e.clientX, y: e.clientY };
    velocity = { x: 0, y: 0 };
    canvas.style.cursor = 'grabbing';
    clickDownItem = hitTest(e.clientX, e.clientY);
  });

  window.addEventListener('mouseup', e => {
    if (!isDragging) return;
    const dx = Math.abs(e.clientX - dragStart.x), dy = Math.abs(e.clientY - dragStart.y);
    const moved = dx > 8 || dy > 8;
    isDragging = false;
    canvas.style.cursor = 'grab';
    if (!moved) {
      velocity = { x: 0, y: 0 };
      const item = clickDownItem;
      clickDownItem = null;
      if (item && !item.isGhost) {
        if (singleClickTimer) clearTimeout(singleClickTimer);
        singleClickTimer = setTimeout(() => {
          cam.tx = lw() / 2 - item.px * cam.scale;
          cam.ty = lh() / 2 - item.py * cam.scale;
          cam.x = cam.tx; cam.y = cam.ty;
          expandWithRecommend(item);
        }, 230);
      }
    } else {
      clickDownItem = null;
    }
  });

  canvas.addEventListener('dblclick', e => {
    if (singleClickTimer) { clearTimeout(singleClickTimer); singleClickTimer = null; }
    const item = hitTest(e.clientX, e.clientY);
    if (!item) return;
    // Flash animation
    const flash = document.createElement('div');
    flash.style.cssText = `position:fixed;left:${item.screenX}px;top:${item.screenY}px;transform:translate(-50%,-50%) scale(0.6);width:56px;height:56px;border-radius:50%;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:999;transition:transform .18s ease,opacity .3s ease;`;
    flash.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22" fill="white"><polygon points="6,3 19,11 6,19"/></svg>';
    document.body.appendChild(flash);
    requestAnimationFrame(() => { flash.style.transform = 'translate(-50%,-50%) scale(1)'; flash.style.opacity = '1'; });
    setTimeout(() => { flash.style.opacity = '0'; flash.style.transform = 'translate(-50%,-50%) scale(1.3)'; setTimeout(() => flash.remove(), 300); }, 350);
    // Play
    const event = new CustomEvent('caro:playTrack', { detail: item.track });
    window.dispatchEvent(event);
  });

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    cam.tx -= e.deltaX * 1.2;
    cam.ty -= e.deltaY * 1.2;
    clampCam();
  }, { passive: false });

  // Touch events
  let touchStartX = 0, touchStartY = 0, touchCamX = 0, touchCamY = 0;
  let lastTouchDist = 0, pinching = false, touchMoved = false;

  canvas.addEventListener('touchstart', e => {
    if (e.touches.length === 1) {
      touchStartX = e.touches[0].clientX; touchStartY = e.touches[0].clientY;
      touchCamX = cam.tx; touchCamY = cam.ty;
      touchMoved = false; velocity = { x: 0, y: 0 }; pinching = false;
    } else if (e.touches.length === 2) {
      pinching = true;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastTouchDist = Math.sqrt(dx * dx + dy * dy);
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    if (e.touches.length === 1 && !pinching) {
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) touchMoved = true;
      cam.tx = touchCamX + dx; cam.ty = touchCamY + dy;
      clampCam();
    } else if (e.touches.length === 2 && pinching) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const scale = dist / lastTouchDist;
      const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cam.scale * scale));
      const sf = newScale / cam.scale;
      cam.tx = mx - (mx - cam.tx) * sf; cam.ty = my - (my - cam.ty) * sf;
      cam.x = mx - (mx - cam.x) * sf; cam.y = my - (my - cam.y) * sf;
      cam.scale = newScale;
      lastTouchDist = dist; clampCam();
    }
  }, { passive: false });

  canvas.addEventListener('touchend', e => {
    if (!touchMoved && !pinching && e.changedTouches.length === 1) {
      velocity = { x: 0, y: 0 };
      const item = hitTest(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      if (item) {
        const event = new CustomEvent('caro:playTrack', { detail: item.track });
        window.dispatchEvent(event);
      }
    }
    pinching = false;
  }, { passive: true });

  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('resize', onResize);

  // Return cleanup
  return () => {
    destroyed = true;
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('resize', onResize);
    _setMapHoveredItem(null);
  };
}
