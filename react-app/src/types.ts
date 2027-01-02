export interface Track {
  track_key: string;
  title?: string;
  track?: string;      // API에 따라 곡명이 track 필드로 오기도 함
  track_name?: string;
  artist?: string;
  album?: string;
  cover_image_url?: string;
  apple_music_id?: string;
  is_favorite?: boolean;
  is_seed?: boolean;
  is_bridge?: boolean;
  bridge_seed_a?: { key: string; title?: string; artist?: string; sim: number };
  bridge_seed_b?: { key: string; title?: string; artist?: string; sim: number };
  grid_col?: number;
  grid_row?: number;
  x?: number;
  y?: number;
  _type?: 'entity' | 'mood';
  playlist_count?: number;
}

export interface User {
  display_name?: string;
  email?: string;
  profile_image_url?: string;
  login_type?: 'apple' | 'google';
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  expanded?: boolean;
}

export interface MapData {
  tracks: Track[];
  seed_count?: number;
  fill_count?: number;
  total?: number;
}

export interface QuerySuggestion {
  query: string;
  tracks: Track[];
}

export interface SearchResults {
  entity: Track[];
  mood: Track[];
  query: string;
}

export type TabId = 'search' | 'favorites' | 'map' | 'settings';

export type PlayMode = 'apple' | 'youtube' | 'spotify';
