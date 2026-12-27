const C = 'chaser';
const P = 'patroller';
const I = 'interceptor';

const STAGES = [
    { width: 11, height: 11, stars: 4, ghosts: [C], rest: 2, items: [], casual: 0.98 },
    { width: 11, height: 11, stars: 4, ghosts: [C], rest: 2, items: ['freeze'], casual: 0.98 },
    { width: 11, height: 13, stars: 6, ghosts: [C], rest: 4, items: ['freeze'], casual: 0.92 },
    { width: 11, height: 13, stars: 5, ghosts: [C, P], rest: 2, items: ['freeze'], casual: 0.96 },
    { width: 11, height: 13, stars: 5, ghosts: [C], rest: 3, items: ['dispel'], casual: 0.97 },
    { width: 13, height: 13, stars: 6, ghosts: [C, P], rest: 3, items: ['dispel'], casual: 0.78 },
    { width: 13, height: 13, stars: 6, ghosts: [C, I], rest: 2, items: ['freeze'], casual: 0.9 },
    { width: 13, height: 13, stars: 7, ghosts: [C, I], rest: 3, items: ['freeze', 'dispel'], casual: 0.74 },
    { width: 13, height: 13, stars: 7, ghosts: [C, I], rest: 3, items: ['freeze', 'dispel'], casual: 0.68 },
    { width: 13, height: 13, stars: 7, ghosts: [I], rest: 3, items: ['freeze', 'dispel'], casual: 0.88 },
    { width: 13, height: 15, stars: 8, ghosts: [C, I, P], rest: 2, items: ['freeze', 'dispel'], casual: 0.8 },
    { width: 13, height: 15, stars: 8, ghosts: [C, I, P], rest: 3, items: ['freeze', 'dispel'], casual: 0.66 },
    { width: 13, height: 15, stars: 9, ghosts: [C, I, P], rest: 3, items: ['freeze', 'dispel'], casual: 0.61 },
    { width: 13, height: 15, stars: 9, ghosts: [C, I, P], rest: 3, items: ['freeze', 'dispel'], casual: 0.56 },
    { width: 13, height: 15, stars: 9, ghosts: [I, P], rest: 3, items: ['freeze', 'dispel'], casual: 0.8 },
    { width: 15, height: 15, stars: 10, ghosts: [C, I, P, P], rest: 2, items: ['freeze', 'dispel'], casual: 0.66 },
    { width: 15, height: 15, stars: 10, ghosts: [C, I, P, P], rest: 3, items: ['freeze', 'dispel'], casual: 0.54 },
    { width: 15, height: 15, stars: 10, ghosts: [C, I, P, P], rest: 4, items: ['freeze', 'dispel'], casual: 0.5 },
    { width: 15, height: 15, stars: 11, ghosts: [C, I, P, P], rest: 4, items: ['freeze', 'dispel'], casual: 0.47 },
    { width: 15, height: 15, stars: 11, ghosts: [C, I, P], rest: 4, items: ['freeze', 'dispel'], casual: 0.7 }
];

const BREATHER_EVERY = 5;
const LATE_ROSTERS = [[C, I, P, P], [C, I, I, P], [C, P, P, P]];
const LATE_SLOPE = [0.04, 0.01, -0.02, -0.04];

export function getLevelParams(level) {
    if (!Number.isInteger(level) || level < 1) throw new Error(`關卡必須是正整數，收到 ${level}`);
    const effectTurns = Math.max(6, 10 - Math.floor(level / 20));
    if (level <= STAGES.length) return { ...STAGES[level - 1], effectTurns, extraLoops: 2 };
    const block = Math.floor((level - 1) / BREATHER_EVERY);
    const step = (level - 1) % BREATHER_EVERY;
    const breather = step === BREATHER_EVERY - 1;
    const roster = LATE_ROSTERS[block % LATE_ROSTERS.length];
    const base = Math.max(0.36, 0.48 - level / 600);
    return {
        width: 15,
        height: 15,
        stars: Math.min(14, 11 + Math.floor(level / 25)),
        ghosts: breather ? roster.slice(0, -1) : roster,
        rest: Math.min(8, 4 + Math.floor(level / 20)),
        items: ['freeze', 'dispel'],
        effectTurns,
        extraLoops: 1 + (block % 3),
        casual: breather ? base + 0.2 : base + LATE_SLOPE[step]
    };
}

export function getNewcomers(level) {
    const known = new Set(STAGES.slice(0, level - 1).flatMap(({ ghosts, items }) => [...ghosts, ...items]));
    const { ghosts, items } = getLevelParams(level);
    return [...new Set([...ghosts, ...items])].filter((kind) => !known.has(kind));
}
