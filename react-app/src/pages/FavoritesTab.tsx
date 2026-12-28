import { useState, useEffect, useCallback } from 'react';
import { useStore } from '../store';
import {
  fetchFavorites,
  fetchFavoritesClustered,
  fetchRecentPlays,
  fetchMyPlaylists,
  fetchMyComments,
  deleteComment,
  createPlaylist,
  renamePlaylist,
  deletePlaylist,
  API_BASE,
} from '../api';
import { TrackCard } from '../components/TrackCard';
import type { Track, Playlist } from '../types';

const PAGE_SIZE = 30;

// ── Playlist Builder Panel (저장/추가 패널) ───────────────────────────────────

function PlaylistBuilderPanel({ track, playlists, onClose, onSaved }: {
  track: Track | null;
  playlists: Playlist[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { authToken } = useStore();
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [mode, setMode] = useState<'pick' | 'new'>('pick');

  async function handleCreate() {
    if (!authToken || !newName.trim()) return;
    setCreating(true);
    try {
      const trackKeys = track ? [track.track_key] : [];
      await createPlaylist(newName.trim(), trackKeys, authToken);
      onSaved();
      onClose();
    } catch {
      /* noop */
    }
    setCreating(false);
  }

  return (
    <div className="panel-overlay visible" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel-sheet" onClick={e => e.stopPropagation()}>
        <div className="panel-sheet-header">
          <span>컬렉션에 추가</span>
          <button className="panel-sheet-close" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        {mode === 'pick' ? (
          <>
            <div className="pl-picker-list">
              {playlists.map(pl => (
                <button key={pl.id} className="pl-picker-item" onClick={async () => {
                  if (!authToken || !track) return;
                  try {
                    await fetch(`${API_BASE}/playlist-builder/playlist/${pl.id}/add-track`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({ track_key: track.track_key }),
                    });
                    onSaved(); onClose();
                  } catch {}
                }}>
                  {pl.tracks?.[0]?.cover_image_url
                    ? <img src={pl.tracks[0].cover_image_url} width={40} height={40} style={{ borderRadius: 6, objectFit: 'cover' }} alt="" />
                    : <div style={{ width: 40, height: 40, borderRadius: 6, background: 'rgba(0,0,0,.07)' }} />
                  }
                  <div className="pl-picker-item-info">
                    <div className="pl-picker-item-name">{pl.name}</div>
                    <div className="pl-picker-item-count">{pl.tracks?.length || 0}곡</div>
                  </div>
                </button>
              ))}
            </div>
            <button className="pl-picker-new-btn" onClick={() => setMode('new')}>+ 새 플레이리스트</button>
          </>
        ) : (
          <div className="pl-picker-new-form">
            <input
              className="pl-picker-new-input"
              placeholder="플레이리스트 이름"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
              autoFocus
            />
            <button className="pl-picker-create-btn" onClick={handleCreate} disabled={creating || !newName.trim()}>
              {creating ? '생성 중...' : '만들기'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── FavoritesTab ──────────────────────────────────────────────────────────────

export function FavoritesTab() {
  const { authToken, currentUser, lastFavorites, setLastFavorites, lastSavedPlaylists, setLastSavedPlaylists } = useStore();

  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [clustered, setClustered] = useState<Array<{ label: string; tracks: Track[] }> | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'cluster'>('list');
  const [page, setPage] = useState(0);
  const [loadingCluster, setLoadingCluster] = useState(false);
  const [comments, setComments] = useState<Array<{ id: string; track_key: string; track_title: string; body: string; created_at: string }>>([]);
  const [builderOpen, setBuilderOpen] = useState<{ track: Track } | null>(null);

  const load = useCallback(async () => {
    if (!authToken) return;
    const [favRes, plRes, recRes] = await Promise.allSettled([
      fetchFavorites(authToken),
      fetchMyPlaylists(authToken),
      fetchRecentPlays(authToken),
    ]);
    if (favRes.status === 'fulfilled') setLastFavorites(favRes.value.favorites || []);
    if (plRes.status === 'fulfilled') setLastSavedPlaylists(plRes.value.playlists || []);
    if (recRes.status === 'fulfilled') setRecentTracks(recRes.value.tracks || []);
    if (authToken) {
      fetchMyComments(authToken).then(d => setComments(d.comments || [])).catch(() => {});
    }
  }, [authToken, setLastFavorites, setLastSavedPlaylists]);

  useEffect(() => { load(); }, [load]);

  async function switchToCluster() {
    if (!authToken) return;
    setLoadingCluster(true);
    try {
      const data = await fetchFavoritesClustered(authToken);
      setClustered(data.groups || []);
      setViewMode('cluster');
    } catch {
      /* noop */
    }
    setLoadingCluster(false);
  }

  function switchToList() {
    setViewMode('list');
    setClustered(null);
  }

  const pagedFavs = lastFavorites.slice(0, (page + 1) * PAGE_SIZE);
  const hasMore = lastFavorites.length > pagedFavs.length;

  async function handleDeleteComment(id: string) {
    if (!authToken) return;
    try {
      await deleteComment(id, authToken);
      setComments(c => c.filter(x => x.id !== id));
    } catch {}
  }

  async function handleRenamePlaylist(pl: Playlist, name: string) {
    if (!authToken) return;
    try {
      await renamePlaylist(pl.id, name, authToken);
      setLastSavedPlaylists(lastSavedPlaylists.map(p => p.id === pl.id ? { ...p, name } : p));
    } catch {}
  }

  async function handleDeletePlaylist(pl: Playlist) {
    if (!authToken) return;
    try {
      await deletePlaylist(pl.id, authToken);
      setLastSavedPlaylists(lastSavedPlaylists.filter(p => p.id !== pl.id));
    } catch {}
  }

  return (
    <div className="favorites-view" id="favoritesView">
      {/* Profile card */}
      {currentUser && (
        <div className="settings-profile-card" id="settingsProfileCard">
          <img className="settings-profile-img" src={currentUser.profile_image_url || ''} alt="" />
          <div className="settings-profile-info">
            <span className="settings-profile-name">{currentUser.display_name || ''}</span>
            <span className="settings-profile-email">{currentUser.email || ''}</span>
          </div>
        </div>
      )}

      {/* Recent plays */}
      {recentTracks.length > 0 && (
        <div className="fav-section">
          <div className="fav-section-header">
            <span className="fav-section-title">최근 재생</span>
          </div>
          <div className="fav-recent-grid">
            {recentTracks.slice(0, 9).map(t => (
              <TrackCard key={t.track_key} track={t} />
            ))}
          </div>
        </div>
      )}

      {/* Saved tracks section */}
      <div className="fav-section">
        <div className="fav-section-header">
          <span className="fav-section-title">저장한 곡</span>
          {lastFavorites.length > 0 && (
            <div className="fav-view-toggle">
              <button
                className={`fav-view-btn${viewMode === 'list' ? ' active' : ''}`}
                onClick={switchToList}
              >목록</button>
              <button
                className={`fav-view-btn${viewMode === 'cluster' ? ' active' : ''}`}
                onClick={switchToCluster}
                disabled={loadingCluster}
              >{loadingCluster ? '...' : '그룹'}</button>
            </div>
          )}
        </div>

        {lastFavorites.length === 0 ? (
          <div className="favorites-empty">저장한 곡이 없습니다.</div>
        ) : viewMode === 'cluster' && clustered ? (
          clustered.map((group, gi) => (
            <div key={gi} className="fav-cluster-group">
              <div className="fav-cluster-label">{group.label}</div>
              <div className="fav-grid">
                {group.tracks.map(t => (
                  <TrackCard key={t.track_key} track={t} />
                ))}
              </div>
            </div>
          ))
        ) : (
          <>
            <div className="fav-grid">
              {pagedFavs.map(t => (
                <TrackCard key={t.track_key} track={t} />
              ))}
            </div>
            {hasMore && (
              <button className="fav-load-more" onClick={() => setPage(p => p + 1)}>
                더 보기
              </button>
            )}
          </>
        )}
      </div>

      {/* Playlists section */}
      {lastSavedPlaylists.length > 0 && (
        <div className="fav-section">
          <div className="fav-section-header">
            <span className="fav-section-title">플레이리스트</span>
          </div>
          <div className="pl-list">
            {lastSavedPlaylists.map(pl => (
              <PlaylistRow
                key={pl.id}
                pl={pl}
                onRename={handleRenamePlaylist}
                onDelete={handleDeletePlaylist}
              />
            ))}
          </div>
        </div>
      )}

      {/* Comments section */}
      {comments.length > 0 && (
        <div className="fav-section">
          <div className="fav-section-header">
            <span className="fav-section-title">코멘트</span>
          </div>
          <div className="comments-list">
            {comments.map(c => (
              <div key={c.id} className="comment-item">
                <div className="comment-track-title">{c.track_title}</div>
                <div className="comment-body">{c.body}</div>
                <button className="comment-delete-btn" onClick={() => handleDeleteComment(c.id)}>삭제</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {builderOpen && (
        <PlaylistBuilderPanel
          track={builderOpen.track}
          playlists={lastSavedPlaylists}
          onClose={() => setBuilderOpen(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}

function PlaylistRow({ pl, onRename, onDelete }: {
  pl: Playlist;
  onRename: (pl: Playlist, name: string) => void;
  onDelete: (pl: Playlist) => void;
}) {
  const { setCurrentPlaylistQueue } = useStore();
  const [expanded, setExpanded] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameVal, setNameVal] = useState(pl.name);

  function handleRenameSubmit() {
    setRenaming(false);
    if (nameVal.trim() && nameVal !== pl.name) onRename(pl, nameVal.trim());
  }

  function handlePlay() {
    if (!pl.tracks?.length) return;
    setCurrentPlaylistQueue(pl.tracks, 0);
    // Play first track via useMusicKit — we emit it via a custom event since we can't call hooks here
    const event = new CustomEvent('caro:playTrack', { detail: pl.tracks[0] });
    window.dispatchEvent(event);
  }

  return (
    <div className="pl-row">
      <div className="pl-row-header">
        <div className="pl-row-cover-stack">
          {pl.tracks?.slice(0, 2).map((t, i) => (
            t.cover_image_url
              ? <img key={i} src={t.cover_image_url} alt="" className="pl-cover-thumb" style={{ zIndex: 2 - i }} />
              : null
          ))}
        </div>
        {renaming ? (
          <input
            className="pl-rename-input"
            value={nameVal}
            onChange={e => setNameVal(e.target.value)}
            onBlur={handleRenameSubmit}
            onKeyDown={e => { if (e.key === 'Enter') handleRenameSubmit(); if (e.key === 'Escape') setRenaming(false); }}
            autoFocus
          />
        ) : (
          <span
            className="pl-row-name"
            onDoubleClick={() => { setRenaming(true); setNameVal(pl.name); }}
          >{pl.name}</span>
        )}
        <span className="pl-row-count">{pl.tracks?.length || 0}곡</span>
        <button className="pl-play-btn" onClick={handlePlay} title="재생">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
        </button>
        <button className="pl-expand-btn" onClick={() => setExpanded(v => !v)} title="펼치기/접기">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            {expanded ? <polyline points="18 15 12 9 6 15"/> : <polyline points="6 9 12 15 18 9"/>}
          </svg>
        </button>
        <button className="pl-delete-btn" onClick={() => onDelete(pl)} title="삭제">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
      {expanded && pl.tracks?.length > 0 && (
        <div className="pl-track-list">
          {pl.tracks.map(t => (
            <TrackCard key={t.track_key} track={t} />
          ))}
        </div>
      )}
    </div>
  );
}
