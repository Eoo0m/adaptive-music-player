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

export function replaceCandidates(
  visible: Track[], saved: Track[], similar: Track[], pool: Track[], anchor: string,
) {
  const fresh = uniqueTracks([...similar, ...pool], [...saved, ...visible]);
  const next = [...visible];
  const selected = new Set(saved.map(t => t.track_key));
  const start = Math.max(0, visible.findIndex(t => t.track_key === anchor));
  // 클릭한 자리부터 한 칸씩 건너뛰어 나머지 카드 위치는 유지한다.
  const slots = new Set<number>();
  visible.forEach((t, i) => { if (selected.has(t.track_key)) slots.add(i); });
  for (let i = 0; i < GRID_SIZE; i += 2) slots.add((start + i) % GRID_SIZE);
  for (let i = visible.length; i < GRID_SIZE; i++) slots.add(i);
  let index = 0;
  for (const slot of slots) {
    if (index >= Math.max(REPLACE_COUNT, GRID_SIZE - visible.length) || !fresh[index]) break;
    next[slot] = fresh[index++];
  }
  return next.filter(t => !selected.has(t.track_key));
}
