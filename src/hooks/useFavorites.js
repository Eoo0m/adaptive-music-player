import { useCallback } from 'react';
import { useStore } from '../store';
import { fetchFavorites, toggleFavoriteApi, logAction } from '../api';

export function useFavorites() {
    const { lastFavorites, setLastFavorites, authToken } = useStore();

    const load = useCallback(async () => {
        if (!authToken) return;
        const data = await fetchFavorites();
        setLastFavorites(data.favorites || []);
    }, [authToken]);

    const toggle = useCallback(async (track) => {
        const isFav = lastFavorites.some((f) => f.track_key === track.track_key);
        // Optimistic update
        const next = isFav
            ? lastFavorites.filter((f) => f.track_key !== track.track_key)
            : [...lastFavorites, track];
        setLastFavorites(next);
        logAction(isFav ? 'unfavorite' : 'favorite', { selected_track_key: track.track_key });
        try {
            await toggleFavoriteApi(track.track_key, isFav);
        } catch {
            // Rollback
            setLastFavorites(lastFavorites);
        }
    }, [lastFavorites]);

    const isFavorite = useCallback(
        (trackKey) => lastFavorites.some((f) => f.track_key === trackKey),
        [lastFavorites]
    );

    return { lastFavorites, load, toggle, isFavorite };
}
