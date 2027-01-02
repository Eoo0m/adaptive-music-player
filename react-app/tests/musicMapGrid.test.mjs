import assert from 'node:assert/strict';
import test from 'node:test';
import { computePositions, prepareExpansion } from '../src/components/musicMapGrid.ts';

const track = (track_key, x = 0, y = 0) => ({ track_key, x, y });
const positions = items => new Set(items.map(i => [i.px, i.py].join(',')));

function checkFilled(loading, result) {
    assert.equal(loading.filter(i => i.track.track_key.startsWith('__ghost_')).length, 20);
    assert.equal(positions(loading).size, loading.length);
    assert.equal(positions(result).size, result.length);
    assert.deepEqual(positions(result), positions(loading));
    assert.ok(result.every(i => !i.track.track_key.startsWith('__ghost_')));
}

test('initial map allows repeated tracks but relocates conflicting cells', () => {
    const items = computePositions([
        track('a'), track('a', 2), track('b'), { ...track('c'), grid_col: 1 }, track('d', 0.1),
    ]);
    assert.equal(positions(items).size, 5);
    assert.equal(items.find(i => i.track.track_key === 'c').col, 1);
});

test('expansion uses the clicked copy and repeats short results across all ghost cells', () => {
    const items = computePositions([track('a'), track('a', 10), track('b', 11), track('c', 20)]);
    const origin = items[1];
    const { loading, place } = prepareExpansion(items, origin, 20);
    const ghosts = loading.filter(i => i.track.track_key.startsWith('__ghost_'));
    assert.ok(ghosts.every(i => Math.abs(i.col - 10) <= 2 && Math.abs(i.row) <= 2));
    const result = place([track('c'), track('new'), track('c')]);
    checkFilled(loading, result);
    for (const item of [items[0], origin, items[3]]) assert.ok(result.includes(item));
    assert.ok(!result.includes(items[2]));
    assert.deepEqual(result.slice(-20, -14).map(i => i.track.track_key), ['c', 'new', 'c', 'c', 'new', 'c']);
});

test('no usable recommendations restores the original map', () => {
    const items = computePositions([track('a'), track('b', 1)]);
    const { place } = prepareExpansion(items, items[0], 20);
    assert.equal(place([]), items);
    assert.equal(place([track('')]), items);
});

test('100 consecutive expansions fill every ghost exactly once even with a single repeated track', () => {
    let items = computePositions([track('a')]);
    for (let n = 0; n < 100; n++) {
        const origin = items[n % items.length];
        const expansion = prepareExpansion(items, origin, 20);
        items = expansion.place([track('a')]);
        assert.ok(items.includes(origin));
        checkFilled(expansion.loading, items);
    }
});
