import assert from 'node:assert/strict';
import test from 'node:test';
import { computePositions, prepareExpansion } from '../src/components/musicMapGrid.ts';

const track = (track_key, x = 0, y = 0) => ({ track_key, x, y });

function checkGrid(items) {
    assert.equal(new Set(items.map(i => i.track.track_key)).size, items.length);
    assert.equal(new Set(items.map(i => [i.px, i.py].join(','))).size, items.length);
}

test('duplicate initial cells move without displacing valid tracks', () => {
    const items = computePositions([
        track('a'), track('a', 2), track('b'), { ...track('c'), grid_col: 1 }, track('d', 0.1),
    ]);
    checkGrid(items);
    assert.equal(items.length, 4);
    assert.equal(items.find(i => i.track.track_key === 'c').col, 1);
});

test('recommendations skip center, distant tracks and duplicates and restore unused cells', () => {
    const items = computePositions([track('a'), track('b', 1), track('c', -1), track('d', 9)]);
    const expansion = prepareExpansion(items, items[0], 2);
    checkGrid(expansion.loading);
    const result = expansion.place(['a', 'd', 'new', 'new'].map(k => track(k)));
    checkGrid(result);
    assert.deepEqual(result.map(i => i.track.track_key).sort(), ['a', 'c', 'd', 'new']);
    assert.equal(result.find(i => i.track.track_key === 'new').col, 1);
    checkGrid(expansion.place([track('c')]));
});

test('repeated expansions with overlapping recommendations preserve unique tiles', () => {
    let items = computePositions(Array.from({ length: 64 }, (_, i) => track(String(i), i % 8, Math.floor(i / 8))));
    for (let n = 0; n < 100; n++) {
        const origin = items[n % items.length];
        const expansion = prepareExpansion(items, origin, 20);
        checkGrid(expansion.loading);
        items = expansion.place(Array.from({ length: 24 }, (_, i) => track(String((i + n) % 80))));
        assert.ok(items.includes(origin));
        checkGrid(items);
    }
});
