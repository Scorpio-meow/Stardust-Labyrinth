import { RULES } from './constants.js';
import { moveGhost } from './ghosts.js';

export function createState(level) {
    return {
        status: 'playing',
        turn: 0,
        player: level.start,
        facing: level.facing,
        stars: 2 ** level.stars.length - 1,
        items: 2 ** level.items.length - 1,
        freeze: 0,
        dispel: 0,
        sent: 0,
        caughtBy: -1,
        ghosts: level.ghosts.map((g) => ({ cell: g.cell, leg: 0, alert: 0, away: 0 }))
    };
}

export function countBits(mask) {
    let count = 0;
    for (let rest = mask; rest > 0; rest &= rest - 1) count++;
    return count;
}

export function canMove(map, state, action) {
    return action === 'wait' || map.steps[state.player][action] !== -1;
}

function resolveContact(level, state, events) {
    for (let i = 0; i < state.ghosts.length; i++) {
        const ghost = state.ghosts[i];
        if (ghost.away > 0 || ghost.cell !== state.player) continue;
        if (state.dispel === 0) {
            if (state.freeze > 0) continue;
            state.status = 'lost';
            state.caughtBy = i;
            events?.push({ type: 'caught', ghost: i });
            return;
        }
        state.ghosts[i] = { cell: level.ghosts[i].cell, leg: 0, alert: 0, away: RULES.awayTurns };
        state.sent++;
        events?.push({ type: 'dispelled', ghost: i, cell: state.player });
    }
}

function collect(level, state, events) {
    const star = level.stars.indexOf(state.player);
    if (star !== -1 && state.stars & (1 << star)) {
        state.stars &= ~(1 << star);
        events?.push({ type: 'star', cell: state.player, left: countBits(state.stars) });
    }
    const item = level.items.findIndex((it) => it.cell === state.player);
    if (item !== -1 && state.items & (1 << item)) {
        state.items &= ~(1 << item);
        const { kind } = level.items[item];
        state[kind] = level.effectTurns;
        events?.push({ type: 'item', kind, cell: state.player, turns: level.effectTurns });
    }
}

function moveGhosts(level, map, state, events) {
    for (let i = 0; i < state.ghosts.length; i++) {
        const ghost = state.ghosts[i];
        const definition = level.ghosts[i];
        if (ghost.away > 0) {
            const blocked = ghost.away === 1 && map.distance(state.player, ghost.cell) < RULES.returnClearance;
            if (blocked) continue;
            state.ghosts[i] = { ...ghost, away: ghost.away - 1 };
            if (ghost.away === 1) events?.push({ type: 'returned', ghost: i });
            continue;
        }
        if (state.freeze > 0) continue;
        const moved = moveGhost(map, definition, ghost, {
            player: state.player,
            facing: state.facing,
            turn: state.turn,
            dispelled: state.dispel > 0
        });
        if (moved.alert > 0 && ghost.alert === 0) events?.push({ type: 'alert', ghost: i });
        state.ghosts[i] = moved;
    }
}

export function advance(level, map, previous, action, events = null) {
    if (previous.status !== 'playing' || !canMove(map, previous, action)) return previous;
    const state = { ...previous, ghosts: previous.ghosts.slice(), turn: previous.turn + 1 };
    if (action !== 'wait') {
        state.player = map.steps[previous.player][action];
        state.facing = action;
    }
    resolveContact(level, state, events);
    if (state.status !== 'playing') return state;
    collect(level, state, events);
    if (state.stars === 0) {
        state.status = 'won';
        events?.push({ type: 'won' });
        return state;
    }
    moveGhosts(level, map, state, events);
    resolveContact(level, state, events);
    if (state.status !== 'playing') return state;
    for (const kind of ['freeze', 'dispel']) {
        if (state[kind] === 0) continue;
        state[kind]--;
        if (state[kind] === 0) events?.push({ type: 'effectEnd', kind });
    }
    return state;
}
