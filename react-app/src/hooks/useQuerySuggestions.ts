import { useEffect, useState } from 'react';
import { fetchQuerySuggestions } from '../api';
import type { Track, QuerySuggestion } from '../types';

export function useQuerySuggestions(favorites: Track[], token: string | null) {
  const [suggestions, setSuggestions] = useState<QuerySuggestion[]>([]);
  useEffect(() => {
    if (!favorites.length) return;
    let active = true;
    const timer = setTimeout(() => {
      fetchQuerySuggestions(favorites.slice(0, 40).map(t => t.track_key), token)
        .then(data => { if (active) setSuggestions(data.suggestions || []); })
        .catch(() => { if (active) setSuggestions([]); });
    }, 150);
    return () => { active = false; clearTimeout(timer); };
  }, [favorites, token]);
  return favorites.length ? suggestions : [];
}
