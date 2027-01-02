import type { Track } from '../types';

export const MIN_SAVES = 10;
export const GRID_SIZE = 20;
const REPLACE_COUNT = 10;

export function uniqueTracks(tracks: Track[], exclude: Track[] = []) {
  const keys = new Set(exclude.map(t => t.track_key));
  return tracks.filter(t => {
    if (!t.track_key || keys.has(t.track_key)) return false;
    keys.add(t.track_key);
    return true;
  });
}

// 저장 수 순위 전체에서 고르게 뽑고, 같은 아티스트와 같은 커버는 뒤로 미룬다.
export function initialCandidates(ranked: Track[], saved: Track[]) {
  const pool = uniqueTracks(ranked.slice(0, 1000), saved);
  const artists = new Set<string>();
  const covers = new Set<string>();
  const picks: Track[] = [];
  function addDistinct(pick: Track) {
    if (artists.has(pick.artist || '') || covers.has(pick.cover_image_url || '')) return false;
    if (pick.artist) artists.add(pick.artist);
    if (pick.cover_image_url) covers.add(pick.cover_image_url);
    picks.push(pick);
    return true;
  }
  for (let i = 0; i < GRID_SIZE; i++) {
    const start = Math.floor(i * pool.length / GRID_SIZE);
    const group = pool.slice(start, Math.floor((i + 1) * pool.length / GRID_SIZE));
    const offset = Math.floor(Math.random() * group.length);
    for (let j = 0; j < group.length; j++) {
      if (addDistinct(group[(offset + j) % group.length])) break;
    }
  }
  if (picks.length < GRID_SIZE) {
    for (const other of uniqueTracks(pool, picks)) {
      if (addDistinct(other) && picks.length === GRID_SIZE) break;
    }
  }
  if (picks.length === GRID_SIZE) return picks;
  return [...picks, ...uniqueTracks(pool, picks)].slice(0, GRID_SIZE);
}

export function shuffledSlots(random = Math.random) {
  const order = Array.from({ length: GRID_SIZE }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function replaceCandidates(
  visible: Track[], saved: Track[], similar: Track[], pool: Track[], order: number[],
) {
  const fresh = uniqueTracks([...similar, ...pool], [...saved, ...visible]);
  const next = [...visible];
  const selected = new Set(saved.map(t => t.track_key));
  // 저장한 곡과 빈칸을 먼저 채우고 남은 교체 자리는 무작위로 고른다.
  const slots = new Set<number>();
  visible.forEach((t, i) => { if (selected.has(t.track_key)) slots.add(i); });
  for (let i = visible.length; i < GRID_SIZE; i++) slots.add(i);
  for (const slot of order) {
    if (slots.size >= REPLACE_COUNT) break;
    slots.add(slot);
  }
  let index = 0;
  for (const slot of slots) {
    if (!fresh[index]) break;
    next[slot] = fresh[index++];
  }
  return next.filter(t => !selected.has(t.track_key));
}
