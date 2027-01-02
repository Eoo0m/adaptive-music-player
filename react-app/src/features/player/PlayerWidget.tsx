import { useState, useEffect, useRef } from 'react';
import { useStore } from '../../store';
import { useMusicKit } from './useMusicKit';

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

  if (!playerCurrentTrack) return null;

  const mapActive = currentTab === 'map' && !!lastMapData;
  const coverUrl = playerCurrentTrack.cover_image_url || '';
  const title = playerCurrentTrack.title || playerCurrentTrack.track || '';
  const artist = playerCurrentTrack.artist || '';

  const nextKey = `next-track:${playerCurrentTrack.track_key}`;
  const dynKey = `dynamic-next:${playerCurrentTrack.track_key}`;

  return (
    <div
      id="playerWidget"
      className={`player-widget${expanded ? ' player-widget-expanded' : ''}${playerIsPlaying ? ' is-playing' : ''}${bump && !expanded ? ` ${bump}` : ''}`}
    >
      {/* 드래그 핸들 — 클릭 시 확장/축소 토글 */}
      <div
        className="player-drag-handle"
        onClick={() => setExpanded(v => !v)}
        style={{ cursor: 'pointer' }}
      >
        <span />
      </div>

      {expanded ? (
        /* ── 확장 뷰 ── */
        <>
          {coverUrl && (
            <img src={coverUrl} alt={title} className="player-exp-cover" />
          )}
          <div className="player-exp-info">
            <div className="player-exp-title">{title}</div>
            <div className="player-exp-artist">{artist}</div>
          </div>
          <button className="player-btn player-exp-play-btn" onClick={togglePlayPause}>
            {playerIsPlaying
              ? <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              : <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
            }
          </button>
          <div className="player-exp-section-label">유사곡</div>
          <div className="player-exp-tracks">
            <PrefetchCovers cacheKey={nextKey} promise={prefetchCache[nextKey]} />
          </div>
          <div className="player-exp-section-label">다이나믹</div>
          <div className="player-exp-tracks">
            <PrefetchCovers cacheKey={dynKey} promise={prefetchCache[dynKey]} />
          </div>
        </>
      ) : (
        /* ── 기본 뷰 ── */
        <>
          {/* 앨범 커버 */}
          <div style={{ position: 'relative', width: 72, height: 72 }}>
            {coverUrl
              ? <img src={coverUrl} alt={title} style={{ width: 72, height: 72, borderRadius: 10, objectFit: 'cover', display: 'block' }} />
              : <div style={{ width: 72, height: 72, borderRadius: 10, background: 'rgba(255,255,255,.12)' }} />
            }
          </div>

          {/* 트랙 제목 / 아티스트 */}
          <div className="player-track-info">
            <div className="player-track-title">{title}</div>
            <div className="player-track-artist">{artist}</div>
          </div>

          {/* 재생/일시정지 */}
          <button className="player-btn" onClick={togglePlayPause} aria-label={playerIsPlaying ? '일시정지' : '재생'}>
            {playerIsPlaying
              ? <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              : <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
            }
          </button>

          {/* 유사곡 */}
          <button
            className="player-btn"
            disabled={!mapActive}
            onClick={() => { setBump('bump'); nextSimilar(); }}
            title="유사곡"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
              <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
            </svg>
          </button>
        </>
      )}
    </div>
  );
}

function PrefetchCovers({
  cacheKey,
  promise,
}: {
  cacheKey: string;
  promise?: Promise<{ tracks: { track_key: string; cover_image_url?: string; title?: string; artist?: string }[] } | null>;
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

  return (
    <>
      {tracks.map(t => (
        <img
          key={t.track_key}
          className="player-exp-track-cover"
          src={t.cover_image_url || ''}
          title={`${t.title} - ${t.artist}`}
          alt=""
          onClick={() => play(t as Parameters<typeof play>[0])}
          style={{ cursor: 'pointer' }}
        />
      ))}
    </>
  );
}
