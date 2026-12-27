import { createMap } from '../src/core/maze.js';
import { createState } from '../src/core/rules.js';

export function levelFrom(rows, overrides = {}) {
    const cells = { '@': [], '*': [], F: [], D: [], G: [] };
    const width = rows[0].length;
    const grid = rows.map((row, y) => [...row].map((ch, x) => {
        if (ch in cells) cells[ch].push(y * width + x);
        return ch === '#' ? '#' : '.';
    }).join(''));
    const level = {
        level: 1,
        seed: 1,
        rows: grid,
        start: cells['@'][0],
        facing: 'right',
        stars: cells['*'],
        items: [
            ...cells.F.map((cell) => ({ kind: 'freeze', cell })),
            ...cells.D.map((cell) => ({ kind: 'dispel', cell }))
        ],
        ghosts: cells.G.map((cell) => ({ kind: 'chaser', cell, rest: 1000, phase: 0 })),
        effectTurns: 4,
        par: 10,
        ...overrides
    };
    const map = createMap(level.rows);
    return { level, map, state: createState(level) };
}
