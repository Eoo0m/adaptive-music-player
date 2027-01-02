import { useState, useEffect, useRef } from 'react';
import { useStore } from '../store';
import { postComment, addTrackToPlaylist } from '../api';
import type { Track, Playlist } from '../types';

// ── Module-level pub/sub ──────────────────────────────────────────────────────

type CommentModalState = { track: Track } | null;
type CollectionModalState = { track: Track } | null;

let _commentModal: CommentModalState = null;
let _collectionModal: CollectionModalState = null;
const _listeners: Set<() => void> = new Set();

function notify() { _listeners.forEach(fn => fn()); }

export function openCommentModal(track: Track) {
  _commentModal = { track };
  _collectionModal = null;
  notify();
}

export function openCollectionModal(track: Track) {
  _collectionModal = { track };
  _commentModal = null;
  notify();
}

export function closeModals() {
  _commentModal = null;
  _collectionModal = null;
  notify();
}

// ── Comment Modal ─────────────────────────────────────────────────────────────

function CommentModal({ track, onClose }: { track: Track; onClose: () => void }) {
  const { authToken } = useStore();
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const title = track.title || track.track_name || track.track || '';

  useEffect(() => { textareaRef.current?.focus(); }, []);

  async function handleSave() {
    if (!body.trim() || !authToken) return;
    setSaving(true);
    try {
      await postComment(track.track_key, body.trim(), authToken);
      onClose();
    } catch { /* noop */ }
    setSaving(false);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={e => e.stopPropagation()}>
        <div className="modal-drag-handle" />
        <div className="modal-header">
          <span className="modal-title">코멘트</span>
          <button className="modal-close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-divider" />
        <div className="modal-track-row">
          {track.cover_image_url
            ? <img src={track.cover_image_url} alt={title} className="modal-track-cover" />
            : <div className="modal-track-cover modal-track-cover-empty" />
          }
          <div className="modal-track-info">
            <div className="modal-track-title">{title}</div>
            <div className="modal-track-artist">{track.artist || ''}</div>
          </div>
        </div>
        <div className="modal-divider" />
        <div className="modal-body">
          <textarea
            ref={textareaRef}
            className="modal-textarea"
            placeholder="이 곡에 대한 생각을 남겨보세요..."
            value={body}
            onChange={e => setBody(e.target.value)}
            rows={5}
          />
        </div>
        <div className="modal-footer">
          <button
            className="modal-save-btn"
            onClick={handleSave}
            disabled={!body.trim() || saving}
          >
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Collection Modal ──────────────────────────────────────────────────────────

function CollectionModal({ track, onClose }: { track: Track; onClose: () => void }) {
  const { authToken, lastSavedPlaylists } = useStore();
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  async function handleAdd(pl: Playlist) {
    if (!authToken || adding) return;
    setAdding(pl.id);
    try {
      await addTrackToPlaylist(pl.id, track.track_key, authToken);
      setAdded(prev => new Set([...prev, pl.id]));
    } catch { /* noop */ }
    setAdding(null);
  }

  const title = track.title || track.track_name || track.track || '';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={e => e.stopPropagation()}>
        <div className="modal-drag-handle" />
        <div className="modal-header">
          <span className="modal-title">컬렉션에 추가</span>
          <button className="modal-close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-divider" />
        <div className="modal-collection-list">
          {lastSavedPlaylists.length === 0 ? (
            <div className="modal-empty">컬렉션이 없습니다.</div>
          ) : (
            lastSavedPlaylists.map(pl => {
              const cover = pl.tracks?.[0]?.cover_image_url;
              const isAdded = added.has(pl.id);
              return (
                <button
                  key={pl.id}
                  className={`modal-collection-row${isAdded ? ' added' : ''}`}
                  onClick={() => handleAdd(pl)}
                  disabled={!!adding || isAdded}
                >
                  <div className="modal-collection-cover">
                    {cover
                      ? <img src={cover} alt={pl.name} />
                      : <div className="modal-collection-cover-empty" />
                    }
                  </div>
                  <div className="modal-collection-info">
                    <div className="modal-collection-name">{pl.name}</div>
                    <div className="modal-collection-count">{pl.tracks?.length || 0}곡</div>
                  </div>
                  {isAdded && (
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 'auto', flexShrink: 0, color: 'var(--color-text-tertiary)' }}>
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

// ── GlobalModals (App에 마운트) ───────────────────────────────────────────────

export function GlobalModals() {
  const [commentState, setCommentState] = useState<CommentModalState>(null);
  const [collectionState, setCollectionState] = useState<CollectionModalState>(null);

  useEffect(() => {
    function sync() {
      setCommentState(_commentModal ? { ..._commentModal } : null);
      setCollectionState(_collectionModal ? { ..._collectionModal } : null);
    }
    _listeners.add(sync);
    return () => { _listeners.delete(sync); };
  }, []);

  // ESC 닫기
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeModals();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (commentState) return <CommentModal track={commentState.track} onClose={closeModals} />;
  if (collectionState) return <CollectionModal track={collectionState.track} onClose={closeModals} />;
  return null;
}
