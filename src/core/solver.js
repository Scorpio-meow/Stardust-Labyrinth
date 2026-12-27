import { ACTIONS, DIRECTION_NAMES } from './constants.js';
import { createPRNG } from './prng.js';
import { advance, canMove, countBits, createState } from './rules.js';

function hashState(state) {
    let hash = Math.imul(state.player + 1, 0x9e3779b1);
    const mix = (value) => {
        hash = Math.imul(hash ^ value, 0x85ebca6b);
        hash ^= hash >>> 13;
    };
    mix(state.stars);
    mix(state.items | (state.freeze << 4) | (state.dispel << 9) | (DIRECTION_NAMES.indexOf(state.facing) << 14));
    for (const ghost of state.ghosts) {
        mix(ghost.cell | (ghost.leg << 9) | (ghost.alert << 12) | (ghost.away << 16));
    }
    return Math.imul(hash, 0xc2b2ae35) ^ (hash >>> 16);
}

function danger(map, state, reach) {
    if (state.freeze > 0 || state.dispel > 0) return 0;
    let total = 0;
    for (const ghost of state.ghosts) {
        if (ghost.away > 0) continue;
        total += Math.max(0, reach - map.distance(state.player, ghost.cell));
    }
    return total;
}

function rateByNearestStar(level, map) {
    return (state) => {
        let nearest = Infinity;
        for (let i = 0; i < level.stars.length; i++) {
            if (!(state.stars & (1 << i))) continue;
            nearest = Math.min(nearest, map.distance(state.player, level.stars[i]));
        }
        return countBits(state.stars) * 30 + nearest + danger(map, state, 4);
    };
}

export function createTour(stars, map) {
    const count = stars.length;
    const shortest = new Uint16Array((1 << count) * count);
    const lengthFrom = (cell, mask) => {
        let best = Infinity;
        for (let i = 0; i < count; i++) {
            if (mask & (1 << i)) best = Math.min(best, map.distance(cell, stars[i]) + shortest[mask * count + i]);
        }
        return best;
    };
    for (let mask = 1; mask < 1 << count; mask++) {
        for (let i = 0; i < count; i++) {
            const rest = mask & ~(1 << i);
            if (rest !== mask && rest !== 0) shortest[mask * count + i] = lengthFrom(stars[i], rest);
        }
    }
    return lengthFrom;
}

export function findSolution(level, map, { beamWidth, maxTurns, perSpot = beamWidth, rate = rateByNearestStar(level, map) }) {
    if (level.stars.some((cell) => map.distance(level.start, cell) === -1)) return null;
    let beam = [{ state: createState(level), action: null, parent: null, cost: 0 }];
    for (let turn = 0; turn < maxTurns && beam.length > 0; turn++) {
        const seen = new Set();
        const candidates = [];
        for (const node of beam) {
            for (const action of ACTIONS) {
                if (!canMove(map, node.state, action)) continue;
                const state = advance(level, map, node.state, action);
                if (state.status === 'lost') continue;
                const child = { state, action, parent: node, cost: 0 };
                if (state.status === 'won') return collectActions(child);
                const key = hashState(state);
                if (seen.has(key)) continue;
                seen.add(key);
                child.cost = rate(state);
                if (child.cost < Infinity) candidates.push(child);
            }
        }
        candidates.sort((a, b) => a.cost - b.cost);
        beam = pickBeam(candidates, map.size, beamWidth, perSpot);
    }
    return null;
}

function pickBeam(candidates, mapSize, beamWidth, perSpot) {
    if (perSpot >= beamWidth) return candidates.slice(0, beamWidth);
    const beam = [];
    const crowd = new Map();
    for (const candidate of candidates) {
        const spot = candidate.state.stars * mapSize + candidate.state.player;
        const count = crowd.get(spot) ?? 0;
        if (count >= perSpot) continue;
        crowd.set(spot, count + 1);
        beam.push(candidate);
        if (beam.length === beamWidth) break;
    }
    return beam;
}

export function shortenSolution(level, map, solution, { beamWidth, perSpot, reach, caution, jitters }) {
    const tour = createTour(level.stars, map);
    const rng = createPRNG(level.seed);
    let best = solution;
    for (const jitter of jitters) {
        const limit = best.length;
        const rate = (state) => {
            const left = tour(state.player, state.stars);
            if (state.turn + left >= limit) return Infinity;
            return left + danger(map, state, reach) * caution + rng.next() * jitter;
        };
        best = findSolution(level, map, { beamWidth, perSpot, maxTurns: limit - 1, rate }) ?? best;
    }
    return best;
}

function collectActions(node) {
    const actions = [];
    for (let current = node; current.parent; current = current.parent) actions.push(current.action);
    return actions.reverse();
}

export function replay(level, map, actions) {
    let state = createState(level);
    for (const action of actions) {
        const next = advance(level, map, state, action);
        if (next === state) return null;
        state = next;
    }
    return state;
}
