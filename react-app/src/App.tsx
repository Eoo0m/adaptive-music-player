import { useEffect, useState } from 'react';
import { useStore } from './store';
import { useAuth } from './hooks/useAuth';
import { useMusicKit } from './hooks/useMusicKit';
import { fetchFavorites, fetchMyPlaylists, fetchLatestMap } from './api';
import { CaroLogo } from './components/CaroLogo';
import { PlayerWidget } from './components/PlayerWidget';
import { MusicMap } from './components/MusicMap';
import { CollectionTray } from './components/CollectionTray';
import { GlobalModals } from './components/GlobalModals';
import { SearchTab } from './pages/SearchTab';
import { FavoritesTab } from './pages/FavoritesTab';
import type { TabId, Track } from './types';
import { InitialBuilder } from './components/InitialBuilder';
import { MIN_SAVES } from './components/initialCandidates';

const API_BASE = 'https://api.caromusic.kr';

// ── Icons ──────────────────────────────────────────────────────────────────────

const icons = {
  search: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  favorites: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>,
  map: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>,
  settings: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
};

// ── Login Screen ───────────────────────────────────────────────────────────────

function LoginScreen({ onGuest }: { onGuest: () => void }) {
  return (
    <div className="login-screen">
      <CaroLogo size={100} className="login-logo" />
      <h1 className="login-title">Caro</h1>
      <button
        className="login-button login-button-apple"
        onClick={() => { window.location.href = `${API_BASE}/auth/apple/login`; }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18">
          <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" fill="#000"/>
        </svg>
        Apple로 로그인
      </button>
      <button
        className="login-button login-button-google"
        onClick={() => { window.location.href = `${API_BASE}/auth/google/login`; }}
      >
        Google로 로그인
      </button>
      <button className="login-button login-button-guest" onClick={onGuest}>
        로그인 없이 이용하기
      </button>
    </div>
  );
}

// ── Sidebar ────────────────────────────────────────────────────────────────────

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'search', label: '검색' },
  { id: 'favorites', label: '찜' },
  { id: 'map', label: '지도' },
];

function Sidebar({ currentTab, onTabChange }: { currentTab: TabId; onTabChange: (t: TabId) => void }) {
  const { playerIsPlaying, authToken } = useStore();
  const { mkInstance } = useMusicKit();
  const [appleLinked, setAppleLinked] = useState(
    () => !!(mkInstance?.isAuthorized) || localStorage.getItem('apple_music_linked') === '1'
  );

  useEffect(() => {
    if (mkInstance?.isAuthorized) setAppleLinked(true);
  }, [mkInstance]);

  async function handleAppleLink() {
    if (!authToken) { alert('로그인 후 이용할 수 있습니다.'); return; }
    if (appleLinked) return;
    try {
      const res = await fetch(`${API_BASE}/auth/apple-music/token`);
      if (!res.ok) return;
      const { token } = await res.json();
      await window.MusicKit.configure({ developerToken: token, app: { name: 'Caro', build: '1.0' } });
      const mk = window.MusicKit.getInstance();
      if (!mk.isAuthorized) await mk.authorize();
      if (mk.isAuthorized) { setAppleLinked(true); localStorage.setItem('apple_music_linked', '1'); }
    } catch (e) { console.warn('Apple Music link failed:', e); }
  }

  function handleTab(id: TabId) {
    if ((id === 'favorites' || id === 'map') && !authToken) {
      alert('로그인 후 이용할 수 있습니다.');
      return;
    }
    if (id === 'search' && currentTab === 'search') {
      window.dispatchEvent(new CustomEvent('caro:resetSearch'));
      return;
    }
    onTabChange(id);
  }

  return (
    <aside className="sidebar" id="sideBar">
      <button className="sidebar-logo" onClick={() => { if (currentTab === 'search') window.dispatchEvent(new CustomEvent('caro:resetSearch')); else handleTab('search'); }} title="Caro">
        <CaroLogo size={36} playing={playerIsPlaying} id="sidebarLogoSvg" />
      </button>
      <div className="sidebar-divider" />
      <nav className="sidebar-nav" id="sideTab">
        {TABS.map(tab => (
          <button
            key={tab.id}
            className={`side-tab-btn${currentTab === tab.id ? ' active' : ''}`}
            id={`tab${tab.id.charAt(0).toUpperCase() + tab.id.slice(1)}`}
            onClick={() => handleTab(tab.id)}
            title={tab.label}
          >
            {icons[tab.id]}
          </button>
        ))}
      </nav>
      <div className="sidebar-divider" style={{ marginTop: 'auto' }} />
      <button className={`apple-music-btn${appleLinked ? ' linked' : ''}`} id="appleMusicBtn" onClick={handleAppleLink} title="Apple Music 연동">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
          <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
        </svg>
        <span id="appleMusicBtnLabel">{appleLinked ? '연결됨' : '연결'}</span>
      </button>
      <button className="side-tab-btn" id="tabSettings" onClick={() => handleTab('settings')} title="설정">
        {icons.settings}
      </button>
    </aside>
  );
}

// ── Settings Tab ───────────────────────────────────────────────────────────────

function SettingsTab() {
  const { currentUser, playMode, setPlayMode } = useStore();
  const { logout } = useAuth();
  const { mkInstance } = useMusicKit();
  const [appleLinked, setAppleLinked] = useState(
    () => !!(mkInstance?.isAuthorized) || localStorage.getItem('apple_music_linked') === '1'
  );

  useEffect(() => {
    if (mkInstance?.isAuthorized) setAppleLinked(true);
  }, [mkInstance]);

  async function handleSetMode(mode: 'youtube' | 'spotify' | 'apple') {
    if (mode === 'apple' && !appleLinked) {
      try {
        const res = await fetch(`${API_BASE}/auth/apple-music/token`);
        if (!res.ok) return;
        const { token } = await res.json();
        await window.MusicKit.configure({ developerToken: token, app: { name: 'Caro', build: '1.0' } });
        const mk = window.MusicKit.getInstance();
        if (!mk.isAuthorized) await mk.authorize();
        if (mk.isAuthorized) {
          setAppleLinked(true);
          localStorage.setItem('apple_music_linked', '1');
          setPlayMode('apple');
        }
      } catch (e) { console.warn('Apple Music link failed:', e); }
      return;
    }
    setPlayMode(mode);
  }

  return (
    <div className="settings-view" id="settingsView">
      <div className="settings-profile-card" id="settingsProfileCard">
        <img className="settings-profile-img" id="settingsProfileImg" src={currentUser?.profile_image_url || ''} alt="" />
        <div className="settings-profile-info">
          <span className="settings-profile-name" id="settingsProfileName">{currentUser?.display_name || ''}</span>
          <span className="settings-profile-email" id="settingsProfileEmail">{currentUser?.email || ''}</span>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-section-title">재생 방식</div>
        <div className="settings-play-mode-group" id="playModeGroup">
          <button className={`settings-play-mode-btn${playMode === 'youtube' ? ' active' : ''}`} onClick={() => handleSetMode('youtube')}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.7 15.5V8.5l6.3 3.5-6.3 3.5z"/></svg>
            YouTube
          </button>
          <button className={`settings-play-mode-btn${playMode === 'spotify' ? ' active' : ''}`} onClick={() => handleSetMode('spotify')}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.28c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-.99-.18-1.11-.66-.12-.48.18-.99.66-1.11 4.38-1.32 9.78-.66 13.5 1.62.36.24.54.78.15 1.23zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.78-.18-.6.18-1.2.78-1.38 4.26-1.26 11.28-1.02 15.72 1.56.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3v.06z"/></svg>
            Spotify
          </button>
          <button className={`settings-play-mode-btn${playMode === 'apple' ? ' active' : ''}${!appleLinked ? ' disabled' : ''}`} onClick={() => handleSetMode('apple')}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>
            Apple Music
            <span className="settings-play-mode-apple-hint">{!appleLinked ? '(연동 필요)' : ''}</span>
          </button>
        </div>
      </div>
      <button className="settings-logout-btn" onClick={logout}>로그아웃</button>
    </div>
  );
}


// ── App ────────────────────────────────────────────────────────────────────────

export default function App() {
  const { authToken, guestMode, setGuestMode, setLastFavorites } = useStore();
  useAuth();
  function startGuest() {
    let tracks: Track[] = [];
    try {
      const data = JSON.parse(sessionStorage.getItem('caro:guestFavorites') || '[]');
      if (Array.isArray(data)) tracks = data.filter(t => t?.track_key);
    } catch { /* 새 게스트 세션 */ }
    setLastFavorites(tracks);
    setGuestMode(true);
  }
  if (!authToken && !guestMode) return <LoginScreen onGuest={startGuest} />;
  return <Session key={authToken || 'guest'} />;
}

function Session() {
  const { authToken, currentTab, setCurrentTab, setLastFavorites, setLastSavedPlaylists, setLastMapData } = useStore();
  const [stage, setStage] = useState<'loading' | 'builder' | 'home' | 'error'>(authToken ? 'loading' : 'builder');
  const [attempt, setAttempt] = useState(0);
  const [initialTracks, setInitialTracks] = useState<Track[]>([]);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    fetchFavorites(authToken).then(({ favorites }) => {
      if (!active) return;
      setLastFavorites(favorites);
      setStage(favorites.length <= MIN_SAVES ? 'builder' : 'home');
    }).catch(() => { if (active) setStage('error'); });
    fetchMyPlaylists(authToken)
      .then(data => { if (active) setLastSavedPlaylists(data.playlists || []); })
      .catch(() => {});
    fetchLatestMap(authToken)
      .then(({ map }) => {
        if (active && map?.map_data?.length) setLastMapData({ tracks: map.map_data });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [authToken, attempt, setLastFavorites, setLastSavedPlaylists, setLastMapData]);

  if (stage === 'loading') return <div className="search-loading-dots"><span/><span/><span/></div>;
  if (stage === 'error') return (
    <button className="recent-search-chip" onClick={() => {
      setStage('loading'); setAttempt(n => n + 1);
    }}>저장한 곡 다시 불러오기</button>
  );
  if (stage === 'builder') return (
    <InitialBuilder onComplete={tracks => {
      setInitialTracks(tracks);
      setCurrentTab('search');
      setStage('home');
    }} />
  );

  return (
    <>
      <Sidebar currentTab={currentTab} onTabChange={setCurrentTab} />
      <SearchTab hidden={currentTab !== 'search'} initialTracks={initialTracks} />
      {currentTab === 'favorites' && <FavoritesTab />}
      {currentTab === 'map' && <MusicMap />}
      {currentTab === 'settings' && <SettingsTab />}
      <PlayerWidget />
      <CollectionTray />
      <GlobalModals />
    </>
  );
}
