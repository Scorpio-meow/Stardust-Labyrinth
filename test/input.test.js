import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { HOLD_STEP_MS } from '../src/core/constants.js';
import { InputController } from '../src/ui/input.js';
import { installDom } from './dom.js';

describe('按住連走', () => {
    let page;
    let button;
    let moves;
    let blocked;
    let commands;

    beforeEach(() => {
        jest.useFakeTimers();
        page = installDom({ width: 100, height: 100, stored: {} });
        moves = [];
        commands = [];
        blocked = false;
        button = Object.assign(page.el('up'), { setPointerCapture: () => {} });
        button.dataset.move = 'up';
        new InputController({
            surface: page.el('surface'),
            pad: { querySelectorAll: () => [button] },
            onMove: (action, isHeld) => moves.push([action, isHeld, performance.now()]),
            onCommand: (command) => commands.push(command),
            isBlocked: () => blocked
        }).bind();
    });

    afterEach(() => {
        jest.useRealTimers();
        page.restore();
    });

    const wait = (ms) => jest.advanceTimersByTime(ms);

    const key = (type, code, extra = {}) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key: code, ...extra }));
    const averageGap = () => {
        const held = moves.filter(([, isHeld]) => isHeld).map(([, , at]) => at);
        return (held.at(-1) - held[0]) / (held.length - 1);
    };

    test('單次按鍵只走一步，系統開始重複後改用固定間隔', () => {
        key('keydown', 'ArrowUp');
        wait(20);
        expect(moves.map(([action, isHeld]) => [action, isHeld])).toEqual([['up', false]]);
        for (let i = 0; i < 16; i++) {
            key('keydown', 'ArrowUp', { repeat: true });
            wait(33);
        }
        key('keyup', 'ArrowUp');
        const count = moves.length;
        expect(count).toBeGreaterThanOrEqual(4);
        expect(averageGap()).toBeCloseTo(HOLD_STEP_MS, 6);
        wait(HOLD_STEP_MS + 40);
        expect(moves.length).toBe(count);
    });

    test('畫面上的方向鈕使用同一個間隔，放開就停', () => {
        button.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0, pointerId: 7 }));
        wait(700);
        button.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 7 }));
        const count = moves.length;
        expect(moves[0][1]).toBe(false);
        expect(averageGap()).toBeCloseTo(HOLD_STEP_MS, 6);
        wait(HOLD_STEP_MS + 40);
        expect(moves.length).toBe(count);
    });

    test('暫停或結算時停止連走，恢復後要重新按', () => {
        key('keydown', 'ArrowUp');
        key('keydown', 'ArrowUp', { repeat: true });
        blocked = true;
        wait(HOLD_STEP_MS + 30);
        blocked = false;
        const count = moves.length;
        key('keydown', 'ArrowUp', { repeat: true });
        wait(HOLD_STEP_MS + 30);
        expect(moves.length).toBe(count);
    });

    test.each([
        ['視窗失去焦點', () => window.dispatchEvent(new Event('blur'))],
        ['打開右鍵選單', () => window.dispatchEvent(new Event('contextmenu'))],
        ['按下 Ctrl', () => key('keydown', 'ControlLeft', { ctrlKey: true })]
    ])('%s時停止連走', (_, interrupt) => {
        key('keydown', 'ArrowUp');
        key('keydown', 'ArrowUp', { repeat: true });
        const count = moves.length;
        interrupt();
        wait(HOLD_STEP_MS + 40);
        expect(moves.length).toBe(count);
    });

    test('沒收到放開按鍵的事件時，也會自己停下來', () => {
        key('keydown', 'ArrowUp');
        key('keydown', 'ArrowUp', { repeat: true });
        wait(850);
        const count = moves.length;
        wait(HOLD_STEP_MS * 2);
        expect(moves.length).toBe(count);
        key('keydown', 'ArrowUp', { repeat: true });
        expect(moves.length).toBe(count + 1);
        key('keyup', 'ArrowUp');
    });

    test('焦點在方向鈕上按住 Enter，和按住方向鍵一樣', () => {
        const press = (repeat) => {
            const event = Object.assign(new Event('keydown', { cancelable: true }), { code: 'Enter', key: 'Enter', repeat });
            Object.defineProperty(event, 'target', { value: button });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        };
        button.closest = () => button;
        expect([press(false), press(true), press(true)]).toEqual([true, true, true]);
        key('keyup', 'Enter');
        expect(moves.map(([action, isHeld]) => [action, isHeld])).toEqual([['up', false], ['up', true]]);
    });

    test.each([['?', 'Slash'], ['/', 'Slash'], ['/', 'NumpadDivide']])('按 %s（%s）打開說明', (symbol, code) => {
        key('keydown', code, { key: symbol });
        expect(commands).toEqual(['help']);
    });

    test('對話框開著時只有 M 有作用', () => {
        page.el('some-dialog').showModal();
        for (const code of ['KeyM', 'KeyP', 'KeyR', 'ArrowUp']) key('keydown', code);
        expect(commands).toEqual(['sound']);
        expect(moves).toEqual([]);
    });
});
