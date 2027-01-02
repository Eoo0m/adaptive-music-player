import { useState, useRef, useEffect, useCallback } from 'react';
import type { Track } from '../types';
import { useStore } from '../store';
import { addFavorite, removeFavorite, addTrackToPlaylist, logAction, API_BASE } from '../api';
import { useMusicKit } from '../hooks/useMusicKit';

function getTitle(track: Track) {
  return track.title || track.track || track.track_name || 'Unknown';
}
function getArtist(track: Track) {
  return track.artist || '';
}

// ── Dots menu ────────────────────────────────────────────────────────────────

interface DotsMenuProps {
  track: Track;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onOpenDetail: (track: Track) => void;
  onOpenPlaylistPicker: (track: Track) => void;
  onOpenComment: (track: Track) => void;
}

function DotsMenu({ track, anchorRef, onClose, onOpenDetail, onOpenPlaylistPicker, onOpenComment }: DotsMenuProps) {
  const { lastFavorites, authToken, toggleFavoriteOptimistic } = useStore();
  const isFav = lastFavorites.some(f => f.track_key === track.track_key);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = () => onClose();
    setTimeout(() => document.addEventListener('click', handler, { once: true }), 0);
    return () => document.removeEventListener('click', handler);
  }, [onClose]);

  useEffect(() => {
    if (!menuRef.current || !anchorRef.current) return;
    const anchor = anchorRef.current.getBoundingClientRect();
    const menu = menuRef.current;
    let top = anchor.bottom + 4;
    let left = anchor.right - menu.offsetWidth;
    if (left < 4) left = 4;
    if (top + menu.offsetHeight > window.innerHeight) top = anchor.top - menu.offsetHeight - 4;
    menu.style.top = top + 'px';
    menu.style.left = left + 'px';
  });

  async function handleToggleFav(e: React.MouseEvent) {
    e.stopPropagation();
    onClose();
    if (!authToken) { alert('로그인 후 이용할 수 있습니다.'); return; }
    const wasInFav = lastFavorites.some(f => f.track_key === track.track_key);
    toggleFavoriteOptimistic(track);
    try {
      if (wasInFav) await removeFavorite(track.track_key, authToken);
      else await addFavorite(track.track_key, authToken);
    } catch {
      toggleFavoriteOptimistic(track); // rollback
    }
  }

  return (
    <div ref={menuRef} className="track-dots-menu" style={{ position: 'fixed', zIndex: 2000 }} onClick={e => e.stopPropagation()}>
      <button className="track-dots-menu-item" onClick={e => { e.stopPropagation(); onClose(); onOpenDetail(track); }}>추천 보기</button>
      <button className="track-dots-menu-item" onClick={handleToggleFav}>{isFav ? '저장 취소' : '저장하기'}</button>
      <button className="track-dots-menu-item" onClick={e => { e.stopPropagation(); onClose(); onOpenPlaylistPicker(track); }}>컬렉션에 추가</button>
      <button className="track-dots-menu-item" onClick={e => { e.stopPropagation(); onClose(); onOpenComment(track); }}>코멘트 달기</button>
    </div>
  );
}

// ── Playlist Picker Panel ─────────────────────────────────────────────────────

function PlaylistPickerPanel({ track, onClose }: { track: Track; onClose: () => void }) {
  const { lastSavedPlaylists, authToken, setLastSavedPlaylists } = useStore();
  const [loading, setLoading] = useState<string | null>(null);

  async function handleAdd(playlistId: string) {
    if (!authToken) return;
    setLoading(playlistId);
    try {
      await addTrackToPlaylist(playlistId, track.track_key, authToken);
      // Update local playlist state
      setLastSavedPlaylists(
        lastSavedPlaylists.map(pl =>
          pl.id === playlistId && !pl.tracks.find(t => t.track_key === track.track_key)
            ? { ...pl, tracks: [...pl.tracks, track] }
            : pl
        )
      );
      onClose();
    } catch {
      setLoading(null);
    }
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
        <div className="pl-picker-list">
          {lastSavedPlaylists.length === 0 ? (
            <div style={{ color: 'rgba(0,0,0,.35)', fontSize: 13, padding: '16px 0' }}>플레이리스트가 없습니다</div>
          ) : lastSavedPlaylists.map(pl => {
            const coverSrc = pl.tracks?.[0]?.cover_image_url || '';
            return (
              <button key={pl.id} className="pl-picker-item" onClick={() => handleAdd(pl.id)} disabled={loading === pl.id}>
                {coverSrc
                  ? <img src={coverSrc} width={40} height={40} style={{ borderRadius: 6, objectFit: 'cover', flexShrink: 0 }} alt="" />
                  : <div style={{ width: 40, height: 40, borderRadius: 6, background: 'rgba(0,0,0,.07)', flexShrink: 0 }} />
                }
                <div className="pl-picker-item-info">
                  <div className="pl-picker-item-name">{pl.name}</div>
                  <div className="pl-picker-item-count">{pl.tracks?.length || 0}곡</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Comment Panel ─────────────────────────────────────────────────────────────

function CommentPanel({ track, onClose }: { track: Track; onClose: () => void }) {
  const { authToken } = useStore();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!text.trim() || !authToken) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ track_key: track.track_key, text: text.trim() }),
      });
      if (res.ok) onClose();
    } catch {
      /* noop */
    }
    setSaving(false);
  }

  return (
    <div className="panel-overlay visible" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel-sheet" onClick={e => e.stopPropagation()}>
        <div className="panel-sheet-header">
          <span>코멘트</span>
          <button className="panel-sheet-close" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <div className="comment-panel-hero">
          {track.cover_image_url && <img src={track.cover_image_url} alt="" className="comment-panel-cover" />}
          <div className="comment-panel-info">
            <div className="comment-panel-title">{getTitle(track)}</div>
            <div className="comment-panel-artist">{getArtist(track)}</div>
          </div>
        </div>
        <div className="comment-panel-input-row">
          <textarea
            className="comment-panel-textarea"
            placeholder="이 곡에 대한 생각을 남겨보세요..."
            rows={3}
            value={text}
            onChange={e => setText(e.target.value)}
          />
          <button className="comment-panel-submit" onClick={handleSave} disabled={saving || !text.trim()}>
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── TrackCard ─────────────────────────────────────────────────────────────────

interface TrackCardProps {
  track: Track;
  isCurrent?: boolean;
  onSingleClick?: (track: Track) => void;
  candidateKeys?: string[];
  onOpenDetail?: (track: Track) => void;
}

export function TrackCard({ track, isCurrent = false, onSingleClick, candidateKeys = [], onOpenDetail }: TrackCardProps) {
  const { lastFavorites, authToken, toggleFavoriteOptimistic, setCurrentTab } = useStore();
  const { play: playApple, currentTrack: playerTrack } = useMusicKit();
  const isFav = lastFavorites.some(f => f.track_key === track.track_key);

  const [dotsOpen, setDotsOpen] = useState(false);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<Track | null>(null);
  const [commentTrack, setCommentTrack] = useState<Track | null>(null);
  const dotsRef = useRef<HTMLButtonElement>(null);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function handleHeartClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (!authToken) { alert('로그인 후 이용할 수 있습니다.'); return; }
    const wasInFav = lastFavorites.some(f => f.track_key === track.track_key);
    toggleFavoriteOptimistic(track);
    try {
      if (wasInFav) await removeFavorite(track.track_key, authToken);
      else await addFavorite(track.track_key, authToken);
    } catch {
      toggleFavoriteOptimistic(track); // rollback
    }
  }

  function handleCardClick() {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
      // double-click: play
      logAction('play', { selected_track_key: track.track_key, candidate_track_keys: candidateKeys }, authToken);
      playApple(track);
      return;
    }
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      if (onSingleClick) onSingleClick(track);
    }, 250);
  }

  const handleOpenDetail = useCallback((t: Track) => {
    setCurrentTab('search');
    if (onOpenDetail) onOpenDetail(t);
  }, [setCurrentTab, onOpenDetail]);

  const title = getTitle(track);
  const artist = getArtist(track);
  const isNowPlaying = playerTrack?.track_key === track.track_key;

  const svgFilled = (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
    </svg>
  );
  const svgEmpty = (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
    </svg>
  );

  return (
    <>
      <div
        className={`track-item${isCurrent ? ' current' : ''}${isNowPlaying ? ' now-playing' : ''}`}
        style={{ cursor: 'pointer' }}
        onClick={handleCardClick}
      >
        <div className="album-cover-wrapper">
          {track.cover_image_url
            ? <img src={track.cover_image_url} alt={title} />
            : <div className="album-cover-placeholder" />
          }
          <button
            ref={dotsRef}
            className="cover-action-btn track-dots-btn"
            onClick={e => { e.stopPropagation(); setDotsOpen(v => !v); }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
              <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
            </svg>
          </button>
          <button
            className={`cover-action-btn heart-btn${isFav ? ' favorited' : ''}`}
            onClick={handleHeartClick}
          >
            {isFav ? svgFilled : svgEmpty}
          </button>
        </div>
        <div className="track-item-info">
          <div className="track-item-title">{title}</div>
          <div className="track-item-artist">{artist}</div>
          {track.album && <div className="track-item-meta">{track.album}</div>}
        </div>
      </div>

      {dotsOpen && (
        <DotsMenu
          track={track}
          anchorRef={dotsRef}
          onClose={() => setDotsOpen(false)}
          onOpenDetail={handleOpenDetail}
          onOpenPlaylistPicker={t => { setDotsOpen(false); setPlaylistPickerTrack(t); }}
          onOpenComment={t => { setDotsOpen(false); setCommentTrack(t); }}
        />
      )}
      {playlistPickerTrack && (
        <PlaylistPickerPanel track={playlistPickerTrack} onClose={() => setPlaylistPickerTrack(null)} />
      )}
      {commentTrack && (
        <CommentPanel track={commentTrack} onClose={() => setCommentTrack(null)} />
      )}
    </>
  );
}
