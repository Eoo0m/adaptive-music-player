import { useState, useRef, useEffect } from 'react';
import { useStore } from '../store';
import { createPlaylist } from '../api';
import type { Track } from '../types';

// Module-level tray state so it can be accessed from anywhere
let _ctTracks: Track[] = [];
let _ctListeners: Array<() => void> = [];

function notifyCtListeners() {
  _ctListeners.forEach(fn => fn());
}

export function ctToggleTrack(track: Track) {
  const idx = _ctTracks.findIndex(t => t.track_key === track.track_key);
  if (idx >= 0) {
    _ctTracks = _ctTracks.filter((_, i) => i !== idx);
  } else {
    _ctTracks = [..._ctTracks, track];
  }
  notifyCtListeners();
}

export function ctIsInTray(trackKey: string): boolean {
  return _ctTracks.some(t => t.track_key === trackKey);
}

// ── Collection Tray ─────────────────────────────────────────────────────────

export function CollectionTray() {
  const { authToken, setLastSavedPlaylists } = useStore();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const trayRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);

  // Subscribe to module-level tray state
  useEffect(() => {
    const listener = () => setTracks([..._ctTracks]);
    _ctListeners.push(listener);
    return () => {
      _ctListeners = _ctListeners.filter(fn => fn !== listener);
    };
  }, []);

  function removeTrack(trackKey: string) {
    _ctTracks = _ctTracks.filter(t => t.track_key !== trackKey);
    notifyCtListeners();
  }

  async function handleSave() {
    if (tracks.length === 0 || !authToken) return;
    setSaving(true);
    const playlistName = name.trim() || '나의 컬렉션';
    try {
      const data = await createPlaylist(playlistName, tracks.map(t => t.track_key), authToken);
      setSaved(true);
      setLastSavedPlaylists([]);
      setTimeout(() => {
        _ctTracks = [];
        notifyCtListeners();
        setName('');
        setSaved(false);
      }, 1200);
      void data;
    } catch {
      /* noop */
    }
    setSaving(false);
  }

  if (tracks.length === 0 && !collapsed) return null;

  const pillCovers = tracks.slice(-3);

  return (
    <>
      {/* Collapsed pill */}
      {collapsed && (
        <button
          ref={pillRef}
          className={`ct-pill${collapsed ? '' : ' hidden'}`}
          onClick={() => setCollapsed(false)}
        >
          <div className="ct-pill-covers">
            {pillCovers.map(t => (
              <div key={t.track_key} className="ct-pill-cover">
                {t.cover_image_url && <img src={t.cover_image_url} alt="" />}
              </div>
            ))}
          </div>
          <svg className="ct-pill-plus" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
        </button>
      )}

      {/* Expanded tray */}
      {!collapsed && (
        <div ref={trayRef} id="ctTray">
          <div className="ct-top-bar" onClick={() => setCollapsed(true)}>
            <input
              className="ct-name-input"
              type="text"
              placeholder="컬렉션 이름..."
              maxLength={40}
              value={name}
              onChange={e => setName(e.target.value)}
              onClick={e => e.stopPropagation()}
            />
            <div className="ct-drag-bar" aria-label="트레이 접기">
              <span className="ct-drag-handle" />
            </div>
          </div>
          <div className="ct-body">
            <div className="ct-left">
              <div className="ct-covers" id="ctCovers">
                {tracks.map(t => (
                  <div key={t.track_key} className="ct-cover-item">
                    {t.cover_image_url
                      ? <img src={t.cover_image_url} alt="" />
                      : <div className="ct-cover-placeholder" />
                    }
                    <button
                      className="ct-remove"
                      onClick={e => { e.stopPropagation(); removeTrack(t.track_key); }}
                    >✕</button>
                  </div>
                ))}
              </div>
            </div>
            <span className="ct-count-label">{tracks.length} tracks</span>
            <button
              className="ct-create-btn"
              onClick={handleSave}
              disabled={tracks.length === 0 || saving || saved}
            >
              {saved ? 'Saved ♥' : saving ? 'Saving...' : 'Create Collection →'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// ── Floating Playlist Builder ──────────────────────────────────────────────

interface FpbState {
  open: boolean;
  tracks: Track[];
}

let _fpb: FpbState = { open: false, tracks: [] };
let _fpbListeners: Array<() => void> = [];

function notifyFpbListeners() {
  _fpbListeners.forEach(fn => fn());
}

export function fpbOpen() {
  _fpb = { ..._fpb, open: true };
  notifyFpbListeners();
}

export function fpbClose() {
  _fpb = { open: false, tracks: [] };
  notifyFpbListeners();
}

export function fpbToggleTrack(track: Track) {
  const existing = _fpb.tracks.find(t => t.track_key === track.track_key);
  if (existing) {
    _fpb = { ..._fpb, tracks: _fpb.tracks.filter(t => t.track_key !== track.track_key) };
  } else {
    _fpb = { ..._fpb, tracks: [..._fpb.tracks, track] };
  }
  notifyFpbListeners();
}

export function fpbIsOpen(): boolean {
  return _fpb.open;
}

export function fpbIsInBuilder(trackKey: string): boolean {
  return _fpb.tracks.some(t => t.track_key === trackKey);
}

export function FloatingPlaylistBuilder() {
  const { authToken, setLastSavedPlaylists } = useStore();
  const [fpb, setFpb] = useState<FpbState>({ open: false, tracks: [] });
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const listener = () => setFpb({ ..._fpb });
    _fpbListeners.push(listener);
    return () => {
      _fpbListeners = _fpbListeners.filter(fn => fn !== listener);
    };
  }, []);

  if (!fpb.open) return null;

  async function handleSave() {
    if (fpb.tracks.length === 0 || !authToken) return;
    setSaving(true);
    const name = title.trim() || '내 플레이리스트';
    try {
      await createPlaylist(name, fpb.tracks.map(t => t.track_key), authToken);
      setLastSavedPlaylists([]);
      setTimeout(() => fpbClose(), 1200);
    } catch {
      /* noop */
    }
    setSaving(false);
  }

  return (
    <div className="fpb-widget" id="fpbWidget">
      <div className="fpb-header">
        <span className="fpb-header-title">플레이리스트에 저장</span>
        <button className="fpb-close-btn" onClick={() => fpbClose()}>✕</button>
      </div>
      <input
        className="fpb-title-input"
        placeholder="플레이리스트 제목"
        value={title}
        onChange={e => setTitle(e.target.value)}
      />
      <div className="fpb-tracks">
        {fpb.tracks.length === 0 ? (
          <div className="fpb-empty">카드의 + 버튼으로 추가하세요</div>
        ) : (
          <div className="fpb-cover-grid">
            {fpb.tracks.map(t => (
              <div key={t.track_key} className="fpb-cover-item">
                {t.cover_image_url
                  ? <img src={t.cover_image_url} alt="" />
                  : <div className="fpb-cover-placeholder" />
                }
                <div className="fpb-cover-gradient" />
                <div className="fpb-cover-info">
                  <div className="fpb-cover-title">{t.title || t.track || ''}</div>
                  <div className="fpb-cover-artist">{t.artist || ''}</div>
                </div>
                <button
                  className="fpb-cover-remove"
                  onClick={() => fpbToggleTrack(t)}
                >✕</button>
              </div>
            ))}
          </div>
        )}
      </div>
      <button
        className="fpb-save-btn"
        onClick={handleSave}
        disabled={fpb.tracks.length === 0 || saving}
      >
        {saving ? '저장 중...' : '저장'}
      </button>
    </div>
  );
}

// ── FPB Toggle Button ──────────────────────────────────────────────────────

export function FpbToggleButton() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const listener = () => setOpen(_fpb.open);
    _fpbListeners.push(listener);
    return () => {
      _fpbListeners = _fpbListeners.filter(fn => fn !== listener);
    };
  }, []);

  return (
    <button
      className={`fpb-toggle-btn${open ? ' active' : ''}`}
      onClick={() => open ? fpbClose() : fpbOpen()}
      title="플레이리스트 빌더"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <line x1="12" y1="5" x2="12" y2="19"/>
        <line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
      <span>빌더</span>
    </button>
  );
}
