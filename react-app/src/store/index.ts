import { create } from 'zustand';
import type { MusicKitInstance } from '../features/player/useAppleMusicLink';
import type { Track, User, MapData, Playlist, TabId, PlayMode } from '../types';

interface AppState {
  // ── Auth ──────────────────────────────────────────────────────────────────
  authToken: string | null;
  currentUser: User | null;
  guestMode: boolean;
  setAuthToken: (token: string | null) => void;
  setCurrentUser: (user: User | null) => void;
  setGuestMode: (v: boolean) => void;

  // ── Tab ───────────────────────────────────────────────────────────────────
  currentTab: TabId;
  setCurrentTab: (tab: TabId) => void;

  // ── Player ────────────────────────────────────────────────────────────────
  musicKit: MusicKitInstance | null;
  setMusicKit: (instance: MusicKitInstance | null) => void;
  playerCurrentTrack: Track | null;
  playerIsPlaying: boolean;
  playMode: PlayMode;
  currentPlaylistQueue: Track[] | null;
  currentPlaylistIndex: number;
  setPlayerCurrentTrack: (track: Track | null) => void;
  setPlayerIsPlaying: (v: boolean) => void;
  setPlayMode: (mode: PlayMode) => void;
  setCurrentPlaylistQueue: (tracks: Track[] | null, index?: number) => void;

  // ── Favorites ─────────────────────────────────────────────────────────────
  lastFavorites: Track[];
  lastSavedPlaylists: Playlist[];
  recentTracks: Track[];
  favoritesFetchedAt: number;
  setLastFavorites: (tracks: Track[]) => void;
  setLastSavedPlaylists: (playlists: Playlist[]) => void;
  setRecentTracks: (tracks: Track[]) => void;
  setFavoritesFetchedAt: (t: number) => void;
  toggleFavoriteOptimistic: (track: Track) => void;

  // ── Map ───────────────────────────────────────────────────────────────────
  lastMapData: MapData | null;
  mapIntroShown: boolean;
  setLastMapData: (data: MapData | null) => void;
  setMapIntroShown: (v: boolean) => void;

  // ── Prefetch cache (next-track / dynamic-next) ────────────────────────────
  prefetchCache: Record<string, Promise<{ tracks: Track[] } | null>>;
  setPrefetchCache: (key: string, promise: Promise<{ tracks: Track[] } | null>) => void;
  deletePrefetchCache: (key: string) => void;
}

const stored = localStorage.getItem('auth_token');

export const useStore = create<AppState>((set, get) => ({
  // ── Auth ──────────────────────────────────────────────────────────────────
  authToken: stored || null,
  currentUser: null,
  guestMode: false,
  setAuthToken: (token) => {
    if (token) localStorage.setItem('auth_token', token);
    else localStorage.removeItem('auth_token');
    set({ authToken: token, musicKit: null });
  },
  setCurrentUser: (user) => set({ currentUser: user }),
  setGuestMode: (v) => set({ guestMode: v }),

  // ── Tab ───────────────────────────────────────────────────────────────────
  currentTab: 'search',
  setCurrentTab: (tab) => set({ currentTab: tab }),

  // ── Player ────────────────────────────────────────────────────────────────
  musicKit: null,
  setMusicKit: (musicKit) => set({ musicKit }),
  playerCurrentTrack: null,
  playerIsPlaying: false,
  playMode: 'apple',
  currentPlaylistQueue: null,
  currentPlaylistIndex: -1,
  setPlayerCurrentTrack: (track) => set({ playerCurrentTrack: track }),
  setPlayerIsPlaying: (v) => set({ playerIsPlaying: v }),
  setPlayMode: (mode) => set({ playMode: mode }),
  setCurrentPlaylistQueue: (tracks, index = 0) =>
    set({ currentPlaylistQueue: tracks, currentPlaylistIndex: index }),

  // ── Favorites ─────────────────────────────────────────────────────────────
  lastFavorites: [],
  lastSavedPlaylists: [],
  recentTracks: [],
  favoritesFetchedAt: 0,
  setLastFavorites: (tracks) => set({ lastFavorites: tracks }),
  setLastSavedPlaylists: (playlists) => set({ lastSavedPlaylists: playlists }),
  setRecentTracks: (tracks) => set({ recentTracks: tracks }),
  setFavoritesFetchedAt: (t) => set({ favoritesFetchedAt: t }),
  toggleFavoriteOptimistic: (track) => {
    const { lastFavorites } = get();
    const existing = lastFavorites.find(f => f.track_key === track.track_key);
    if (existing) {
      set({ lastFavorites: lastFavorites.filter(f => f.track_key !== track.track_key) });
    } else {
      set({ lastFavorites: [track, ...lastFavorites] });
    }
  },

  // ── Map ───────────────────────────────────────────────────────────────────
  lastMapData: null,
  mapIntroShown: false,
  setLastMapData: (data) => set({ lastMapData: data }),
  setMapIntroShown: (v) => set({ mapIntroShown: v }),

  // ── Prefetch cache ────────────────────────────────────────────────────────
  prefetchCache: {},
  setPrefetchCache: (key, promise) =>
    set(s => ({ prefetchCache: { ...s.prefetchCache, [key]: promise } })),
  deletePrefetchCache: (key) =>
    set(s => {
      const c = { ...s.prefetchCache };
      delete c[key];
      return { prefetchCache: c };
    }),
}));
