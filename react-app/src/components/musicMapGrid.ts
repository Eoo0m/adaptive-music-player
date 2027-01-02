import type { Track } from '../types';

export const COVER = 140;
const GAP = 32;
const LABEL_H = 42;
const STEP = COVER + GAP;
const VSTEP = COVER + LABEL_H + GAP;

type Cell = { col: number; row: number };
type Offset = { colOffset: number; rowOffset: number };
const cellKey = ({ col, row }: Cell) => `${col},${row}`;

function tile(track: Track, { col, row }: Cell, { colOffset, rowOffset }: Offset) {
    return {
        track, col, row, colOffset, rowOffset,
        px: (col - colOffset) * STEP,
        py: (row - rowOffset) * VSTEP,
    };
}

export type GridItem = ReturnType<typeof tile>;

function* neighbors(center: Cell) {
    const visited = new Set([cellKey(center)]);
    const queue = [center];
    const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    for (const { col, row } of queue) {
        for (const [dc, dr] of dirs) {
            const next = { col: col + dc, row: row + dr };
            const key = cellKey(next);
            if (visited.has(key)) continue;
            visited.add(key);
            queue.push(next);
            yield next;
        }
    }
}

function coordinate(value = 0) {
    const n = Math.round(value);
    return Number.isSafeInteger(n) ? n : 0;
}

export function computePositions(tracks: Track[]) {
    const keys = new Set<string>();
    const occupied = new Set<string>();
    const placed: (Cell & { track: Track })[] = [];
    const collisions: typeof placed = [];
    for (const track of tracks) {
        const key = track.track_key;
        if (!key || keys.has(key)) continue;
        keys.add(key);
        const cell = { track, col: coordinate(track.grid_col ?? track.x), row: coordinate(track.grid_row ?? track.y) };
        if (occupied.has(cellKey(cell))) collisions.push(cell);
        else {
            occupied.add(cellKey(cell));
            placed.push(cell);
        }
    }
    // 원래 자리가 있는 곡을 먼저 배치하고 충돌한 곡만 가까운 빈칸으로 옮긴다.
    for (const item of collisions) {
        for (const cell of neighbors(item)) {
            if (occupied.has(cellKey(cell))) continue;
            occupied.add(cellKey(cell));
            placed.push({ ...cell, track: item.track });
            break;
        }
    }
    if (!placed.length) return [];
    const offset = {
        colOffset: Math.max(...placed.map(t => t.col)) / 2,
        rowOffset: Math.max(...placed.map(t => t.row)) / 2,
    };
    return placed.map(item => tile(item.track, item, offset));
}

export function prepareExpansion(items: GridItem[], origin: GridItem, count: number) {
    if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Invalid expansion size');
    const cells: Cell[] = [];
    for (const cell of neighbors(origin)) {
        cells.push(cell);
        if (cells.length === count) break;
    }
    const targets = new Set(cells.map(cellKey));
    const kept = items.filter(item => !targets.has(cellKey(item)));
    const ghosts = cells.map(cell => tile({ track_key: `__ghost_${cellKey(cell)}` }, cell, origin));

    function place(recs: Track[]) {
        // 확장 영역 밖의 곡(중심 포함)과 응답 내 중복을 모두 제외한다.
        const keys = new Set(kept.map(item => item.track.track_key));
        const added: GridItem[] = [];
        for (const track of recs) {
            if (!track.track_key || keys.has(track.track_key)) continue;
            keys.add(track.track_key);
            added.push(tile(track, cells[added.length], origin));
            if (added.length === cells.length) break;
        }
        // 추천이 부족하면 사용하지 않은 칸의 기존 곡을 유지한다.
        const unused = new Set(cells.slice(added.length).map(cellKey));
        const restored = items.filter(item => unused.has(cellKey(item)) && !keys.has(item.track.track_key));
        return [...kept, ...added, ...restored];
    }

    return { loading: [...kept, ...ghosts], place };
}
