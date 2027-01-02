import { useCallback, useEffect, useRef } from 'react';
import { useStore } from '../../store';
import { fetchAppleMusicToken, fetchNextTrack, logAction } from '../../api';
import type { Track } from '../../types';

declare global {
  interface Window {
    MusicKit: {
      configure(config: { developerToken: string; app: { name: string; build: string } }): void;
      getInstance(): MusicKitInstance;
    };
  }
}

interface MusicKitInstance {
  isAuthorized: boolean;
  currentPlaybackDuration: number;
  authorize(): Promise<void>;
  setQueue(opts: { songs: string[]; startPlaying?: boolean }): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  addEventListener(event: string, handler: (e: { state: number }) => void): void;
  removeEventListener(event: string, handler: (e: { state: number }) => void): void;
}

let _mkInstance: MusicKitInstance | null = null;

async function getMusicKit(): Promise<MusicKitInstance | null> {
  if (_mkInstance) return _mkInstance;
  if (!window.MusicKit) return null;
  try {
    const res = await fetchAppleMusicToken();
    await window.MusicKit.configure({
      developerToken: res.token,
      app: { name: 'Caro', build: '1.0' },
    });
    _mkInstance = window.MusicKit.getInstance();
    if (!_mkInstance.isAuthorized) {
      try { await _mkInstance.authorize(); } catch { /* noop */ }
    }
    return _mkInstance;
  } catch (e) {
    console.warn('MusicKit init failed:', e);
    return null;
  }
}

export function useMusicKit() {
  const {
    authToken,
    playerCurrentTrack,
    playerIsPlaying,
    setPlayerCurrentTrack,
    setPlayerIsPlaying,
    lastMapData,
    currentTab,
    prefetchCache,
    setPrefetchCache,
    deletePrefetchCache,
    currentPlaylistQueue,
    currentPlaylistIndex,
    setCurrentPlaylistQueue,
  } = useStore();

  const mkRef = useRef<MusicKitInstance | null>(_mkInstance);

  const prefetch = useCallback(
    (trackKey: string) => {
      if (!lastMapData || !trackKey) return;
      const candidateKeys = lastMapData.tracks
        .filter(t => t.track_key !== trackKey)
        .map(t => t.track_key);
      const body = { trackKey, candidateKeys };
      for (const ep of ['next-track', 'dynamic-next'] as const) {
        const cacheKey = `${ep}:${trackKey}`;
        if (!prefetchCache[cacheKey]) {
          setPrefetchCache(
            cacheKey,
            fetchNextTrack(ep, trackKey, candidateKeys, authToken).catch(() => null)
          );
        }
      }
      void body;
    },
    [lastMapData, authToken, prefetchCache, setPrefetchCache]
  );

  const updateWidget = useCallback(
    (track: Track, isPlaying: boolean) => {
      const isNew = !playerCurrentTrack || playerCurrentTrack.track_key !== track.track_key;
      setPlayerCurrentTrack(track);
      setPlayerIsPlaying(isPlaying);
      if (isNew && isPlaying) prefetch(track.track_key);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title || '',
          artist: track.artist || '',
          artwork: track.cover_image_url
            ? [{ src: track.cover_image_url, sizes: '512x512', type: 'image/jpeg' }]
            : [],
        });
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      }
    },
    [playerCurrentTrack, setPlayerCurrentTrack, setPlayerIsPlaying, prefetch]
  );

  const play = useCallback(
    async (track: Track) => {
      let mk = mkRef.current ?? (await getMusicKit());
      mkRef.current = mk;
      if (!mk) {
        // YouTube fallback
        const title = track.title || track.track || '';
        const artist = track.artist || '';
        window.open(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(title + ' ' + artist)}`,
          '_blank'
        );
        return;
      }
      if (!mk.isAuthorized) {
        try { await mk.authorize(); } catch { /* noop */ }
      }
      if (!mk.isAuthorized) {
        console.warn('MusicKit not authorized after authorize()');
        return;
      }
      mk.pause();
      updateWidget(track, false);
      if (track.apple_music_id) {
        try {
          await mk.setQueue({ songs: [track.apple_music_id], startPlaying: true });
        } catch (e: unknown) {
          const msg = String(e);
          if (!msg.includes('CONTENT_RESTRICTED') && !msg.includes('NOT_FOUND')) {
            console.error('Apple Music playback failed:', e);
          }
        }
      } else {
        const title = track.title || track.track || '';
        const artist = track.artist || '';
        window.open(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(title + ' ' + artist)}`,
          '_blank'
        );
      }
    },
    [updateWidget]
  );

  const togglePlayPause = useCallback(() => {
    const mk = mkRef.current;
    if (!mk || !playerCurrentTrack) return;
    if (playerIsPlaying) {
      logAction('pause', { selected_track_key: playerCurrentTrack.track_key }, authToken);
      mk.pause();
    } else {
      mk.play();
    }
  }, [playerIsPlaying, playerCurrentTrack, authToken]);

  const nextSimilar = useCallback(async () => {
    if (!playerCurrentTrack) return;

    // playlist queue
    if (currentPlaylistQueue && currentPlaylistIndex >= 0) {
      const nextIdx = currentPlaylistIndex + 1;
      if (nextIdx < currentPlaylistQueue.length) {
        setCurrentPlaylistQueue(currentPlaylistQueue, nextIdx);
        play(currentPlaylistQueue[nextIdx]);
      }
      return;
    }

    if (currentTab !== 'map' || !lastMapData) return;
    logAction('next_similar', { selected_track_key: playerCurrentTrack.track_key }, authToken);
    const cacheKey = `next-track:${playerCurrentTrack.track_key}`;
    const cached = prefetchCache[cacheKey];
    deletePrefetchCache(cacheKey);
    const candidateKeys = lastMapData.tracks
      .filter(t => t.track_key !== playerCurrentTrack.track_key)
      .map(t => t.track_key);
    const data = cached
      ? await cached
      : await fetchNextTrack('next-track', playerCurrentTrack.track_key, candidateKeys, authToken).catch(() => null);
    const tracks = data?.tracks || [];
    if (!tracks.length) return;
    let idx = 0;
    function tryNext() {
      if (idx >= tracks.length) return;
      const t = tracks[idx++];
      play(t).catch(() => tryNext());
    }
    tryNext();
  }, [playerCurrentTrack, currentTab, lastMapData, authToken, prefetchCache, deletePrefetchCache, play, currentPlaylistQueue, currentPlaylistIndex, setCurrentPlaylistQueue]);

  const dynamicNext = useCallback(async () => {
    if (!playerCurrentTrack || currentTab !== 'map' || !lastMapData) return;
    logAction('next_dynamic', { selected_track_key: playerCurrentTrack.track_key }, authToken);
    const cacheKey = `dynamic-next:${playerCurrentTrack.track_key}`;
    const cached = prefetchCache[cacheKey];
    deletePrefetchCache(cacheKey);
    const candidateKeys = lastMapData.tracks
      .filter(t => t.track_key !== playerCurrentTrack.track_key)
      .map(t => t.track_key);
    const data = cached
      ? await cached
      : await fetchNextTrack('dynamic-next', playerCurrentTrack.track_key, candidateKeys, authToken).catch(() => null);
    const tracks = data?.tracks || [];
    if (!tracks.length) return;
    play(tracks[0]);
  }, [playerCurrentTrack, currentTab, lastMapData, authToken, prefetchCache, deletePrefetchCache, play]);

  // Listen to playback state changes
  useEffect(() => {
    getMusicKit().then(mk => {
      if (!mk) return;
      mkRef.current = mk;
      const handler = ({ state }: { state: number }) => {
        setPlayerIsPlaying(state === 2);
        if (state === 5) nextSimilar(); // playback ended
      };
      mk.addEventListener('playbackStateDidChange', handler);
      return () => mk.removeEventListener('playbackStateDidChange', handler);
    });
  }, [setPlayerIsPlaying, nextSimilar]);

  return {
    play,
    togglePlayPause,
    nextSimilar,
    dynamicNext,
    prefetch,
    currentTrack: playerCurrentTrack,
    isPlaying: playerIsPlaying,
    mkInstance: mkRef.current,
  };
}
