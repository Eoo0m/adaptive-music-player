import { useCallback } from 'react';
import { useStore } from '../../store';
import { fetchNextTrack, logAction } from '../../api';
import type { Track } from '../../types';

export function useMusicKit() {
  const {
    authToken,
    musicKit,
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
      const mk = musicKit;
      if (!mk?.isAuthorized || !track.apple_music_id) {
        const title = track.title || track.track || track.track_name || '';
        const artist = track.artist || '';
        window.open(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(title + ' ' + artist)}`,
          '_blank'
        );
        return;
      }
      mk.pause();
      updateWidget(track, false);
      try {
        await mk.setQueue({ songs: [track.apple_music_id], startPlaying: true });
      } catch (e: unknown) {
        const msg = String(e);
        if (!msg.includes('CONTENT_RESTRICTED') && !msg.includes('NOT_FOUND')) {
          console.error('Apple Music playback failed:', e);
        }
      }
    },
    [musicKit, updateWidget]
  );

  const togglePlayPause = useCallback(() => {
    const mk = musicKit;
    if (!mk?.isAuthorized || !playerCurrentTrack) return;
    if (playerIsPlaying) {
      logAction('pause', { selected_track_key: playerCurrentTrack.track_key }, authToken);
      mk.pause();
    } else {
      mk.play();
    }
  }, [musicKit, playerIsPlaying, playerCurrentTrack, authToken]);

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

    if (!lastMapData) return;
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
    if (!playerCurrentTrack || !lastMapData) return;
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

  return {
    play,
    togglePlayPause,
    nextSimilar,
    dynamicNext,
    prefetch,
    currentTrack: playerCurrentTrack,
    isPlaying: playerIsPlaying,
  };
}
