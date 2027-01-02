import { useState, useEffect, useRef } from 'react';
import { useStore } from '../../store';
import { useMusicKit } from './useMusicKit';
import { fetchNextTrack } from '../../api';
import type { Track } from '../../types';

export function PlayerWidget() {
  const { musicKit, setPlayerIsPlaying, playerCurrentTrack, playerIsPlaying, lastMapData, authToken, prefetchCache } = useStore();
  const { togglePlayPause, nextSimilar, dynamicNext, play } = useMusicKit();
  const [expanded, setExpanded] = useState(false);
  const [bump, setBump] = useState<'' | 'bump' | 'bump-track'>('');
  const [nextTracks, setNextTracks] = useState<Track[]>([]);
  const [dynTracks, setDynTracks] = useState<Track[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [pending, setPending] = useState(false);

  // 카드 수와 관계없이 재생 이벤트는 위젯에서 한 번만 구독한다.
  useEffect(() => {
    if (!musicKit) return;
    const handler = ({ state }: { state: number }) => {
      setPlayerIsPlaying(state === 2);
      if (state === 5) void nextSimilar();
    };
    musicKit.addEventListener('playbackStateDidChange', handler);
    return () => musicKit.removeEventListener('playbackStateDidChange', handler);
  }, [musicKit, nextSimilar, setPlayerIsPlaying]);

  // 비동기 버튼 작업 완료 전까지 중복 클릭 방지
  const withLock = (fn: () => Promise<void> | void) => async () => {
    if (pending) return;
    setPending(true);
    try { await fn(); }
    finally { setPending(false); }
  };
  const prevTrackRef = useRef(playerCurrentTrack?.track_key);

  useEffect(() => {
    if (!playerCurrentTrack) return;
    const isNew = prevTrackRef.current !== playerCurrentTrack.track_key;
    prevTrackRef.current = playerCurrentTrack.track_key;
    if (isNew) {
      setBump('bump-track');
      // 트랙 바뀌면 expanded 추천 초기화
      setNextTracks([]);
      setDynTracks([]);
    }
  }, [playerCurrentTrack]);

  useEffect(() => {
    if (bump) {
      const t = setTimeout(() => setBump(''), 600);
      return () => clearTimeout(t);
    }
  }, [bump]);

  // 확장 시 유사곡/다이나믹 fetch
  useEffect(() => {
    if (!expanded || !playerCurrentTrack) return;

    const trackKey = playerCurrentTrack.track_key;
    const nextKey = `next-track:${trackKey}`;
    const dynKey = `dynamic-next:${trackKey}`;

    // 이미 로드된 경우 스킵
    if (nextTracks.length > 0 && dynTracks.length > 0) return;

    // 프리페치 캐시 우선 사용
    const cachedNext = prefetchCache[nextKey];
    const cachedDyn = prefetchCache[dynKey];

    if (cachedNext || cachedDyn) {
      cachedNext?.then(d => { if (d?.tracks?.length) setNextTracks(d.tracks.slice(0, 4)); });
      cachedDyn?.then(d => { if (d?.tracks?.length) setDynTracks(d.tracks.slice(0, 4)); });
      return;
    }

    // 캐시 없으면 직접 fetch
    if (!lastMapData) return;
    const candidateKeys = lastMapData.tracks
      .filter(t => t.track_key !== trackKey)
      .map(t => t.track_key);

    setLoadingRecs(true);
    Promise.all([
      fetchNextTrack('next-track', trackKey, candidateKeys, authToken),
      fetchNextTrack('dynamic-next', trackKey, candidateKeys, authToken),
    ]).then(([next, dyn]) => {
      if (next?.tracks) setNextTracks(next.tracks.slice(0, 4));
      if (dyn?.tracks) setDynTracks(dyn.tracks.slice(0, 4));
    }).catch(() => {}).finally(() => setLoadingRecs(false));
  }, [expanded, playerCurrentTrack?.track_key]);

  if (!playerCurrentTrack) return null;

  const mapActive = !!lastMapData;
  const coverUrl = playerCurrentTrack.cover_image_url || '';
  const title = playerCurrentTrack.title || playerCurrentTrack.track || '';
  const artist = playerCurrentTrack.artist || '';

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
          {coverUrl && <img src={coverUrl} alt={title} className="player-exp-cover" />}
          <div className="player-exp-info">
            <div className="player-exp-title">{title}</div>
            <div className="player-exp-artist">{artist}</div>
          </div>
          <button className="player-btn player-exp-play-btn" disabled={pending} onClick={withLock(togglePlayPause)}>
            {playerIsPlaying
              ? <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              : <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
            }
          </button>

          {/* 유사곡/다이나믹 — 2줄 커버 그리드 */}
          <div className="player-exp-queues">
            {/* 유사곡 줄 */}
            <div className="player-exp-queue-row">
              <div className="player-exp-queue-icon" title="유사곡">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="5,4 15,12 5,20"/><polygon points="13,4 23,12 13,20"/>
                </svg>
              </div>
              <div className="player-exp-queue-covers">
                {loadingRecs
                  ? Array.from({ length: 3 }).map((_, i) => <div key={i} className="player-exp-queue-cover skeleton" />)
                  : nextTracks.slice(0, 3).map(t => (
                    <div
                      key={t.track_key}
                      className="player-exp-queue-cover"
                      onClick={withLock(() => play(t))}
                      title={`${t.title || ''} — ${t.artist || ''}`}
                    >
                      {t.cover_image_url
                        ? <img src={t.cover_image_url} alt="" />
                        : null
                      }
                    </div>
                  ))
                }
              </div>
            </div>

            {/* 다이나믹 줄 */}
            <div className="player-exp-queue-row">
              <div className="player-exp-queue-icon" title="다이나믹">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
                  <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
                </svg>
              </div>
              <div className="player-exp-queue-covers">
                {loadingRecs
                  ? Array.from({ length: 3 }).map((_, i) => <div key={i} className="player-exp-queue-cover skeleton" />)
                  : dynTracks.slice(0, 3).map(t => (
                    <div
                      key={t.track_key}
                      className="player-exp-queue-cover"
                      onClick={withLock(() => play(t))}
                      title={`${t.title || ''} — ${t.artist || ''}`}
                    >
                      {t.cover_image_url
                        ? <img src={t.cover_image_url} alt="" />
                        : null
                      }
                    </div>
                  ))
                }
              </div>
            </div>
          </div>
        </>
      ) : (
        /* ── 기본 뷰 ── */
        <>
          <div style={{ position: 'relative', width: 72, height: 72 }}>
            {coverUrl
              ? <img src={coverUrl} alt={title} style={{ width: 72, height: 72, borderRadius: 10, objectFit: 'cover', display: 'block' }} />
              : <div style={{ width: 72, height: 72, borderRadius: 10, background: 'rgba(255,255,255,.12)' }} />
            }
          </div>

          <div className="player-track-info">
            <div className="player-track-title">{title}</div>
            <div className="player-track-artist">{artist}</div>
          </div>

          <button className="player-btn" disabled={pending} onClick={withLock(togglePlayPause)} aria-label={playerIsPlaying ? '일시정지' : '재생'}>
            {playerIsPlaying
              ? <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              : <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
            }
          </button>

          <button
            className="player-btn"
            disabled={!mapActive || pending}
            onClick={withLock(async () => { setBump('bump'); await nextSimilar(); })}
            title="유사곡"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="5,4 15,12 5,20"/><line x1="19" y1="4" x2="19" y2="20"/>
            </svg>
          </button>

          <button
            className="player-btn"
            disabled={!mapActive || pending}
            onClick={withLock(async () => { setBump('bump'); await dynamicNext(); })}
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
