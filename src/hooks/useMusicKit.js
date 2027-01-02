import { useRef, useCallback } from 'react';
import { useStore } from '../store';
import { fetchAppleMusicToken, fetchNextTrack, logAction } from '../api';

// MusicKit 인스턴스는 싱글톤 — React 외부에서 관리
let _musicKitInstance = null;
export function getMusicKitInstance() { return _musicKitInstance; }

export function useMusicKit() {
    const { setPlayerIsPlaying, setPlayerCurrentTrack, playerCurrentTrack } = useStore();
    const initPromiseRef = useRef(null);

    const init = useCallback(async () => {
        if (_musicKitInstance) return _musicKitInstance;
        if (initPromiseRef.current) return initPromiseRef.current;

        initPromiseRef.current = (async () => {
            if (!window.MusicKit) {
                await new Promise((resolve) =>
                    document.addEventListener('musickitloaded', resolve, { once: true })
                );
            }
            const { token } = await fetchAppleMusicToken();
            await MusicKit.configure({ developerToken: token, app: { name: 'Caro', build: '1.0' } });
            _musicKitInstance = MusicKit.getInstance();

            if (!_musicKitInstance.isAuthorized) {
                await _musicKitInstance.authorize();
            }

            _musicKitInstance.addEventListener('playbackStateDidChange', ({ state }) => {
                const isPlaying = state === 2;
                setPlayerIsPlaying(isPlaying);
                // 곡 끝나면 자동 다음 곡 (state 5 = ended)
                if (state === 5) {
                    useStore.getState().playerNextSimilar?.();
                }
            });

            return _musicKitInstance;
        })();

        return initPromiseRef.current;
    }, []);

    const play = useCallback(async (track) => {
        try {
            const mk = await init();
            if (!mk.isAuthorized) await mk.authorize();
            if (track.apple_music_id) {
                await mk.setQueue({ songs: [track.apple_music_id], startPlaying: true });
                setPlayerCurrentTrack(track);
            } else {
                window.open(
                    `https://www.youtube.com/results?search_query=${encodeURIComponent(track.title + ' ' + track.artist)}`,
                    '_blank'
                );
            }
        } catch (e) {
            const msg = e?.message || String(e);
            if (msg.includes('CONTENT_RESTRICTED') || msg.includes('NOT_FOUND') || msg.includes('RESOURCE_NOT_FOUND')) {
                console.warn('Apple Music: 재생 불가:', track.title);
                return false; // onFail 신호
            }
            console.error('playback failed:', e);
            return false;
        }
        return true;
    }, [init]);

    const togglePlayPause = useCallback(async () => {
        const mk = _musicKitInstance;
        if (!mk || !playerCurrentTrack) return;
        const { playerIsPlaying } = useStore.getState();
        if (playerIsPlaying) {
            logAction('pause', { selected_track_key: playerCurrentTrack.track_key });
            mk.pause();
        } else {
            mk.play();
        }
    }, [playerCurrentTrack]);

    const nextSimilar = useCallback(async () => {
        const { playerCurrentTrack, lastMapData, currentTab } = useStore.getState();
        if (!playerCurrentTrack || currentTab !== 'map' || !lastMapData) return;
        const candidateKeys = lastMapData.tracks
            .filter(t => t.track_key !== playerCurrentTrack.track_key)
            .map(t => t.track_key);
        logAction('next_similar', { selected_track_key: playerCurrentTrack.track_key });
        try {
            const data = await fetchNextTrack('next-track', playerCurrentTrack.track_key, candidateKeys);
            if (data?.track) await play(data.track);
        } catch (e) {
            console.error('next-track failed:', e);
        }
    }, [play]);

    return { init, play, togglePlayPause, nextSimilar, isLinked: !!(_musicKitInstance?.isAuthorized) };
}
