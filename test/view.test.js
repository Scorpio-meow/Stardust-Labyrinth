import { describe, expect, test } from 'bun:test';
import { createState } from '../src/core/rules.js';
import { StageRenderer, ghostOffsets } from '../src/render/stage.js';
import { formatDuration } from '../src/ui/dom.js';
import { Announcer, placeToast } from '../src/ui/hud.js';
import { fakeContext, installDom } from './dom.js';
import { levelFrom } from './helpers.js';

const at = (cell, away = 0) => ({ cell, away, leg: 0, alert: 0 });

function createRenderer(overrides) {
    const { level, map } = levelFrom(['#####', '#@.*#', '#G..#', '#####']);
    const renderer = Object.create(StageRenderer.prototype);
    return Object.assign(renderer, {
        ctx: fakeContext(), canvas: {}, walls: {}, level, map, positions: [], rings: [], particles: [], arrivals: [], bumped: null,
        pace: { ms: 110, arriveMs: 65, ease: (t) => t }, tweenStart: 0, frame: 1, lastTime: 0, active: true, reducedMotion: false, ...overrides
    });
}

function drawOrder(state) {
    const renderer = createRenderer({ reducedMotion: true });
    const calls = [];
    renderer.at = (x, y) => calls.push([x, y]);
    renderer.setState({ ...createState(renderer.level), ...state }, null);
    renderer.draw(0);
    return calls;
}

describe('同格顯示', () => {
    test('不同格的幽靈留在格子中央，同格的幽靈左右錯開', () => {
        expect(ghostOffsets({ player: 1, ghosts: [at(5), at(6)] })).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
        const [left, right] = ghostOffsets({ player: 1, ghosts: [at(5), at(5)] });
        expect(left.x).toBeLessThan(0);
        expect(right.x).toBe(-left.x);
        expect(ghostOffsets({ player: 1, ghosts: [at(5, 3), at(5)] })).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
    });

    test('與玩家同格的幽靈會從玩家後方露出來，彼此位置不同且不超出通道', () => {
        for (let count = 1; count <= 4; count++) {
            const offsets = ghostOffsets({ player: 5, ghosts: Array.from({ length: count }, () => at(5)) });
            expect(new Set(offsets.map(({ x }) => x.toFixed(3))).size).toBe(count);
            for (const { x, y } of offsets) {
                expect(Math.abs(y)).toBeGreaterThanOrEqual(0.3);
                expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.35);
            }
        }
        expect(ghostOffsets({ player: 5, ghosts: [at(5, 4)] })[0].y).toBeLessThan(0);
    });

    test('玩家最後畫，而且維持在格子中央', () => {
        const start = 6;
        const calls = drawOrder({ player: start, freeze: 3, ghosts: [at(start)] });
        expect(calls.at(-1)).toEqual([1, 1]);
        expect(calls.at(-2)).not.toEqual([1, 1]);
    });
});

describe('移動動畫', () => {
    const walk = (pace, elapsed) => {
        const renderer = createRenderer();
        const state = createState(renderer.level);
        renderer.setState(state, null);
        renderer.draw(performance.now());
        renderer.setState({ ...state, player: state.player + 1, stars: 0 }, pace);
        const picked = [];
        renderer.pickUp(renderer.level.stars[0], () => picked.push('burst'));
        renderer.draw(renderer.tweenStart + elapsed);
        return { x: renderer.positions[0].x, picked: picked.length };
    };

    test('單步先快後慢，連走時等速', () => {
        expect(walk('step', 55).x).toBeCloseTo(1.875, 3);
        expect(walk('steady', 65).x).toBeCloseTo(1.5, 3);
        expect(walk('steady', 130).x).toBe(2);
    });

    test('撿取效果等角色快到才出現', () => {
        expect([walk('step', 50).picked, walk('step', 70).picked]).toEqual([0, 1]);
        expect([walk('steady', 90).picked, walk('steady', 110).picked]).toEqual([0, 1]);
        const still = createRenderer({ reducedMotion: true });
        still.setState(createState(still.level));
        let picked = 0;
        still.pickUp(0, () => picked++);
        expect(picked).toBe(1);
    });

    test('撞牆時角色往牆的方向輕碰一下再回來，減少動態時不移動', () => {
        const renderer = createRenderer();
        renderer.setState(createState(renderer.level), null);
        renderer.draw(performance.now());
        renderer.bump('left');
        const { at } = renderer.bumped;
        const nudge = renderer.drawBump(at + 85);
        expect(nudge.x).toBeCloseTo(-0.1, 3);
        expect(Math.abs(nudge.y)).toBe(0);
        renderer.reducedMotion = true;
        expect(Math.abs(renderer.drawBump(at + 85).x)).toBe(0);
        expect(renderer.drawBump(at + 171)).toEqual({ x: 0, y: 0 });
        expect(renderer.bumped).toBeNull();
    });

    test('待機時每秒約畫 30 次，有變化時立刻畫', () => {
        const originalFrame = globalThis.requestAnimationFrame;
        let queued = null;
        globalThis.requestAnimationFrame = (callback) => {
            queued = callback;
            return 1;
        };
        try {
            const renderer = createRenderer({ frame: 0, cell: 20 });
            let draws = 0;
            const draw = renderer.draw;
            renderer.draw = (time) => {
                draws++;
                draw.call(renderer, time);
            };
            renderer.setState(createState(renderer.level), null);
            let time = 1000;
            for (let i = 0; i < 60; i++) queued(time += 1000 / 60);
            expect(draws).toBeGreaterThanOrEqual(29);
            expect(draws).toBeLessThanOrEqual(32);
            const before = draws;
            renderer.invalidate();
            queued(time += 1);
            expect(draws).toBe(before + 1);
        } finally {
            globalThis.requestAnimationFrame = originalFrame;
        }
    });
});

describe('時間', () => {
    test('超過一小時改用時分秒', () => {
        expect([5000, 65000, 3599000, 3725000].map(formatDuration)).toEqual(['0:05', '1:05', '59:59', '1:02:05']);
    });
});

describe('提示位置', () => {
    test('顯示在玩家的另一側', () => {
        expect(placeToast({ above: 200, below: 60 }, 80)).toEqual({ side: 'above', spill: 0 });
        expect(placeToast({ above: 60, below: 200 }, 80)).toEqual({ side: 'below', spill: 0 });
    });

    test('連走時短暫保留，但走到提示底下就會消失', () => {
        const page = installDom({ width: 288, height: 282, stored: {} });
        try {
            const announcer = new Announcer();
            const shown = () => page.el('toast-region').children.length;
            announcer.toast('凝霜', { above: 200, below: 40 }, { keepMs: 60000 });
            announcer.stepToast({ above: 160, below: 80 });
            expect(shown()).toBe(1);
            announcer.stepToast({ above: 40, below: 200 });
            expect(shown()).toBe(0);
            announcer.toast('偵測', { above: 200, below: 40 });
            announcer.stepToast({ above: 200, below: 40 });
            expect(shown()).toBe(0);
        } finally {
            page.restore();
        }
    });

    test('空間不夠時往迷宮外側移，不會蓋到玩家', () => {
        expect(placeToast({ above: 130.4, below: 130.4 }, 153)).toEqual({ side: 'below', spill: 23 });
    });

    test('可用空間從玩家那一格的邊緣算起', () => {
        const { level, map, state } = levelFrom(['#####', '#@..#', '#..*#', '#...#', '#####']);
        const room = (player) => StageRenderer.prototype.roomAround.call({ map, level, state: { ...state, player }, offsetY: 10, cell: 40, height: 180 }, []);
        expect(room(6)).toEqual({ above: 30, below: 110 });
        expect(room(16)).toEqual({ above: 110, below: 30 });
    });

    test('介紹新角色時，提示會同時避開玩家與新角色', () => {
        const { level, map } = levelFrom(['#####', '#G..#', '#...#', '#@..#', '#...#', '#...#', '#####']);
        const view = { map, state: { player: level.start }, offsetY: 0, cell: 40, height: 280 };
        const room = (cells) => StageRenderer.prototype.roomAround.call(view, cells);
        expect(placeToast(room([]), 60).side).toBe('below');
        expect(room([level.ghosts[0].cell])).toEqual({ above: 20, below: 140 });
        expect(room([map.size - map.width - 2])).toEqual({ above: 100, below: 60 });
    });
});
