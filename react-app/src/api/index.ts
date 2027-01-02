import type { Track, MapData, Playlist, QuerySuggestion } from '../types';

export const API_BASE = import.meta.env.DEV ? '/api' : 'https://api.caromusic.kr';

function authHeaders(token: string | null): Record<string, string> {
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token: string | null = null
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders(token),
      ...(options.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json() as Promise<T>;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export async function fetchMe(token: string) {
  return apiFetch<{ display_name?: string; email?: string; profile_image_url?: string; login_type?: string }>(
    '/auth/me',
    {},
    token
  );
}

export async function fetchAppleMusicToken() {
  return apiFetch<{ token: string }>('/auth/apple-music/token');
}

// ── Favorites ─────────────────────────────────────────────────────────────────

export async function fetchFavorites(token: string) {
  return apiFetch<{ favorites: Track[] }>('/favorites', {}, token);
}

export async function fetchFavoritesClustered(token: string) {
  return apiFetch<{ clusters: Array<{ cluster_id: number; tracks: Track[] }> }>('/favorites/clustered', {}, token);
}

export async function addFavorite(trackKey: string, token: string) {
  return apiFetch('/favorites', { method: 'POST', body: JSON.stringify({ track_key: trackKey }) }, token);
}

export async function removeFavorite(trackKey: string, token: string) {
  return apiFetch(`/favorites/${trackKey}`, { method: 'DELETE' }, token);
}

export async function fetchRecentPlays(token: string) {
  return apiFetch<{ tracks: Track[] }>('/recent-plays', {}, token);
}

// ── Playlists ─────────────────────────────────────────────────────────────────

export async function fetchMyPlaylists(token: string) {
  return apiFetch<{ playlists: Playlist[] }>('/playlist-builder/my-playlists', {}, token);
}

export async function createPlaylist(name: string, trackKeys: string[], token: string) {
  return apiFetch<{ playlist_id: string }>(
    '/playlist-builder/save',
    { method: 'POST', body: JSON.stringify({ name, track_keys: trackKeys }) },
    token
  );
}

export async function renamePlaylist(playlistId: string, name: string, token: string) {
  return apiFetch(
    `/playlist-builder/my-playlists/${playlistId}`,
    { method: 'PATCH', body: JSON.stringify({ name }) },
    token
  );
}

export async function deletePlaylist(playlistId: string, token: string) {
  return apiFetch(`/playlist-builder/my-playlists/${playlistId}`, { method: 'DELETE' }, token);
}

export async function addTrackToPlaylist(playlistId: string, trackKey: string, token: string) {
  return apiFetch(
    `/playlist-builder/my-playlists/${playlistId}/tracks`,
    { method: 'POST', body: JSON.stringify({ track_key: trackKey }) },
    token
  );
}

// ── Comments ──────────────────────────────────────────────────────────────────

export async function fetchMyComments(token: string) {
  return apiFetch<{ comments: Array<{ id: string; track_key: string; track_title: string; body: string; created_at: string }> }>(
    '/comments/my',
    {},
    token
  );
}

export async function postComment(trackKey: string, body: string, token: string) {
  return apiFetch('/comments', { method: 'POST', body: JSON.stringify({ track_key: trackKey, body }) }, token);
}

export async function deleteComment(commentId: string, token: string) {
  return apiFetch(`/comments/${commentId}`, { method: 'DELETE' }, token);
}

// ── Search ────────────────────────────────────────────────────────────────────

export async function smartSearch(query: string, token: string | null) {
  return apiFetch<{ entity_results: Track[]; mood_results: Track[]; query_suggestions?: QuerySuggestion[] }>(
    '/smart-search',
    { method: 'POST', body: JSON.stringify({ query, entity_limit: 10, mood_top_k: 40, mood_candidates: 100 }) },
    token
  );
}

export async function fetchAutocomplete(q: string, token: string | null) {
  return apiFetch<{ suggestions: string[] }>(
    `/search-autocomplete?q=${encodeURIComponent(q)}`,
    {},
    token
  );
}

export async function fetchRecentSearches(token: string) {
  return apiFetch<{ queries: string[] }>('/recent-searches', {}, token);
}

export async function saveRecentSearch(query: string, token: string) {
  return apiFetch('/recent-searches', { method: 'POST', body: JSON.stringify({ query }) }, token);
}

export function fetchPopularQueries() {
  return apiFetch<{ suggestions: QuerySuggestion[] }>('/query-suggest/popular');
}

export async function fetchQuerySuggestions(favoriteKeys: string[], token: string | null) {
  return apiFetch<{ suggestions: QuerySuggestion[] }>(
    '/query-suggest',
    { method: 'POST', body: JSON.stringify({ track_keys: favoriteKeys }) },
    token
  );
}

// ── Recommend ─────────────────────────────────────────────────────────────────

export async function fetchRecommend(trackKey: string, num = 10, token: string | null = null) {
  return apiFetch<{ recommendations: Track[] }>(
    '/recommend',
    { method: 'POST', body: JSON.stringify({ track_key: trackKey, num_recommendations: num }) },
    token
  );
}

// ── Map ───────────────────────────────────────────────────────────────────────

export async function fetchMusicMap(trackKeys: string[], fillPerSeed: number, token: string) {
  return apiFetch<MapData>(
    '/music-map',
    { method: 'POST', body: JSON.stringify({ track_keys: trackKeys, fill_per_seed: fillPerSeed }) },
    token
  );
}

export async function fetchLatestMap(token: string) {
  return apiFetch<{ map: { map_data: Track[] } | null }>('/user-maps/latest', {}, token);
}

export async function saveMapToDB(tracks: Track[], token: string) {
  return apiFetch(
    '/user-maps',
    {
      method: 'POST',
      body: JSON.stringify({
        name: '내 취향지도',
        map_data: tracks.map(t => ({
          track_key: t.track_key,
          title: t.title || t.track_name || '',
          track_name: t.title || t.track_name || '',
          artist: t.artist || '',
          cover_image_url: t.cover_image_url || null,
          apple_music_id: t.apple_music_id || null,
          x: t.x ?? t.grid_col ?? 0,
          y: t.y ?? t.grid_row ?? 0,
          is_favorite: t.is_favorite || false,
        })),
      }),
    },
    token
  );
}

export async function fetchNextTrack(endpoint: 'next-track' | 'dynamic-next', trackKey: string, candidateKeys: string[], token: string | null) {
  return apiFetch<{ tracks: Track[] }>(
    `/${endpoint}`,
    { method: 'POST', body: JSON.stringify({ track_key: trackKey, candidate_track_keys: candidateKeys }) },
    token
  );
}

export async function fetchTopTracks(limit = 10) {
  return apiFetch<{ tracks: Track[] }>(`/top-tracks?limit=${limit}`);
}

// ── Playlist Builder ──────────────────────────────────────────────────────────

export async function pbStart(token: string) {
  return apiFetch<{
    keyword: string;
    user_name: string;
    time_of_day: string;
    season: string;
    keyword_pool_keys: string[];
    keyword_pool_data: Track[];
    candidates: Track[];
  }>('/playlist-builder/start', { method: 'POST', body: JSON.stringify({}) }, token);
}

export async function pbNext(
  selectedTrackKey: string,
  keywordTrackKeys: string[],
  seenTrackKeys: string[],
  step: number,
  keyword: string,
  token: string
) {
  return apiFetch<{ candidates: Track[] }>(
    '/playlist-builder/next',
    {
      method: 'POST',
      body: JSON.stringify({
        selected_track_key: selectedTrackKey,
        keyword_track_keys: keywordTrackKeys,
        seen_track_keys: seenTrackKeys,
        step,
        keyword,
      }),
    },
    token
  );
}

export async function pbFinish(selectedTrackKeys: string[], token: string) {
  return apiFetch<{ playlist: Track[] }>(
    '/playlist-builder/finish',
    { method: 'POST', body: JSON.stringify({ selected_track_keys: selectedTrackKeys }) },
    token
  );
}

// ── Action Log ────────────────────────────────────────────────────────────────

export function logAction(actionType: string, data: Record<string, unknown>, token: string | null) {
  fetch(`${API_BASE}/log-action`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ action_type: actionType, ...data }),
  }).catch(() => {});
}
