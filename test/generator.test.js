import { beforeAll, describe, expect, test } from 'bun:test';
import { getLevelParams, getNewcomers } from '../src/core/difficulty.js';
import { GENERATION, SCREENING, buildCandidate, certify, difficultyGap, generateLevel, levelSeed } from '../src/core/generator.js';
import { createMap } from '../src/core/maze.js';
import { PLAYERS, winRate } from '../src/core/player.js';
import { SCREENED_ATTEMPTS } from '../src/core/screened.js';
import { createTour, replay } from '../src/core/solver.js';
import { levelFrom } from './helpers.js';

const LEVELS = 120;

const KNOWN_LEVELS = [
    [2271215399, 27], [3552321088, 32], [2392089884, 45], [1182398873, 49], [1979446266, 52], [1922079208, 52],
    [4076871718, 52], [4207298237, 62], [2917990402, 52], [3556562408, 55], [516319842, 63], [1958080558, 69],
    [549186177, 65], [1983278900, 75], [4213529043, 68], [2634344167, 87], [4197485484, 85], [1212342464, 88],
    [1849511403, 82], [4122263269, 77], [3938122656, 79], [1301972129, 79], [3825744560, 91]
];

let levels;

beforeAll(() => {
    levels = Array.from({ length: LEVELS }, (_, i) => generateLevel(i + 1));
}, 120000);

describe('關卡產生', () => {
    test(`前 ${LEVELS} 關都使用預先挑好的種子，全部能照驗證路線走到過關`, () => {
        const seeds = new Set();
        let turns = 0;
        for (const level of levels) {
            const map = createMap(level.rows);
            expect(level.stars.every((cell) => map.distance(level.start, cell) > 0)).toBe(true);
            expect(replay(level, map, level.solution)?.status).toBe('won');
            seeds.add(level.seed);
            expect(level.attempt).toBe(SCREENED_ATTEMPTS[level.level - 1]);
            turns += level.solution.length;
        }
        expect(seeds.size).toBe(LEVELS);
        console.log(`已驗證 ${seeds.size} 個種子可通關，平均路線 ${(turns / LEVELS).toFixed(1)} 步`);
    });

    test('物件彼此不重疊，幽靈不會貼著玩家出生', () => {
        for (let n = 1; n <= 40; n++) {
            const level = buildCandidate(n, levelSeed(n, 0));
            const map = createMap(level.rows);
            const cells = [level.start, ...level.stars, ...[...level.items, ...level.ghosts].map(({ cell }) => cell)];
            expect(new Set(cells).size).toBe(cells.length);
            for (const ghost of level.ghosts) {
                expect(map.distance(level.start, ghost.cell)).toBeGreaterThanOrEqual(5);
                if (ghost.kind === 'patroller') expect(new Set(ghost.route).size).toBe(3);
            }
        }
    });

    test('同一關每次產生的內容都相同', () => {
        expect(generateLevel(6)).toEqual(generateLevel(6));
    });

    test('前 23 關的地圖固定不變，S 門檻都在已知最短步數的 1.2 到 1.3 倍', () => {
        KNOWN_LEVELS.forEach(([fingerprint, shortest], i) => {
            const level = levels[i];
            expect(level.fingerprint).toBe(fingerprint);
            expect(level.par / shortest).toBeGreaterThanOrEqual(1.2);
            expect(level.par / shortest).toBeLessThanOrEqual(1.3);
        });
    });

    test('縮短後的路線不會比驗證用的路線長', () => {
        for (const level of levels.slice(0, 30)) {
            const certified = certify(buildCandidate(level.level, level.seed));
            expect(level.solution.length).toBeLessThanOrEqual(certified.length);
        }
    });

    test('巡迴長度等於逐一嘗試所有順序的最短結果', () => {
        const { rows, stars, start } = buildCandidate(3, levelSeed(3, 0));
        const map = createMap(rows);
        const tryAll = (from, left) => (left.length === 0 ? 0 : Math.min(...left.map((cell) => (
            map.distance(from, cell) + tryAll(cell, left.filter((other) => other !== cell))
        ))));
        const tour = createTour(stars, map);
        for (let mask = 1; mask < 1 << stars.length; mask++) {
            expect(tour(start, mask)).toBe(tryAll(start, stars.filter((_, i) => mask & (1 << i))));
        }
    });

    test('驗證失敗就換下一個種子', () => {
        const tried = [];
        const level = generateLevel(1, {
            screen: () => 0,
            certifier: (candidate) => {
                tried.push(candidate.seed);
                return tried.length < 3 ? null : certify(candidate);
            }
        });
        expect(new Set(tried).size).toBe(3);
        expect(level.attempt).toBe(2);
        expect(level.seed).toBe(tried[2]);
    });

    test('所有種子都失敗時丟出錯誤，不會發布未驗證的關卡', () => {
        expect(() => generateLevel(1, { certifier: () => null, screen: () => 0 })).toThrow(`${GENERATION.maxAttempts}`);
    });

    test('不可能通關的地圖會被擋下', () => {
        const walled = levelFrom(['#######', '#@.#*.#', '#######']).level;
        expect(certify(walled)).toBeNull();
        const guarded = levelFrom(['#######', '#@..G*#', '#######']).level;
        expect(certify(guarded)).toBeNull();
    });
});

describe('難度', () => {
    const isBreather = (n) => n % 5 === 0;
    const target = (n) => getLevelParams(n).casual;

    test('幽靈與道具一次只登場一種，而且第一次出現的關比前後容易', () => {
        const debuts = {};
        for (let n = 1; n <= 200; n++) {
            const newcomers = getNewcomers(n);
            if (n > 1) expect(newcomers.length).toBeLessThanOrEqual(1);
            for (const kind of newcomers) debuts[kind] = n;
        }
        expect(debuts).toEqual({ chaser: 1, freeze: 2, patroller: 4, dispel: 5, interceptor: 7 });
        const debutLevels = Object.values(debuts);
        for (const n of debutLevels.filter((level) => level > 1)) {
            const next = [n + 1, n + 2].find((level) => !debutLevels.includes(level));
            expect(target(n)).toBeGreaterThanOrEqual(target(n - 1));
            expect(target(n)).toBeGreaterThan(target(next));
        }
    });

    test('幽靈數量慢慢增加：第 11 關起三隻，第 16 關起四隻', () => {
        const most = (from, to) => Math.max(...Array.from({ length: to - from + 1 }, (_, i) => getLevelParams(from + i).ghosts.length));
        expect([most(1, 3), most(4, 10), most(11, 15), most(16, 200)]).toEqual([1, 2, 3, 4]);
    });

    test('每 5 關有一關休息：少一隻幽靈，也比前後容易', () => {
        for (let n = 5; n <= 200; n += 5) {
            expect(getLevelParams(n).ghosts.length).toBe(getLevelParams(n - 1).ghosts.length - 1);
            expect(target(n)).toBeGreaterThan(target(n - 1));
            expect(target(n)).toBeGreaterThan(target(n + 1));
        }
    });

    test('目標勝率緩慢下降，相鄰的非休息關最多差 25 個百分點', () => {
        let before = target(1);
        for (let n = 2; n <= 200; n++) {
            if (isBreather(n)) continue;
            expect(Math.abs(target(n) - before)).toBeLessThanOrEqual(0.25);
            before = target(n);
        }
        for (const n of [1, 2, 3]) expect(target(n)).toBeGreaterThan(0.9);
        for (let n = 4; n <= 30; n++) expect(target(n)).toBeGreaterThan(0.35);
        for (let n = 31; n <= 1000; n++) expect(target(n)).toBeGreaterThanOrEqual(0.32);
    });

    test('第 20 關之後仍有變化：幽靈組合輪替，星塵、休息與道具持續逐步改變', () => {
        const rosters = new Set([21, 26, 31].map((n) => getLevelParams(n).ghosts.join()));
        expect(rosters.size).toBe(3);
        const pick = (n) => [getLevelParams(n).stars, getLevelParams(n).rest, getLevelParams(n).effectTurns];
        expect([pick(21), pick(100)]).toEqual([[11, 5, 9], [14, 8, 6]]);
    });

    test('抽查的關卡由模擬玩家試玩，勝率符合目標', () => {
        for (const n of [1, 14, 30, 99]) {
            const level = levels[n - 1];
            const map = createMap(level.rows);
            const casual = winRate(level, map, PLAYERS.casual, 40, 20261227 + n);
            const skilled = winRate(level, map, PLAYERS.skilled, 6, 20261227 + n);
            expect(Math.abs(casual - target(n))).toBeLessThanOrEqual(0.2);
            expect(skilled).toBeGreaterThanOrEqual(0.5);
        }
    }, 60000);

    test('拒絕不合法的關卡編號', () => {
        expect(() => getLevelParams(0)).toThrow();
        expect(() => getLevelParams(1.5)).toThrow();
    });
});

describe('用模擬玩家篩選種子', () => {
    const beyond = SCREENED_ATTEMPTS.length + 1;

    test('預先篩好的關直接使用表裡的種子，不必在遊玩時再試', () => {
        expect(SCREENED_ATTEMPTS.every((attempt) => Number.isInteger(attempt) && attempt >= 0)).toBe(true);
        const screen = () => {
            throw new Error('不應該再篩選');
        };
        expect(generateLevel(4, { screen }).attempt).toBe(SCREENED_ATTEMPTS[3]);
    });

    test('表之後的關太難或太簡單就換種子', () => {
        const gaps = [0.5, 0.3, 0.1];
        const level = generateLevel(beyond, { screen: () => gaps.shift() });
        expect(gaps).toEqual([]);
        expect(level.attempt).toBe(2);
    });

    test('都不符合時選最接近目標、而且驗證過的那一個', () => {
        let count = 0;
        const screen = () => (++count === 5 ? 0.2 : 0.6);
        expect(generateLevel(beyond, { screen }).attempt).toBe(4);
        expect(count).toBe(GENERATION.maxAttempts);
    });

    test('勝率離目標太遠或熟練玩家也過不了的關會被判為不合格', () => {
        const { level, map } = levelFrom(['#######', '#@.*..#', '#.###.#', '#....G#', '#######']);
        const hopeless = { ...level, level: 30, seed: 1, stars: [...level.stars, level.start - 1] };
        expect(difficultyGap({ ...level, level: 30, seed: 1 }, map)).toBeGreaterThan(SCREENING.tolerance);
        expect(difficultyGap(hopeless, map)).toBeGreaterThan(SCREENING.tolerance);
    });
});
