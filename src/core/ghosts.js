import { RULES } from './constants.js';
import { stepAway, stepToward } from './maze.js';

export function projectPath(map, cell, facing, count) {
    let current = cell;
    let previous = -1;
    let heading = facing;
    for (let i = 0; i < count; i++) {
        let next = map.steps[current][heading];
        if (next === -1) {
            const exits = map.neighbors[current].filter((n) => n !== previous);
            if (i === 0 || exits.length !== 1) break;
            next = exits[0];
            heading = Object.keys(map.steps[current]).find((name) => map.steps[current][name] === next);
        }
        previous = current;
        current = next;
    }
    return current;
}

export function interceptTarget(map, ghostCell, player, facing) {
    const distance = map.distance(player, ghostCell);
    if (distance !== -1 && distance <= RULES.interceptCloseRange) return player;
    const target = projectPath(map, player, facing, RULES.interceptSteps);
    return target === ghostCell ? player : target;
}

export function canSee(map, from, to, range) {
    const dx = map.xOf(to) - map.xOf(from);
    const dy = map.yOf(to) - map.yOf(from);
    if (dx !== 0 && dy !== 0) return false;
    const length = Math.abs(dx) + Math.abs(dy);
    return length <= range && map.distance(from, to) === length;
}

export function restsOnTurn(definition, turn, dispelled) {
    if (dispelled) return turn % RULES.fleeRest !== 0;
    return (turn + definition.phase) % definition.rest === 0;
}

function movePatroller(map, definition, ghost, player) {
    const seen = canSee(map, ghost.cell, player, RULES.patrolSight);
    const alert = seen ? RULES.patrolAlertTurns : Math.max(0, ghost.alert - 1);
    if (alert > 0) return { ...ghost, alert, cell: stepToward(map, ghost.cell, player) };
    const leg = ghost.cell === definition.route[ghost.leg]
        ? (ghost.leg + 1) % definition.route.length
        : ghost.leg;
    return { ...ghost, alert, leg, cell: stepToward(map, ghost.cell, definition.route[leg]) };
}

export function moveGhost(map, definition, ghost, { player, facing, turn, dispelled }) {
    if (restsOnTurn(definition, turn, dispelled)) return ghost;
    if (dispelled) return { ...ghost, cell: stepAway(map, ghost.cell, player) };
    switch (definition.kind) {
        case 'chaser':
            return { ...ghost, cell: stepToward(map, ghost.cell, player) };
        case 'interceptor':
            return { ...ghost, cell: stepToward(map, ghost.cell, interceptTarget(map, ghost.cell, player, facing)) };
        case 'patroller':
            return movePatroller(map, definition, ghost, player);
        default:
            throw new Error(`未知的幽靈種類: ${definition.kind}`);
    }
}
