import { API_BASE } from '../store';

export function getAuthHeaders() {
    const token = localStorage.getItem('auth_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiFetch(path, options = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: { ...getAuthHeaders(), ...options.headers },
    });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return res.json();
}

// Auth
export async function fetchMe() {
    return apiFetch('/auth/me');
}

export async function fetchAppleMusicToken() {
    const res = await fetch(`${API_BASE}/auth/apple-music/token`);
    if (!res.ok) throw new Error('token fetch failed');
    return res.json();
}

// Favorites
export async function fetchFavorites() {
    return apiFetch('/favorites');
}

export async function toggleFavoriteApi(trackKey, isFav) {
    return apiFetch(`/favorites/${trackKey}`, {
        method: isFav ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
    });
}

// Map
export async function fetchMusicMap(favoriteTrackKeys, forceRecalc = false) {
    return apiFetch('/music-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite_track_keys: favoriteTrackKeys, force_recalc: forceRecalc }),
    });
}

export async function fetchLatestMap() {
    return apiFetch('/user-maps/latest');
}

// Next track
export async function fetchNextTrack(endpoint, trackKey, candidateKeys) {
    return apiFetch(`/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track_key: trackKey, candidate_track_keys: candidateKeys }),
    });
}

// Action log
export async function logAction(action, data = {}) {
    const token = localStorage.getItem('auth_token');
    if (!token) return;
    fetch(`${API_BASE}/log-action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, ...data }),
    }).catch(() => {});
}
