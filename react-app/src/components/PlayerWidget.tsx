import { useState, useEffect, useRef } from 'react';
import { useStore } from '../store';
import { useMusicKit } from '../hooks/useMusicKit';

export function PlayerWidget() {
  const { playerCurrentTrack, playerIsPlaying, currentTab, lastMapData, prefetchCache } = useStore();
  const { togglePlayPause, nextSimilar, dynamicNext } = useMusicKit();
  const [expanded, setExpanded] = useState(false);
  const [bump, setBump] = useState<'' | 'bump' | 'bump-track'>('');
  const prevTrackRef = useRef(playerCurrentTrack?.track_key);

  useEffect(() => {
    if (!playerCurrentTrack) return;
    const isNew = prevTrackRef.current !== playerCurrentTrack.track_key;
    prevTrackRef.current = playerCurrentTrack.track_key;
    if (isNew) setBump('bump-track');
  }, [playerCurrentTrack]);

  useEffect(() => {
    if (bump) {
      const t = setTimeout(() => setBump(''), 600);
      return () => clearTimeout(t);
    }
  }, [bump]);

  const widgetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expanded) return;
    function handleClick(e: MouseEvent) {
      if (widgetRef.current && !widgetRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [expanded]);

  if (!playerCurrentTrack) return null;

  const mapActive = currentTab === 'map' && !!lastMapData;
  const coverUrl = playerCurrentTrack.cover_image_url || '';
  const title = playerCurrentTrack.title || playerCurrentTrack.track || '';
  const artist = playerCurrentTrack.artist || '';

  const nextKey = `next-track:${playerCurrentTrack.track_key}`;
  const dynKey = `dynamic-next:${playerCurrentTrack.track_key}`;

  return (
    <div
      ref={widgetRef}
      id="playerWidget"
      className={`player-widget${playerIsPlaying ? ' is-playing' : ''}${bump ? ` ${bump}` : ''}`}
    >
      {/* 커버 — 클릭 시 확장 토글 */}
      <div
        className="player-cover-wrap"
        onClick={() => setExpanded(v => !v)}
        style={{ cursor: 'pointer', position: 'relative', width: 56, height: 56 }}
      >
        {coverUrl
          ? <img src={coverUrl} alt={title} style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', display: 'block' }} />
          : <div style={{ width: 56, height: 56, borderRadius: 10, background: 'rgba(255,255,255,.12)' }} />
        }
      </div>

      {/* 재생/일시정지 */}
      <button className="player-btn" onClick={togglePlayPause} aria-label={playerIsPlaying ? '일시정지' : '재생'}>
        {playerIsPlaying
          ? <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
          : <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
        }
      </button>

      {/* 유사곡 */}
      <button
        className="player-btn"
        disabled={!mapActive}
        onClick={() => { setBump('bump'); nextSimilar(); }}
        title="유사곡"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="5,4 15,12 5,20"/><line x1="19" y1="4" x2="19" y2="20"/>
        </svg>
      </button>

      {/* 다이나믹 */}
      <button
        className="player-btn"
        disabled={!mapActive}
        onClick={() => { setBump('bump'); dynamicNext(); }}
        title="다이나믹"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
          <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
        </svg>
      </button>

      {/* 확장 패널 — 커버 클릭 시 표시 */}
      {expanded && (
        <div className="pw-panel">
          <div className="pw-panel-header">
            {coverUrl
              ? <img className="pw-panel-cover" src={coverUrl} alt={title} />
              : <div className="pw-panel-cover pw-cover-placeholder" />
            }
            <div className="pw-panel-info">
              <div className="pw-panel-title">{title}</div>
              <div className="pw-panel-artist">{artist}</div>
            </div>
            <button className="pw-close-btn" onClick={() => setExpanded(false)}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>

          <div className="pw-section">
            <div className="pw-section-label">
              <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="5,4 15,12 5,20"/><line x1="19" y1="4" x2="19" y2="20"/>
              </svg>
              유사곡
            </div>
            <div className="pw-track-row">
              <PrefetchCovers cacheKey={nextKey} promise={prefetchCache[nextKey]} disabled={!mapActive} onPlay={() => { setBump('bump'); nextSimilar(); }} />
            </div>
          </div>

          <div className="pw-section">
            <div className="pw-section-label">
              <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
                <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
              </svg>
              다이나믹
            </div>
            <div className="pw-track-row">
              <PrefetchCovers cacheKey={dynKey} promise={prefetchCache[dynKey]} disabled={!mapActive} onPlay={() => { setBump('bump'); dynamicNext(); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PrefetchCovers({
  cacheKey,
  promise,
  disabled,
  onPlay,
}: {
  cacheKey: string;
  promise?: Promise<{ tracks: { track_key: string; cover_image_url?: string; title?: string; artist?: string }[] } | null>;
  disabled: boolean;
  onPlay: () => void;
}) {
  const [tracks, setTracks] = useState<Array<{ track_key: string; cover_image_url?: string; title?: string; artist?: string }>>([]);
  const { play } = useMusicKit();
  const { setPrefetchCache } = useStore();

  useEffect(() => {
    if (!promise) return;
    promise.then(data => {
      if (data?.tracks) {
        setTracks(data.tracks.slice(0, 3));
        setPrefetchCache(cacheKey, Promise.resolve(data));
      }
    });
  }, [promise, cacheKey, setPrefetchCache]);

  if (disabled) return <span className="pw-section-hint">지도 탭에서 사용 가능</span>;

  if (!tracks.length) {
    return (
      <button className="pw-next-btn" onClick={onPlay}>
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="5,4 15,12 5,20"/><line x1="19" y1="4" x2="19" y2="20"/>
        </svg>
        재생
      </button>
    );
  }

  return (
    <>
      {tracks.map(t => (
        <div key={t.track_key} className="pw-track-item" title={`${t.title} — ${t.artist}`} onClick={() => play(t as Parameters<typeof play>[0])}>
          {t.cover_image_url
            ? <img className="pw-track-thumb" src={t.cover_image_url} alt="" />
            : <div className="pw-track-thumb pw-cover-placeholder" />
          }
        </div>
      ))}
    </>
  );
}
