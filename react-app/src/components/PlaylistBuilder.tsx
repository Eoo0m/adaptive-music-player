import { useState, useEffect, useRef } from 'react';
import { useStore } from '../store';
import { pbStart, pbNext, pbFinish, createPlaylist } from '../api';
import { TrackCard } from './TrackCard';
import type { Track } from '../types';

type PbState = 'idle' | 'loading' | 'selecting' | 'finishing' | 'finished';

interface PbData {
  keyword: string;
  userName: string;
  timeOfDay: string;
  season: string;
  keywordPoolKeys: string[];
  keywordPoolData: Track[];
  selectedTracks: Track[];
  currentCandidates: Track[];
  seenTrackKeys: Set<string>;
  completedPlaylist: Track[];
  savedPlaylistId: string | null;
}

export function PlaylistBuilder() {
  const { authToken, currentUser, setLastSavedPlaylists } = useStore();
  const [state, setState] = useState<PbState>('idle');
  const [pb, setPb] = useState<PbData>({
    keyword: '',
    userName: '',
    timeOfDay: '',
    season: '여름',
    keywordPoolKeys: [],
    keywordPoolData: [],
    selectedTracks: [],
    currentCandidates: [],
    seenTrackKeys: new Set(),
    completedPlaylist: [],
    savedPlaylistId: null,
  });
  const prefetchRef = useRef<Promise<typeof pb> | null>(null);

  // Prefetch on mount
  useEffect(() => {
    if (!authToken || !currentUser) return;
    prefetchRef.current = fetchStart(authToken);
  }, [authToken, currentUser]);

  async function fetchStart(token: string): Promise<typeof pb> {
    const data = await pbStart(token);
    return {
      keyword: data.keyword,
      userName: data.user_name,
      timeOfDay: data.time_of_day,
      season: data.season || '여름',
      keywordPoolKeys: data.keyword_pool_keys || [],
      keywordPoolData: data.keyword_pool_data || [],
      selectedTracks: [],
      currentCandidates: data.candidates || [],
      seenTrackKeys: new Set((data.candidates || []).map((c: Track) => c.track_key)),
      completedPlaylist: [],
      savedPlaylistId: null,
    };
  }

  async function start() {
    setState('loading');
    try {
      const data = prefetchRef.current
        ? await prefetchRef.current
        : await fetchStart(authToken!);
      prefetchRef.current = null;
      setPb(data);
      setState('selecting');
    } catch {
      setState('idle');
    }
  }

  async function refresh() {
    if (!authToken) return;
    const lastSelected = pb.selectedTracks[pb.selectedTracks.length - 1];
    if (!lastSelected) {
      const unseen = pb.keywordPoolData.filter(c => !pb.seenTrackKeys.has(c.track_key));
      const pool = unseen.length >= 12 ? unseen : pb.keywordPoolData;
      const shuffled = pool.slice().sort(() => Math.random() - 0.5);
      const candidates = shuffled.slice(0, 12);
      setPb(p => ({
        ...p,
        currentCandidates: candidates,
        seenTrackKeys: new Set([...p.seenTrackKeys, ...candidates.map(c => c.track_key)]),
      }));
      return;
    }
    try {
      const data = await pbNext(
        lastSelected.track_key,
        pb.keywordPoolKeys,
        Array.from(pb.seenTrackKeys),
        pb.selectedTracks.length,
        pb.keyword,
        authToken
      );
      setPb(p => ({
        ...p,
        currentCandidates: data.candidates || [],
        seenTrackKeys: new Set([...p.seenTrackKeys, ...(data.candidates || []).map((c: Track) => c.track_key)]),
      }));
    } catch {}
  }

  async function selectTrack(track: Track) {
    const newSelected = [...pb.selectedTracks, track];
    if (newSelected.length >= 6) {
      await finish(newSelected);
      return;
    }
    if (!authToken) return;
    try {
      const data = await pbNext(
        track.track_key,
        pb.keywordPoolKeys,
        Array.from(pb.seenTrackKeys),
        newSelected.length,
        pb.keyword,
        authToken
      );
      setPb(p => ({
        ...p,
        selectedTracks: newSelected,
        currentCandidates: data.candidates || [],
        seenTrackKeys: new Set([...p.seenTrackKeys, ...(data.candidates || []).map((c: Track) => c.track_key)]),
      }));
    } catch {
      setPb(p => ({ ...p, selectedTracks: newSelected }));
    }
  }

  async function finish(selected: Track[]) {
    setState('finishing');
    if (!authToken) return;
    try {
      const data = await pbFinish(selected.map(t => t.track_key), authToken);
      setPb(p => ({ ...p, selectedTracks: selected, completedPlaylist: data.playlist || [] }));
      setState('finished');
    } catch {
      setState('idle');
    }
  }

  async function save(btn: HTMLButtonElement) {
    if (!authToken || pb.savedPlaylistId) return;
    btn.disabled = true;
    btn.textContent = '저장 중...';
    const name = `${pb.userName}님의 ${pb.season} ${pb.timeOfDay} 플레이리스트`;
    try {
      const data = await createPlaylist(name, pb.completedPlaylist.map(t => t.track_key), authToken);
      setPb(p => ({ ...p, savedPlaylistId: data.playlist_id }));
      btn.textContent = '저장됨 ♥';
      btn.style.background = 'rgba(255, 107, 129, 0.5)';
      setLastSavedPlaylists([]);
    } catch {
      btn.disabled = false;
      btn.textContent = '저장 실패. 다시 시도';
    }
  }

  if (!currentUser || !authToken) return null;

  if (state === 'idle') {
    return (
      <div className="home-feed-card playlist-builder-card">
        <div className="playlist-builder-header">
          <h3 className="playlist-builder-title">{currentUser.display_name}님의 플레이리스트 만들기</h3>
        </div>
        <div style={{ padding: '12px 0' }}>
          <button className="playlist-builder-start-btn" onClick={start}>시작하기</button>
        </div>
      </div>
    );
  }

  if (state === 'loading' || state === 'finishing') {
    return (
      <div className="home-feed-card playlist-builder-card">
        <div className="playlist-builder-header">
          <h3 className="playlist-builder-title">{currentUser.display_name}님의 {pb.season} 플레이리스트 만들기</h3>
        </div>
        <div className="favorites-empty" style={{ padding: '16px 0' }}>
          {state === 'finishing' ? '플레이리스트를 완성하고 있어요...' : '후보 곡을 찾고 있어요...'}
        </div>
      </div>
    );
  }

  if (state === 'selecting') {
    return (
      <div className="home-feed-card playlist-builder-card">
        <div className="playlist-builder-header">
          <h3 className="playlist-builder-title">{pb.userName}님의 {pb.season} {pb.timeOfDay} 플레이리스트 만들기</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            {pb.selectedTracks.length < 6 && (
              <button className="playlist-builder-refresh-btn" onClick={refresh}>↺ 새로고침</button>
            )}
            <button
              className="playlist-builder-start-btn"
              style={{ background: 'rgba(255,255,255,0.1)', boxShadow: 'none' }}
              onClick={() => { setState('idle'); prefetchRef.current = null; start(); }}
            >처음부터</button>
          </div>
        </div>
        <div className="playlist-builder-body">
          <div className="playlist-builder-guide">
            {pb.selectedTracks.length === 0
              ? '앨범 커버를 클릭하세요. (6/6)'
              : `다음 곡을 선택하세요. (${pb.selectedTracks.length}/6)`
            }
          </div>
          {pb.selectedTracks.length > 0 && (
            <div className="playlist-builder-selected-row">
              {pb.selectedTracks.map((t, i) => (
                <div key={t.track_key} className="pb-selected-item">
                  {t.cover_image_url && <img src={t.cover_image_url} alt={t.title || ''} style={{ animationDelay: `${i * 0.2}s` }} />}
                  <div className="pb-selected-item-info">
                    <div className="pb-selected-item-title">{t.track_name || t.title || ''}</div>
                    <div className="pb-selected-item-artist">{t.artist || ''}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="playlist-builder-grid">
            {pb.currentCandidates.map(track => (
              <TrackCard
                key={track.track_key}
                track={track}
                onSingleClick={t => selectTrack(t)}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // finished
  const chosenKeys = new Set(pb.selectedTracks.map(t => t.track_key));
  return (
    <div className="home-feed-card playlist-builder-card">
      <div className="playlist-builder-header">
        <h3 className="playlist-builder-title">{pb.userName}님의 {pb.season} {pb.timeOfDay} 플레이리스트</h3>
        <button
          className="playlist-builder-start-btn"
          style={{ background: 'rgba(255,255,255,0.1)', boxShadow: 'none' }}
          onClick={() => { setState('idle'); prefetchRef.current = null; start(); }}
        >다시 만들기</button>
      </div>
      <div className="playlist-builder-body">
        <div className="playlist-builder-result-grid">
          {pb.completedPlaylist.map(track => (
            <div key={track.track_key} className={chosenKeys.has(track.track_key) ? 'pb-chosen' : ''}>
              <TrackCard track={track} />
            </div>
          ))}
        </div>
        <div className="playlist-builder-save-row">
          <button
            className="playlist-builder-save-btn"
            onClick={e => save(e.currentTarget as HTMLButtonElement)}
            disabled={!!pb.savedPlaylistId}
          >
            {pb.savedPlaylistId ? '저장됨 ♥' : '저장하기'}
          </button>
        </div>
      </div>
    </div>
  );
}
