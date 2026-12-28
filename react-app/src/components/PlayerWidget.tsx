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
    if (isNew) {
      setBump('bump-track');
    }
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

  const nextKey = `next-track:${playerCurrentTrack.track_key}`;
  const dynKey = `dynamic-next:${playerCurrentTrack.track_key}`;

  function renderPrefetchCovers(cacheKey: string) {
    const promise = prefetchCache[cacheKey];
    if (!promise) return null;
    return <PrefetchCovers cacheKey={cacheKey} promise={promise} />;
  }

  return (
    <>
      <div
        id="playerWidget"
        className={`player-widget${playerIsPlaying ? ' is-playing' : ''}${bump ? ` ${bump}` : ''}`}
        style={{ position: 'fixed', right: 20, top: '50%', transform: 'translateY(-50%)' }}
      >
        {/* Drag handle to expand */}
        <div
          id="playerDragHandle"
          className="player-drag-handle"
          onClick={() => setExpanded(true)}
          style={{ cursor: 'pointer', width: '100%', display: 'flex', justifyContent: 'center', padding: '4px 0' }}
        >
          <div style={{ width: 28, height: 3, borderRadius: 2, background: 'rgba(255,255,255,.35)' }} />
        </div>

        {/* Album art */}
        <div className="player-cover-wrap" style={{ position: 'relative', width: 72, height: 72 }}>
          {coverUrl
            ? <img id="playerAlbumArt" src={coverUrl} alt={title} style={{ width: 72, height: 72, borderRadius: 10, objectFit: 'cover', display: 'block' }} />
            : <div id="playerAlbumPlaceholder" style={{ width: 72, height: 72, borderRadius: 10, background: 'rgba(255,255,255,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/></svg>
              </div>
          }
        </div>

        {/* Play/Pause */}
        <button className="player-btn" onClick={togglePlayPause} aria-label={playerIsPlaying ? '일시정지' : '재생'}>
          {playerIsPlaying
            ? <svg id="playerPauseIcon" viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
            : <svg id="playerPlayIcon" viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
          }
        </button>

        {/* Next similar */}
        <button
          id="playerNext"
          className="player-btn"
          disabled={!mapActive}
          onClick={() => { setBump('bump'); nextSimilar(); }}
          title="유사곡"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="5,4 15,12 5,20"/><line x1="19" y1="4" x2="19" y2="20"/>
          </svg>
        </button>

        {/* Dynamic next */}
        <button
          id="playerShuffle"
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

        {/* Loading indicator */}
        <div id="playerNextLoading" className="player-next-loading hidden">
          <span/><span/><span/>
        </div>
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div className="player-expanded">
          <div
            id="playerDragHandleClose"
            className="player-drag-handle"
            onClick={() => setExpanded(false)}
            style={{ cursor: 'pointer', width: '100%', display: 'flex', justifyContent: 'center', padding: '12px 0' }}
          >
            <div style={{ width: 28, height: 3, borderRadius: 2, background: 'rgba(255,255,255,.35)' }} />
          </div>
          {coverUrl && <img id="playerExpCover" src={coverUrl} alt={title} className="player-exp-cover" />}
          <button className="player-exp-play-btn" id="playerExpPlayIcon" onClick={togglePlayPause}>
            {playerIsPlaying
              ? <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              : <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
            }
          </button>
          <div className="player-exp-section-label">유사곡</div>
          <div id="playerExpNextTracks" className="player-exp-tracks">
            {renderPrefetchCovers(nextKey)}
          </div>
          <div className="player-exp-section-label">다이나믹</div>
          <div id="playerExpDynTracks" className="player-exp-tracks">
            {renderPrefetchCovers(dynKey)}
          </div>
        </div>
      )}
    </>
  );
}

function PrefetchCovers({ cacheKey, promise }: { cacheKey: string; promise: Promise<{ tracks: { track_key: string; cover_image_url?: string; title?: string; artist?: string }[] } | null> }) {
  const [tracks, setTracks] = useState<Array<{ track_key: string; cover_image_url?: string; title?: string; artist?: string }>>([]);
  const { play } = useMusicKit();
  const { setPrefetchCache } = useStore();

  useEffect(() => {
    promise.then(data => {
      if (data?.tracks) {
        setTracks(data.tracks.slice(0, 3));
        // Restore the promise so it can still be used by next/dynamic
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
