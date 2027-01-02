import { create } from 'zustand';

export const API_BASE = 'https://api.caromusic.kr';

function generateSessionId() {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

export const useStore = create((set, get) => ({
    // Auth
    authToken: localStorage.getItem('auth_token'),
    currentUser: null,

    // UI
    currentTab: 'search',
    sessionId: generateSessionId(),

    // Map
    lastMapData: null,

    // Favorites
    lastFavorites: [],

    // Player
    playerCurrentTrack: null,
    playerIsPlaying: false,
    playerPlayStartTime: null,
    playerCurrentDuration: null,
    playerExpanded: false,

    // Playlist queue
    currentPlaylistQueue: null,
    currentPlaylistIndex: -1,

    // Actions
    setAuthToken: (token) => {
        if (token) localStorage.setItem('auth_token', token);
        else { localStorage.removeItem('auth_token'); localStorage.removeItem('login_type'); }
        set({ authToken: token });
    },
    setCurrentUser: (user) => set({ currentUser: user }),
    setCurrentTab: (tab) => set({ currentTab: tab }),
    setLastMapData: (data) => { window.lastMapData = data; set({ lastMapData: data }); },
    setLastFavorites: (favs) => set({ lastFavorites: favs }),
    setPlayerCurrentTrack: (track) => set({ playerCurrentTrack: track }),
    setPlayerIsPlaying: (v) => set({ playerIsPlaying: v }),
    setPlayerExpanded: (v) => set({ playerExpanded: v }),
    setCurrentPlaylistQueue: (queue, index = 0) => set({ currentPlaylistQueue: queue, currentPlaylistIndex: index }),
}));
