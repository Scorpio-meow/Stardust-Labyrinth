import { DIRECTIONS, DIRECTION_NAMES, GHOST_KINDS, ITEM_KINDS } from './constants.js';
import { countBits } from './rules.js';

export function bearing(map, from, to) {
    const dx = map.xOf(to) - map.xOf(from);
    const dy = map.yOf(to) - map.yOf(from);
    const horizontal = dx === 0 ? '' : dx < 0 ? '左' : '右';
    const vertical = dy === 0 ? '' : dy < 0 ? '上' : '下';
    return horizontal + vertical ? `${horizontal}${vertical}方` : '同一格';
}

export function firstStep(map, from, to) {
    return DIRECTION_NAMES.find((name) => {
        const next = map.steps[from][name];
        return next !== -1 && map.distance(next, to) === map.distance(from, to) - 1;
    }) ?? null;
}

function describeNearest(map, player, label, cells) {
    if (cells.length === 0) return '';
    const nearest = cells.reduce((a, b) => (map.distance(player, b) < map.distance(player, a) ? b : a));
    const step = firstStep(map, player, nearest);
    const lead = step ? `，先往${DIRECTIONS[step].label}` : '';
    return `最近的${label}在${bearing(map, player, nearest)} ${map.distance(player, nearest)} 步${lead}。`;
}

function describeGhost(map, state, definition, ghost) {
    const { name } = GHOST_KINDS[definition.kind];
    if (ghost.away > 0) return `${name}暫時離場。`;
    if (ghost.cell === state.player) return `${name}和你在同一格。`;
    const note = ghost.alert > 0 ? '，已經發現你' : '';
    return `${name}在${bearing(map, state.player, ghost.cell)} ${map.distance(state.player, ghost.cell)} 步${note}。`;
}

export function describeSurroundings(level, map, state) {
    const exits = DIRECTION_NAMES.filter((name) => map.steps[state.player][name] !== -1);
    const parts = [`可以往${exits.map((name) => DIRECTIONS[name].label).join('、')}走。`];
    parts.push(describeNearest(map, state.player, '星塵', level.stars.filter((_, i) => state.stars & (1 << i))));
    level.items.forEach((item, i) => {
        if (state.items & (1 << i)) {
            parts.push(describeNearest(map, state.player, `道具${ITEM_KINDS[item.kind].name}`, [item.cell]));
        }
    });
    level.ghosts.forEach((definition, i) => parts.push(describeGhost(map, state, definition, state.ghosts[i])));
    for (const kind of Object.keys(ITEM_KINDS)) {
        if (state[kind] > 0) parts.push(`${ITEM_KINDS[kind].name}還有 ${state[kind]} 回合。`);
    }
    parts.push(`剩下 ${countBits(state.stars)} 顆星塵。`);
    return parts.join('');
}
