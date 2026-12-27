import { DIRECTION_NAMES } from './constants.js';
import { getLevelParams } from './difficulty.js';
import { carveMaze, createMap } from './maze.js';
import { PLAYERS, winRate } from './player.js';
import { createPRNG, hashSeed } from './prng.js';
import { SCREENED_ATTEMPTS } from './screened.js';
import { findSolution, replay, shortenSolution } from './solver.js';

export const GENERATION = {
    maxAttempts: 40,
    beamWidth: 60,
    maxTurns: 400,
    parAllowance: 1.2
};

export const SCREENING = {
    casualGames: 10,
    tolerance: 0.16,
    skilledGames: 4,
    skilledRate: 0.75
};

export const PAR_SEARCH = {
    beamWidth: 200,
    perSpot: 4,
    reach: 6,
    caution: 0.5,
    jitters: [0, 4]
};

export function levelSeed(level, attempt) {
    return hashSeed(`stardust-labyrinth/${level}/${attempt}`);
}

function pickSpread(map, candidates, anchors, count, rng) {
    const chosen = [];
    const pool = rng.shuffle([...candidates]);
    while (chosen.length < count) {
        let best = null;
        let bestScore = -1;
        for (const cell of pool) {
            if (chosen.includes(cell)) continue;
            const gap = Math.min(...[...anchors, ...chosen].map((other) => map.distance(cell, other)));
            const score = gap + rng.next() * 4;
            if (score > bestScore) {
                best = cell;
                bestScore = score;
            }
        }
        if (best === null) throw new Error('迷宮空間不足，無法放置物件');
        chosen.push(best);
    }
    return chosen;
}

export function buildCandidate(level, seed, params = getLevelParams(level)) {
    const rng = createPRNG(seed);
    const rows = carveMaze(params.width, params.height, params.extraLoops, rng);
    const map = createMap(rows);
    const start = map.floor[rng.nextInt(0, map.floor.length - 1)];
    const others = map.floor.filter((cell) => cell !== start);
    const farthest = Math.max(...others.map((cell) => map.distance(start, cell)));
    const farCells = others.filter((cell) => map.distance(start, cell) >= farthest * 0.55);
    const ghostCells = pickSpread(map, farCells, [start], params.ghosts.length, rng);
    const open = others.filter((cell) => !ghostCells.includes(cell));
    const stars = pickSpread(map, open, [start], params.stars, rng);
    const free = open.filter((cell) => !stars.includes(cell));
    const itemCells = pickSpread(map, free, [start], params.items.length, rng);
    const ghosts = params.ghosts.map((kind, i) => {
        const definition = { kind, cell: ghostCells[i], rest: params.rest, phase: i };
        if (kind === 'patroller') {
            definition.route = [ghostCells[i], ...pickSpread(map, others, [ghostCells[i]], 2, rng)];
        }
        return definition;
    });
    const facing = DIRECTION_NAMES.find((name) => map.steps[start][name] !== -1);
    return {
        level,
        seed,
        rows,
        start,
        facing,
        stars,
        items: params.items.map((kind, i) => ({ kind, cell: itemCells[i] })),
        ghosts,
        effectTurns: params.effectTurns
    };
}

export function certify(candidate, map = createMap(candidate.rows)) {
    const solution = findSolution(candidate, map, GENERATION);
    if (!solution) return null;
    const final = replay(candidate, map, solution);
    return final?.status === 'won' ? solution : null;
}

export function difficultyGap(candidate, map) {
    const target = getLevelParams(candidate.level).casual;
    const gap = Math.abs(winRate(candidate, map, PLAYERS.casual, SCREENING.casualGames, candidate.seed) - target);
    if (gap > SCREENING.tolerance) return gap;
    const skilled = winRate(candidate, map, PLAYERS.skilled, SCREENING.skilledGames, candidate.seed);
    return skilled < SCREENING.skilledRate ? 1 : gap;
}

function finish(candidate, attempt, certified) {
    const solution = shortenSolution(candidate, createMap(candidate.rows), certified, PAR_SEARCH);
    return {
        ...candidate,
        attempt,
        fingerprint: hashSeed(JSON.stringify(candidate)),
        solution,
        par: Math.ceil(solution.length * GENERATION.parAllowance)
    };
}

export function generateLevel(level, { certifier = certify, screen = difficultyGap, seedFor = levelSeed } = {}) {
    const screened = SCREENED_ATTEMPTS[level - 1];
    const first = screened ?? 0;
    let closest = null;
    for (let attempt = first; attempt < first + GENERATION.maxAttempts; attempt++) {
        const candidate = buildCandidate(level, seedFor(level, attempt));
        const gap = attempt === screened ? 0 : screen(candidate, createMap(candidate.rows));
        if (gap > SCREENING.tolerance && gap >= (closest?.gap ?? Infinity)) continue;
        const certified = certifier(candidate);
        if (!certified) continue;
        if (gap <= SCREENING.tolerance) return finish(candidate, attempt, certified);
        closest = { candidate, attempt, certified, gap };
    }
    if (closest) return finish(closest.candidate, closest.attempt, closest.certified);
    throw new Error(`第 ${level} 關連續 ${GENERATION.maxAttempts} 個種子都無法驗證通關`);
}
