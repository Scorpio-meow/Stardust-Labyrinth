import { describe, expect, test } from 'bun:test';
import { ITEM_KINDS, RULES } from '../src/core/constants.js';
import { interceptTarget, projectPath, restsOnTurn } from '../src/core/ghosts.js';
import { stepToward } from '../src/core/maze.js';
import { advance } from '../src/core/rules.js';
import { levelFrom } from './helpers.js';

function run({ level, map, state }, actions) {
    const events = [];
    let current = state;
    for (const action of actions) current = advance(level, map, current, action, events);
    return { state: current, events };
}

const patroller = (cell, route) => ({ kind: 'patroller', cell, rest: 1000, phase: 0, route });

describe('碰撞', () => {
    test('回歸：走到幽靈格立刻判輸，不會先撿走格子上的最後一顆星塵', () => {
        const setup = levelFrom(['#####', '#@*.#', '#####'], { ghosts: [{ kind: 'chaser', cell: 7, rest: 1000, phase: 0 }] });
        const { state, events } = run(setup, ['right']);
        expect(state.status).toBe('lost');
        expect(state.caughtBy).toBe(0);
        expect(state.stars).toBe(1);
        expect(events).toEqual([{ type: 'caught', ghost: 0 }]);
    });

    test('回歸：走到幽靈格立刻判輸，不會先撿起格子上的道具', () => {
        const setup = levelFrom(['######', '#@F.*#', '######'], { ghosts: [{ kind: 'chaser', cell: 8, rest: 1000, phase: 0 }] });
        const { state } = run(setup, ['right']);
        expect(state.status).toBe('lost');
        expect(state.items).toBe(1);
    });

    test('幽靈走到玩家格子判輸', () => {
        expect(run(levelFrom(['######', '#@G.*#', '######']), ['wait']).state.status).toBe('lost');
    });

    test('撿到最後一顆星塵立刻過關，幽靈不再移動', () => {
        const { state } = run(levelFrom(['#####', '#@*G#', '#####']), ['right']);
        expect(state.status).toBe('won');
        expect(state.ghosts[0].cell).toBe(8);
    });

    test('撞牆不消耗回合', () => {
        const setup = levelFrom(['#####', '#@*G#', '#####']);
        expect(advance(setup.level, setup.map, setup.state, 'up')).toBe(setup.state);
    });

    test('結束後不再接受動作', () => {
        const setup = levelFrom(['#####', '#@*G#', '#####']);
        const { state } = run(setup, ['right']);
        expect(advance(setup.level, setup.map, state, 'left')).toBe(state);
    });
});

describe('幽靈性格', () => {
    test('回歸：玩家站著不動時，追獵者繞過牆壁也會抓到人', () => {
        const setup = levelFrom([
            '#########',
            '#@#.....#',
            '#.#.###.#',
            '#.#G#*#.#',
            '#.#####.#',
            '#.......#',
            '#########'
        ]);
        const distance = setup.map.distance(setup.level.ghosts[0].cell, setup.level.start);
        const { state } = run(setup, Array(distance).fill('wait'));
        expect(state.status).toBe('lost');
        expect(state.turn).toBe(distance);
    });

    test('攔截者瞄準玩家前方 4 格，靠近時改追玩家', () => {
        const { map } = levelFrom(['###########', '#@.......*#', '###########']);
        expect(projectPath(map, 12, 'right', RULES.interceptSteps)).toBe(16);
        expect(interceptTarget(map, 20, 12, 'right')).toBe(16);
        expect(interceptTarget(map, 14, 12, 'right')).toBe(12);
    });

    test('攔截者的預判會沿著轉角走，不會穿牆', () => {
        const { map } = levelFrom(['######', '#@..##', '###.##', '###.*#', '######']);
        expect(projectPath(map, 7, 'right', 4)).toBe(21);
    });

    test('攔截者與追獵者會走不同方向', () => {
        const { map, level } = levelFrom([
            '#########',
            '#.@....*#',
            '#.#####.#',
            '#...G...#',
            '#########'
        ]);
        const ghost = level.ghosts[0].cell;
        expect(stepToward(map, ghost, level.start)).toBe(ghost - 1);
        expect(stepToward(map, ghost, interceptTarget(map, ghost, level.start, 'right'))).toBe(ghost + 1);
    });

    test('玩家轉向後，攔截者實際走的方向會跟著改變', () => {
        const setup = levelFrom([
            '#########',
            '#...@...#',
            '#.#####.#',
            '#...G..*#',
            '#########'
        ]);
        setup.level.ghosts[0].kind = 'interceptor';
        const ghost = setup.level.ghosts[0].cell;
        const right = run(setup, ['right']).state;
        const left = run(setup, ['left']).state;
        expect([right.facing, right.ghosts[0].cell]).toEqual(['right', ghost + 1]);
        expect([left.facing, left.ghosts[0].cell]).toEqual(['left', ghost - 1]);
        const chased = levelFrom(['#########', '#..@....#', '#.#####.#', '#...G..*#', '#########']);
        const chaser = run(chased, ['right']).state.ghosts[0].cell;
        chased.level.ghosts[0].kind = 'interceptor';
        expect(run(chased, ['right']).state.ghosts[0].cell).not.toBe(chaser);
    });

    test('巡邏者沒看到玩家時沿路線往返', () => {
        const rows = ['#######', '#@...*#', '#.#####', '#.....#', '#######'];
        const setup = levelFrom(rows, { ghosts: [patroller(24, [24, 26])] });
        const cells = [];
        let { state } = setup;
        for (let i = 0; i < 4; i++) {
            state = advance(setup.level, setup.map, state, 'wait');
            cells.push(state.ghosts[0].cell);
        }
        expect(cells).toEqual([25, 26, 25, 24]);
        expect(state.ghosts[0].alert).toBe(0);
    });

    test('巡邏者在直線上看到玩家才開始追', () => {
        const setup = levelFrom(['########', '#@....*#', '########'], { ghosts: [patroller(13, [13, 14])] });
        const { state, events } = run(setup, ['wait']);
        expect(events).toContainEqual({ type: 'alert', ghost: 0 });
        expect(state.ghosts[0].cell).toBe(12);
    });

    test('巡邏者隔著牆或超過視野都看不到玩家', () => {
        const walled = levelFrom(['#######', '#@#..*#', '#.#.###', '#...###', '#######'], { ghosts: [patroller(10, [10, 11])] });
        expect(run(walled, ['wait']).events).toEqual([]);
        const corridor = (cell) => levelFrom(['###########', '#@.......*#', '###########'], { ghosts: [patroller(cell, [cell, cell + 1])] });
        const start = 12;
        expect(run(corridor(start + RULES.patrolSight), ['wait']).events).toEqual([{ type: 'alert', ghost: 0 }]);
        expect(run(corridor(start + RULES.patrolSight + 1), ['wait']).events).toEqual([]);
    });

    test('巡邏者看不到玩家後，警戒倒數完就回去巡邏', () => {
        const setup = levelFrom(['#######', '#@#..*#', '#.#.###', '#...###', '#######'], { ghosts: [patroller(11, [11, 10])] });
        let state = { ...setup.state, ghosts: [{ ...setup.state.ghosts[0], alert: 3 }] };
        const alerts = [];
        for (let i = 0; i < 4; i++) {
            state = advance(setup.level, setup.map, { ...state, ghosts: [{ ...state.ghosts[0], cell: 11 }] }, 'wait');
            alerts.push(state.ghosts[0].alert);
        }
        expect(alerts).toEqual([2, 1, 0, 0]);
    });

    test('幽靈每隔固定回合休息一次', () => {
        const setup = levelFrom(['##########', '#@......G#', '#.######*#', '##########'], {
            ghosts: [{ kind: 'chaser', cell: 18, rest: 3, phase: 0 }]
        });
        const cells = [1, 2, 3, 4].map((n) => run(setup, Array(n).fill('wait')).state.ghosts[0].cell);
        expect(cells).toEqual([17, 16, 16, 15]);
    });
});

describe('道具', () => {
    test('每種道具都有對應的效果', () => {
        expect(Object.keys(ITEM_KINDS)).toEqual(['freeze', 'dispel']);
    });

    test('凝霜讓幽靈停住指定回合數，期間可以穿過', () => {
        const setup = levelFrom(['#########', '#@FG...*#', '#########']);
        const frozen = run(setup, ['right', 'right', 'right']);
        expect(frozen.state.status).toBe('playing');
        expect(frozen.state.freeze).toBe(1);
        expect(frozen.state.ghosts[0].cell).toBe(12);
        const thawed = run(setup, ['right', 'right', 'right', 'right']);
        expect(thawed.state.freeze).toBe(0);
        expect(thawed.state.ghosts[0].cell).toBe(12);
        expect(thawed.events).toContainEqual({ type: 'effectEnd', kind: 'freeze' });
        expect(run(setup, ['right', 'right', 'right', 'right', 'wait']).state.ghosts[0].cell).toBe(13);
    });

    test('凝霜結束時還和幽靈重疊，下一回合會被抓', () => {
        const setup = levelFrom(['#########', '#@FG...*#', '#########']);
        const { state } = run(setup, ['right', 'right', 'wait', 'wait']);
        expect(state.status).toBe('playing');
        expect(advance(setup.level, setup.map, state, 'wait').status).toBe('lost');
    });

    test('回歸：驅散期間不論幽靈原本何時休息，都會每 2 回合逃開一步', () => {
        for (const kind of ['chaser', 'interceptor', 'patroller']) {
            for (const rest of [2, 3, 4, 5, 6]) {
                for (const phase of [0, 1, 2, 3]) {
                    const setup = levelFrom(['############', '#@..G.....*#', '############']);
                    setup.level.ghosts = [{ kind, cell: 16, rest, phase, route: [16, 17] }];
                    const fleeing = { ...setup.state, dispel: 6 };
                    const { state } = run({ ...setup, state: fleeing }, Array(6).fill('wait'));
                    expect(state.ghosts[0].cell).toBe(19);
                }
            }
        }
    });

    test('閉眼預告與幽靈下一回合是否移動一致', () => {
        for (const dispel of [0, 6]) {
            const setup = levelFrom(['############', '#@..G.....*#', '############']);
            setup.level.ghosts[0].rest = 3;
            let state = { ...setup.state, dispel };
            for (let i = 0; i < 3; i++) {
                const resting = restsOnTurn(setup.level.ghosts[0], state.turn + 1, state.dispel > 0);
                const next = advance(setup.level, setup.map, state, 'wait');
                expect(next.ghosts[0].cell === state.ghosts[0].cell).toBe(resting);
                state = next;
            }
        }
    });

    test('凝霜與驅散同時生效時，幽靈不動，碰到仍會趕走', () => {
        const setup = levelFrom(['########', '#@G...*#', '########']);
        const both = { ...setup.state, freeze: 3, dispel: 3 };
        expect(run({ ...setup, state: both }, ['wait']).state.ghosts[0].cell).toBe(10);
        const hit = run({ ...setup, state: both }, ['right']);
        expect(hit.state.status).toBe('playing');
        expect(hit.state.sent).toBe(1);
        expect(hit.events).toEqual([{ type: 'dispelled', ghost: 0, cell: 10 }]);
    });

    test('驅散期間被碰到的幽靈會離場，再從起點回來', () => {
        const setup = levelFrom(['##########', '#@D.G#...#', '######.#.#', '#*.......#', '##########']);
        const hit = run(setup, ['right', 'right', 'right']);
        expect(hit.state.sent).toBe(1);
        expect(hit.state.ghosts[0].away).toBeGreaterThan(0);
        expect(hit.events).toContainEqual({ type: 'dispelled', ghost: 0, cell: 14 });
        const parked = run(setup, ['right', 'right', 'right', ...Array(20).fill('wait')]);
        expect(parked.state.status).toBe('playing');
        expect(parked.state.ghosts[0].away).toBe(1);
        const left = run(setup, ['right', 'right', 'right', ...Array(12).fill('wait'), 'left', 'left', 'left']);
        expect(left.events).toContainEqual({ type: 'returned', ghost: 0 });
    });
});
