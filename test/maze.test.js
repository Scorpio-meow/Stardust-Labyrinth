import { describe, expect, test } from 'bun:test';
import { carveMaze, createMap, stepToward } from '../src/core/maze.js';
import { createPRNG } from '../src/core/prng.js';

describe('迷宮', () => {
    test('300 個種子都全區連通、沒有死路、而且有迴路', () => {
        for (let seed = 1; seed <= 300; seed++) {
            const size = 11 + (seed % 3) * 2;
            const map = createMap(carveMaze(size, 11, 2, createPRNG(seed)));
            const edges = map.floor.reduce((sum, cell) => sum + map.neighbors[cell].length, 0) / 2;
            expect(map.floor.every((cell) => map.distance(map.floor[0], cell) !== -1)).toBe(true);
            expect(map.floor.every((cell) => map.neighbors[cell].length >= 2)).toBe(true);
            expect(edges - map.floor.length + 1).toBeGreaterThanOrEqual(3);
        }
    });

    test('外圍永遠是牆', () => {
        const rows = carveMaze(15, 13, 3, createPRNG(9));
        expect(rows[0]).toBe('#'.repeat(15));
        expect(rows.at(-1)).toBe('#'.repeat(15));
        expect(rows.every((row) => row.startsWith('#') && row.endsWith('#'))).toBe(true);
    });

    test('同一個種子產生同一座迷宮，不同種子不同', () => {
        const make = (seed) => carveMaze(13, 13, 2, createPRNG(seed)).join('\n');
        expect(make(5)).toBe(make(5));
        expect(make(5)).not.toBe(make(6));
    });

    test('每一步都讓真實路徑縮短 1，不會卡在牆邊', () => {
        const map = createMap(carveMaze(15, 15, 2, createPRNG(77)));
        for (const from of map.floor) {
            for (const to of map.floor) {
                if (from !== to) expect(map.distance(stepToward(map, from, to), to)).toBe(map.distance(from, to) - 1);
            }
        }
    });

    test('拒絕無法使用的尺寸', () => {
        expect(() => carveMaze(10, 11, 1, createPRNG(1))).toThrow();
    });
});
