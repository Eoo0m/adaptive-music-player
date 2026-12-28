import { useEffect } from 'react';
import { useStore } from './store';
import { useAuth } from './hooks/useAuth';
import { useMusicKit } from './hooks/useMusicKit';
import { fetchFavorites, fetchMyPlaylists, fetchLatestMap } from './api';
import { CaroLogo } from './components/CaroLogo';
import { PlayerWidget } from './components/PlayerWidget';
import { MusicMap } from './components/MusicMap';
import { CollectionTray, FloatingPlaylistBuilder } from './components/CollectionTray';
import { SearchTab } from './pages/SearchTab';
import { FavoritesTab } from './pages/FavoritesTab';
import type { TabId } from './types';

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

  function handleTab(id: TabId) {
    if ((id === 'favorites' || id === 'map') && !authToken) {
      alert('로그인 후 이용할 수 있습니다.');
      return;
    }
    onTabChange(id);
  }

  return (
    <aside className="sidebar" id="sideBar">
      <button className="sidebar-logo" onClick={() => handleTab('search')} title="Caro">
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
            <span className="side-tab-label">{tab.label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-divider" style={{ marginTop: 'auto' }} />
      <button className="side-tab-btn" id="tabSettings" onClick={() => handleTab('settings')} title="설정">
        {icons.settings}
      </button>
    </aside>
  );
}

// ── Settings Tab ───────────────────────────────────────────────────────────────

function SettingsTab() {
  const { currentUser } = useStore();
  const { logout } = useAuth();

  return (
    <div className="settings-view" id="settingsView">
      <div className="settings-profile-card" id="settingsProfileCard">
        <img className="settings-profile-img" id="settingsProfileImg" src={currentUser?.profile_image_url || ''} alt="" />
        <div className="settings-profile-info">
          <span className="settings-profile-name" id="settingsProfileName">{currentUser?.display_name || ''}</span>
          <span className="settings-profile-email" id="settingsProfileEmail">{currentUser?.email || ''}</span>
        </div>
      </div>
      <button className="settings-logout-btn" onClick={logout}>로그아웃</button>
    </div>
  );
}

// ── Global event handler for canvas play events ────────────────────────────────

function GlobalEventHandler() {
  const { play } = useMusicKit();
  useEffect(() => {
    const handler = (e: Event) => {
      play((e as CustomEvent).detail);
    };
    window.addEventListener('caro:playTrack', handler);
    return () => window.removeEventListener('caro:playTrack', handler);
  }, [play]);
  return null;
}

// ── App ────────────────────────────────────────────────────────────────────────

export default function App() {
  const { authToken, currentTab, setCurrentTab, guestMode, setGuestMode, setLastFavorites, setLastSavedPlaylists, setLastMapData } = useStore();
  useAuth();

  useEffect(() => {
    if (!authToken) return;
    // Prefetch favorites and playlists
    fetchFavorites(authToken)
      .then(data => setLastFavorites(data.favorites || []))
      .catch(() => {});
    fetchMyPlaylists(authToken)
      .then(data => setLastSavedPlaylists(data.playlists || []))
      .catch(() => {});
    // Prefetch latest map for search home grid
    fetchLatestMap(authToken)
      .then(({ map }) => {
        if (map?.map_data?.length) {
          setLastMapData({ tracks: map.map_data });
        }
      })
      .catch(() => {});
  }, [authToken, setLastFavorites, setLastSavedPlaylists, setLastMapData]);

  const isLoggedIn = !!(authToken || guestMode);

  if (!isLoggedIn) {
    return <LoginScreen onGuest={() => setGuestMode(true)} />;
  }

  return (
    <>
      <GlobalEventHandler />
      <Sidebar currentTab={currentTab} onTabChange={setCurrentTab} />
      <SearchTab hidden={currentTab !== 'search'} />
      {currentTab === 'favorites' && <FavoritesTab />}
      {currentTab === 'map' && <MusicMap />}
      {currentTab === 'settings' && <SettingsTab />}
      <PlayerWidget />
      <CollectionTray />
      <FloatingPlaylistBuilder />
    </>
  );
}
