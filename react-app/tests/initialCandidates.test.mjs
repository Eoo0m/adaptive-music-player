import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialCandidates, replaceCandidates, shuffledSlots, uniqueTracks,
} from '../src/components/initialCandidates.ts';

const track = i => ({ track_key: String(i), artist: 'artist' + (i % 50), cover_image_url: 'cover' + i });
const ranked = Array.from({ length: 1100 }, (_, i) => track(i));

test('start with 20 distinct artists across top 1000 ranks, excluding existing saves', () => {
  const candidates = initialCandidates(ranked, ranked.slice(0, 10));
  assert.equal(candidates.length, 20);
  assert.equal(new Set(candidates.map(t => t.artist)).size, 20);
  assert.ok(candidates.every(t => Number(t.track_key) >= 10 && Number(t.track_key) < 1000));
  assert.equal(initialCandidates(ranked.slice(0, 3), []).length, 3);
});

test('a grid or search pick replaces 10 slots with the highest ranked unseen similar tracks', () => {
  const current = ranked.slice(0, 20);
  for (const picked of [current[15], track(101)]) {
    const similar = [current[3], picked, track(20), ...ranked.slice(20, 40)];
    const next = replaceCandidates(current, [picked, track(25)], similar, ranked, shuffledSlots());
    assert.equal(next.length, 20);
    assert.equal(uniqueTracks(next).length, 20);
    assert.equal(current.filter((t, i) => t === next[i]).length, 10);
    assert.ok(next.every(t => t.track_key !== picked.track_key && t.track_key !== '25'));
    const added = next.filter(t => !current.includes(t)).map(t => t.track_key).sort();
    assert.deepEqual(added, ['20', '21', '22', '23', '24', '26', '27', '28', '29', '30']);
  }
});

test('rapid saves leave no selected tracks or holes when similar results run short', () => {
  const current = ranked.slice(0, 20);
  const saved = [current[1], current[2], current[8]];
  const next = replaceCandidates(current, saved, [track(100), track(100)], ranked, shuffledSlots());
  assert.equal(uniqueTracks(next, saved).length, 20);
  assert.equal(current.filter((t, i) => t === next[i]).length, 10);
  assert.ok(next.some(t => t.track_key === '100'));
});

test('the same pick can refresh different positions across both odd and even columns', () => {
  const current = ranked.slice(0, 20);
  for (const picked of [current[15], track(101)]) {
    const changes = [0.2, 0.7].map(value => {
      const order = shuffledSlots(() => value);
      const next = replaceCandidates(current, [picked], ranked.slice(20, 40), ranked, order);
      const changed = current.flatMap((t, i) => t === next[i] ? [] : [i]);
      assert.equal(changed.length, 10);
      assert.equal(new Set(changed.map(i => i % 2)).size, 2);
      if (picked === current[15]) assert.ok(changed.includes(15));
      return changed;
    });
    assert.notDeepEqual(changes[0], changes[1]);
  }
});
