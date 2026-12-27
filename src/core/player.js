import { ACTIONS } from './constants.js';
import { createPRNG } from './prng.js';
import { advance, canMove, countBits, createState } from './rules.js';

export const PLAYERS = {
    casual: { depth: 3, width: 200, slip: 0.03 },
    skilled: { depth: 9, width: 60, slip: 0 }
};

const TURN_LIMIT = 400;

function appeal(level, map, state, rng) {
    let nearest = Infinity;
    for (let i = 0; i < level.stars.length; i++) {
        if (state.stars & (1 << i)) nearest = Math.min(nearest, map.distance(state.player, level.stars[i]));
    }
    let danger = 0;
    if (state.freeze === 0 && state.dispel === 0) {
        for (const ghost of state.ghosts) {
            if (ghost.away === 0) danger += Math.max(0, 3 - map.distance(state.player, ghost.cell)) * 4;
        }
    }
    return -countBits(state.stars) * 30 - nearest - danger + rng.next() * 0.5;
}

function chooseAction(level, map, root, { depth, width }, rng) {
    let beam = [{ state: root, first: null, value: 0 }];
    let best = 'wait';
    for (let step = 0; step < depth; step++) {
        const next = [];
        for (const { state, first } of beam) {
            for (const action of ACTIONS) {
                if (!canMove(map, state, action)) continue;
                const reached = advance(level, map, state, action);
                if (reached.status === 'won') return first ?? action;
                if (reached.status === 'lost') continue;
                next.push({ state: reached, first: first ?? action, value: appeal(level, map, reached, rng) });
            }
        }
        if (next.length === 0) break;
        next.sort((a, b) => b.value - a.value);
        beam = next.slice(0, width);
        best = beam[0].first;
    }
    return best;
}

export function playGame(level, map, player, rng) {
    let state = createState(level);
    while (state.status === 'playing' && state.turn < TURN_LIMIT) {
        let action = chooseAction(level, map, state, player, rng);
        if (rng.next() < player.slip) {
            const legal = ACTIONS.filter((name) => canMove(map, state, name));
            action = legal[rng.nextInt(0, legal.length - 1)];
        }
        state = advance(level, map, state, action);
    }
    return state;
}

export function winRate(level, map, player, games, seed) {
    const rng = createPRNG(seed);
    let wins = 0;
    for (let i = 0; i < games; i++) wins += playGame(level, map, player, rng).status === 'won';
    return wins / games;
}
