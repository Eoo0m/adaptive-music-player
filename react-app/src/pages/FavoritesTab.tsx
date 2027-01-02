import { useState, useEffect, useCallback, useRef } from 'react';
import { useStore } from '../store';
import {
  fetchFavorites,
  fetchFavoritesClustered,
  fetchRecentPlays,
  fetchMyPlaylists,
  fetchMyComments,
  deleteComment,
  renamePlaylist,
  deletePlaylist,
  addFavorite,
  removeFavorite,
  logAction,
} from '../api';
import { openCommentModal, openCollectionModal } from '../components/GlobalModals';
import { TrackCard } from '../components/TrackCard';
import { useMusicKit } from '../hooks/useMusicKit';
import type { Track, Playlist } from '../types';

// ── FavCoverCard (가로 그리드용 커버+이름 카드) ───────────────────────────────

function FavCoverCard({ track, onOpenDetail }: { track: Track; onOpenDetail?: (t: Track) => void }) {
  const { lastFavorites, authToken, toggleFavoriteOptimistic } = useStore();
  const { play: playApple } = useMusicKit();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isFav = lastFavorites.some(f => f.track_key === track.track_key);
  const title = track.title || track.track || track.track_name || '';
  const artist = track.artist || '';

  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  async function handleFav(e: React.MouseEvent) {
    e.stopPropagation();
    if (!authToken) { alert('로그인 후 이용할 수 있습니다.'); return; }
    const wasInFav = lastFavorites.some(f => f.track_key === track.track_key);
    toggleFavoriteOptimistic(track);
    try {
      if (wasInFav) await removeFavorite(track.track_key, authToken);
      else await addFavorite(track.track_key, authToken);
    } catch { toggleFavoriteOptimistic(track); }
  }

  function handleClick() {
    logAction('play', { selected_track_key: track.track_key, candidate_track_keys: [] }, authToken);
    playApple(track);
  }

  return (
    <div className="fav-cover-card" onClick={handleClick}>
      <div className="fav-cover-card-img">
        {track.cover_image_url
          ? <img src={track.cover_image_url} alt={title} />
          : <div className="fav-cover-card-placeholder" />
        }
        <button
          className={`cover-action-btn fav-cover-heart${isFav ? ' favorited' : ''}`}
          onClick={handleFav}
        >
          <svg viewBox="0 0 24 24" width="12" height="12" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
          </svg>
        </button>
        <button
          className="cover-action-btn fav-cover-dots"
          onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
        >
          <span/><span/><span/>
        </button>
      </div>
      <div className="fav-cover-card-title">{title}</div>
      <div className="fav-cover-card-artist">{artist}</div>
      {menuOpen && (
        <div className="track-context-menu" ref={menuRef} onClick={e => e.stopPropagation()}>
          {onOpenDetail && <button className="track-context-item" onClick={e => { e.stopPropagation(); setMenuOpen(false); onOpenDetail(track); }}>추천 보기</button>}
          <button className="track-context-item" onClick={e => { handleFav(e); setMenuOpen(false); }}>
            {isFav ? '저장 취소' : '저장하기'}
          </button>
          <button className="track-context-item" onClick={e => { e.stopPropagation(); setMenuOpen(false); openCollectionModal(track); }}>컬렉션에 추가</button>
          <button className="track-context-item" onClick={e => { e.stopPropagation(); setMenuOpen(false); openCommentModal(track); }}>코멘트 달기</button>
        </div>
      )}
    </div>
  );
}

const PAGE_SIZE = 30;

type SubTab = 'favs' | 'playlists' | 'comments';

// ── Segment Tab Bar ───────────────────────────────────────────────────────────

function SegmentBar({
  tab,
  onChange,
  counts,
}: {
  tab: SubTab;
  onChange: (t: SubTab) => void;
  counts: { favs: number; playlists: number; comments: number };
}) {
  const items: { id: SubTab; label: string; count: number }[] = [
    { id: 'favs', label: '저장', count: counts.favs },
    { id: 'playlists', label: '컬렉션', count: counts.playlists },
    { id: 'comments', label: '코멘트', count: counts.comments },
  ];
  return (
    <div className="fav-segment-bar">
      {items.map((item, i) => (
        <button
          key={item.id}
          className={`fav-segment-btn${tab === item.id ? ' active' : ''}`}
          onClick={() => onChange(item.id)}
        >
          <span className="fav-segment-label">{item.label}</span>
          {item.count > 0 && (
            <span className={`fav-segment-badge${tab === item.id ? ' active' : ''}`}>{item.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

// ── Cluster Group Card (아이보리 라운드 카드, 클릭 시 펼침) ───────────────────

function ClusterGroupCard({ group, index }: { group: { cluster_id: number; tracks: Track[] }; index: number }) {
  const [expanded, setExpanded] = useState(false);
  const label = `그룹 ${index + 1}`;

  const coverTracks = group.tracks.slice(0, 4);
  // 56px 첫번째 + 각 추가 커버마다 40px (겹침 16px)
  const coversWidth = coverTracks.length > 0 ? 56 + (coverTracks.length - 1) * 40 : 56;

  return (
    <div className={`fav-cluster-card${expanded ? ' expanded' : ''}`}>
      <button className="fav-cluster-card-header" onClick={() => setExpanded(v => !v)}>
        <div className="fav-cluster-card-top-row">
          <div className="fav-cluster-card-meta">
            <span className="fav-cluster-card-label">{label}</span>
            <span className="fav-cluster-card-count">{group.tracks.length}곡</span>
          </div>
          <svg
            className="fav-cluster-card-chevron"
            viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
            style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}
          >
            <polyline points="6 9 12 15 18 9"/>
          </svg>
        </div>
        <div className="fav-cluster-card-covers" style={{ width: coversWidth }}>
          {coverTracks.map((t, i) => (
            t.cover_image_url
              ? <img key={i} src={t.cover_image_url} alt="" className="fav-cluster-card-thumb" />
              : <div key={i} className="fav-cluster-card-thumb fav-cluster-card-thumb-empty" />
          ))}
        </div>
      </button>
      {expanded && (
        <div className="fav-cluster-card-tracks">
          {group.tracks.map(t => (
            <FavCoverCard key={t.track_key} track={t} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Favs Sub-tab ──────────────────────────────────────────────────────────────

function FavsTab({
  favorites,
  recentTracks,
}: {
  favorites: Track[];
  recentTracks: Track[];
}) {
  const { authToken } = useStore();
  const [viewMode, setViewMode] = useState<'list' | 'cluster'>('list');
  const [clustered, setClustered] = useState<Array<{ cluster_id: number; tracks: Track[] }> | null>(null);
  const [loadingCluster, setLoadingCluster] = useState(false);
  const [page, setPage] = useState(0);

  async function handleToggleCluster() {
    if (viewMode === 'cluster') {
      setViewMode('list');
      setClustered(null);
      return;
    }
    if (!authToken) return;
    setLoadingCluster(true);
    try {
      const data = await fetchFavoritesClustered(authToken);
      setClustered(data.clusters || []);
      setViewMode('cluster');
    } catch {
      /* noop */
    }
    setLoadingCluster(false);
  }

  const pagedFavs = favorites.slice(0, (page + 1) * PAGE_SIZE);
  const hasMore = favorites.length > pagedFavs.length;

  return (
    <div className="fav-subtab-content">
      {/* Recent plays — 아이보리 라운드 카드 + 가로 스크롤 */}
      {recentTracks.length > 0 && (
        <div className="fav-ivory-card">
          <div className="fav-section-header">
            <span className="fav-section-title">최근 재생</span>
          </div>
          <div className="fav-hscroll-grid">
            {recentTracks.slice(0, 12).map(t => (
              <FavCoverCard key={t.track_key} track={t} />
            ))}
          </div>
        </div>
      )}

      {/* Saved tracks — 아이보리 라운드 카드 + 2열 그리드 */}
      <div className="fav-ivory-card">
        <div className="fav-section-header">
          <span className="fav-section-title">저장한 곡</span>
          {favorites.length > 0 && (
            <button
              className={`fav-cluster-switch${viewMode === 'cluster' ? ' active' : ''}`}
              onClick={handleToggleCluster}
              disabled={loadingCluster}
              title="취향 그룹"
              aria-label="취향 그룹"
            >
              {loadingCluster
                ? <span className="fav-cluster-toggle-loading" />
                : <span className="fav-cluster-switch-knob" />
              }
            </button>
          )}
        </div>

        {favorites.length === 0 ? (
          <div className="favorites-empty">저장한 곡이 없습니다.</div>
        ) : viewMode === 'cluster' && clustered ? (
          clustered.length === 0
            ? <div className="favorites-empty">그룹 결과가 없습니다.</div>
            : <div className="fav-cluster-cards">
                {clustered.map((group, gi) => (
                  <ClusterGroupCard key={gi} group={group} index={gi} />
                ))}
              </div>
        ) : (
          <>
            <div className="fav-cover-grid">
              {pagedFavs.map(t => (
                <FavCoverCard key={t.track_key} track={t} />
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
    </div>
  );
}

// ── Playlists Sub-tab ─────────────────────────────────────────────────────────

function PlaylistsTab({
  playlists,
  onRename,
  onDelete,
}: {
  playlists: Playlist[];
  onRename: (pl: Playlist, name: string) => void;
  onDelete: (pl: Playlist) => void;
}) {
  if (playlists.length === 0) {
    return <div className="favorites-empty">저장된 컬렉션이 없습니다.</div>;
  }
  return (
    <div className="fav-subtab-content">
      <div className="pl-list">
        {playlists.map(pl => (
          <PlaylistRow key={pl.id} pl={pl} onRename={onRename} onDelete={onDelete} />
        ))}
      </div>
    </div>
  );
}

// ── Comments Sub-tab ──────────────────────────────────────────────────────────

function CommentsTab({
  comments,
  onDelete,
}: {
  comments: Array<{ id: string; track_key: string; track_title: string; body: string; created_at: string }>;
  onDelete: (id: string) => void;
}) {
  if (comments.length === 0) {
    return <div className="favorites-empty">작성한 코멘트가 없습니다.</div>;
  }
  return (
    <div className="fav-subtab-content">
      <div className="fav-comments-list">
        {comments.map(c => (
          <div key={c.id} className="fav-comment-item">
            <div className="fav-comment-body">
              <div className="fav-comment-track">{c.track_title}</div>
              <div className="fav-comment-text">{c.body}</div>
            </div>
            <button className="fav-comment-delete" onClick={() => onDelete(c.id)} title="삭제">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── PlaylistRow ───────────────────────────────────────────────────────────────

function PlaylistRow({ pl, onRename, onDelete }: {
  pl: Playlist;
  onRename: (pl: Playlist, name: string) => void;
  onDelete: (pl: Playlist) => void;
}) {
  const { setCurrentPlaylistQueue } = useStore();
  const [expanded, setExpanded] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameVal, setNameVal] = useState(pl.name);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  function handleRenameSubmit() {
    setRenaming(false);
    if (nameVal.trim() && nameVal !== pl.name) onRename(pl, nameVal.trim());
  }

  function handlePlay(e: React.MouseEvent) {
    e.stopPropagation();
    if (!pl.tracks?.length) return;
    setCurrentPlaylistQueue(pl.tracks, 0);
    const event = new CustomEvent('caro:playTrack', { detail: pl.tracks[0] });
    window.dispatchEvent(event);
  }

  const coverTracks = pl.tracks?.filter(t => t.cover_image_url) ?? [];
  const previewCovers = coverTracks.slice(0, 4);

  return (
    <div className="pl-row">
      <button className="pl-row-header" onClick={() => setExpanded(v => !v)}>
        {/* 위: 제목/곡수 + 버튼 */}
        <div className="pl-row-top-row">
          <div className="pl-row-title-col">
            {renaming ? (
              <input
                className="pl-rename-input"
                value={nameVal}
                onChange={e => setNameVal(e.target.value)}
                onBlur={handleRenameSubmit}
                onKeyDown={e => { if (e.key === 'Enter') handleRenameSubmit(); if (e.key === 'Escape') setRenaming(false); }}
                autoFocus
                onClick={e => e.stopPropagation()}
              />
            ) : (
              <span className="pl-row-name" onDoubleClick={e => { e.stopPropagation(); setRenaming(true); setNameVal(pl.name); }}>
                {pl.name}
              </span>
            )}
            <span className="pl-row-count">{pl.tracks?.length || 0}곡</span>
          </div>
          <div className="pl-row-actions">
            <button className="pl-play-btn" onClick={handlePlay} title="재생">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
            </button>
            <button className="pl-delete-btn" onClick={e => { e.stopPropagation(); onDelete(pl); }} title="삭제">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
            <button className="pl-expand-btn" onClick={e => { e.stopPropagation(); setExpanded(v => !v); }} title="펼치기/접기">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                {expanded ? <polyline points="18 15 12 9 6 15"/> : <polyline points="6 9 12 15 18 9"/>}
              </svg>
            </button>
            <div style={{ position: 'relative' }}>
              <button className="pl-dots-btn" onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }} title="더보기">
                <span/><span/><span/>
              </button>
              {menuOpen && (
                <div className="track-context-menu pl-context-menu" ref={menuRef} onClick={e => e.stopPropagation()}>
                  <button className="track-context-item" onClick={e => { e.stopPropagation(); handlePlay(e); setMenuOpen(false); }}>재생</button>
                  <button className="track-context-item" onClick={e => { e.stopPropagation(); setRenaming(true); setMenuOpen(false); }}>이름 변경</button>
                  <button className="track-context-item" style={{ color: 'rgba(220,50,50,0.9)' }} onClick={e => { e.stopPropagation(); onDelete(pl); setMenuOpen(false); }}>삭제</button>
                </div>
              )}
            </div>
          </div>
        </div>
        {/* 아래: 커버들 */}
        {previewCovers.length > 0 && (
          <div className="pl-cover-inline">
            {previewCovers.map((t, i) => (
              <img key={i} src={t.cover_image_url!} alt="" className="pl-cover-inline-thumb" />
            ))}
          </div>
        )}
      </button>
      {/* 펼침: 가로 그리드 (커버+이름+아티스트) */}
      {expanded && pl.tracks?.length > 0 && (
        <div className="pl-expanded-grid">
          {pl.tracks.map(t => (
            <FavCoverCard key={t.track_key} track={t} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── FavoritesTab ──────────────────────────────────────────────────────────────

const CACHE_TTL = 5 * 60 * 1000; // 5분

export function FavoritesTab() {
  const {
    authToken, currentUser,
    lastFavorites, setLastFavorites,
    lastSavedPlaylists, setLastSavedPlaylists,
    recentTracks, setRecentTracks,
    favoritesFetchedAt, setFavoritesFetchedAt,
  } = useStore();
  const [subTab, setSubTab] = useState<SubTab>('favs');
  const [comments, setComments] = useState<Array<{ id: string; track_key: string; track_title: string; body: string; created_at: string }>>([]);

  const load = useCallback(async (force = false) => {
    if (!authToken) return;
    const now = Date.now();
    if (!force && favoritesFetchedAt && now - favoritesFetchedAt < CACHE_TTL && lastFavorites.length) return;
    const [favRes, plRes, recRes] = await Promise.allSettled([
      fetchFavorites(authToken),
      fetchMyPlaylists(authToken),
      fetchRecentPlays(authToken),
    ]);
    if (favRes.status === 'fulfilled') setLastFavorites(favRes.value.favorites || []);
    if (plRes.status === 'fulfilled') setLastSavedPlaylists(plRes.value.playlists || []);
    if (recRes.status === 'fulfilled') setRecentTracks(recRes.value.tracks || []);
    setFavoritesFetchedAt(now);
    fetchMyComments(authToken).then(d => setComments(d.comments || [])).catch(() => {});
  }, [authToken, favoritesFetchedAt, lastFavorites.length, setLastFavorites, setLastSavedPlaylists, setRecentTracks, setFavoritesFetchedAt]);

  useEffect(() => { load(); }, [load]);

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

      {/* Segment tab bar */}
      <div className="fav-segment-wrap">
        <SegmentBar
          tab={subTab}
          onChange={setSubTab}
          counts={{
            favs: lastFavorites.length,
            playlists: lastSavedPlaylists.length,
            comments: comments.length,
          }}
        />
      </div>

      {/* Sub-tab content */}
      {subTab === 'favs' && (
        <FavsTab favorites={lastFavorites} recentTracks={recentTracks} />
      )}
      {subTab === 'playlists' && (
        <PlaylistsTab
          playlists={lastSavedPlaylists}
          onRename={handleRenamePlaylist}
          onDelete={handleDeletePlaylist}
        />
      )}
      {subTab === 'comments' && (
        <CommentsTab comments={comments} onDelete={handleDeleteComment} />
      )}
    </div>
  );
}
