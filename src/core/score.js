import { SCORING } from './constants.js';
import { countBits } from './rules.js';

export function scoreRun(level, state) {
    const collected = level.stars.length - countBits(state.stars);
    const base = collected * SCORING.star + state.sent * SCORING.dispelled;
    if (state.status !== 'won') return base;
    return base + SCORING.clear + Math.max(0, level.par * 2 - state.turn) * SCORING.turnSaved;
}

export function rankRun(level, state) {
    if (state.status !== 'won') return null;
    if (state.turn <= level.par) return 'S';
    if (state.turn <= level.par * 1.5) return 'A';
    return 'B';
}
