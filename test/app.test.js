import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { generateLevel } from '../src/core/generator.js';
import { createMap } from '../src/core/maze.js';
import { STORAGE_KEY } from '../src/core/storage.js';
import { installDom } from './dom.js';

const KEY_FOR = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', wait: 'Space' };
const FREEZE_AT = 24;
const QUIET_MS = 500;

describe('網頁主程式', () => {
    let page;
    const level = generateLevel(2);
    const spoken = () => page.el('sr-status').log;
    const toasts = () => page.el('toast-region').children;
    const walk = (from, to) => level.solution.slice(from, to).forEach((action) => page.press(KEY_FOR[action]));
    const pickLevel = (number) => {
        const grid = page.el('levels-grid');
        const button = grid.children[number - 1].children[0];
        grid.closest = () => button;
        grid.click();
    };
    const until = async (ready) => {
        const deadline = performance.now() + 8000;
        while (!ready() && performance.now() < deadline) await Bun.sleep(5);
        expect(ready()).toBe(true);
    };

    beforeAll(async () => {
        const old = {
            schemaVersion: 2, activeLevel: 2, highestLevel: 9, sound: false, seenHelp: false,
            records: { 1: { score: 900, rank: 'S', turns: 20, timeMs: 9000 } }, session: null
        };
        page = installDom({ width: 288, height: 282, stored: { [STORAGE_KEY]: JSON.stringify(old) } });
        await import('../src/main.js');
        await until(() => page.dialog() !== null);
    });

    afterAll(() => page.restore());

    test('第一次開啟只顯示三條規則，關閉後播報關卡並介紹新登場的道具', () => {
        expect(page.dialog()).toBe('help-dialog');
        expect(page.el('help-more').open).toBe(false);
        const before = spoken().length;
        page.el('btn-start').click();
        expect(page.dialog()).toBeNull();
        expect(spoken().length).toBe(before + 1);
        expect(spoken().at(-1)).toStartWith('第 2 關，');
        expect(spoken().at(-1)).toContain('新道具「凝霜」');
        expect(toasts()[0].textContent).toStartWith('新道具「凝霜」：');
        expect(page.focused()).toBe('board');
    });

    test('之後再看說明會直接展開，也不會重複播報', () => {
        const before = spoken().length;
        page.el('btn-help').click();
        expect(page.dialog()).toBe('help-dialog');
        expect(page.el('help-more').open).toBe(true);
        page.el('btn-close-help').click();
        expect(spoken().length).toBe(before);
        expect(page.focused()).toBe('board');
    });

    test('對話框開著時 M 也能切換音效，並在對話框裡播報', () => {
        const before = spoken().length;
        page.el('btn-help').click();
        page.press('KeyM');
        expect(page.saved(STORAGE_KEY).sound).toBe(true);
        page.press('KeyM');
        expect(page.saved(STORAGE_KEY).sound).toBe(false);
        expect(page.el('help-dialog-status').log.map((text) => text.trim())).toEqual(['音效已開啟', '音效已關閉']);
        expect(spoken().length).toBe(before);
        page.el('btn-close-help').click();
    });

    test('偵測的文字在走一步後就清除，撞牆不算一步', () => {
        page.press('KeyE');
        expect(toasts().length).toBe(1);
        const steps = createMap(level.rows).steps[level.start];
        page.press(KEY_FOR[Object.keys(steps).find((name) => steps[name] === -1)]);
        expect(spoken().at(-1)).toContain('方是牆');
        expect(page.el('hud-turns').textContent).toBe('0');
        expect(toasts().length).toBe(1);
        walk(0, 1);
        expect(toasts().length).toBe(0);
    });

    test('撿到道具的提示會停留一下，連走時不會一閃而過', () => {
        walk(1, FREEZE_AT);
        expect(toasts()[0].textContent).toStartWith('凝霜 10 回合');
        walk(FREEZE_AT, FREEZE_AT + 1);
        expect(toasts().length).toBe(1);
        walk(FREEZE_AT + 1, FREEZE_AT + 2);
    });

    test('重玩前說明會清掉幾步與幾分，選擇繼續就不會清除', () => {
        const score = page.el('hud-score').textContent;
        page.press('KeyR');
        expect(page.el('overlay-title').textContent).toBe('要重玩本關嗎？');
        expect(page.el('overlay-desc').textContent).toBe(`第 2 關走的 26 步與 ${score} 分會清掉。`);
        expect(page.focused()).toBe('btn-resume');
        page.el('btn-resume').click();
        expect(page.el('hud-turns').textContent).toBe('26');
    });

    test('連按 R 或在「重玩本關」上連點，不會跳過確認', () => {
        page.press('KeyP');
        page.skip(QUIET_MS * 2);
        for (let i = 0; i < 6; i++) {
            page.el('btn-restart').click();
            page.skip(QUIET_MS - 50);
        }
        page.press('KeyR');
        expect(page.el('overlay-title').textContent).toBe('要重玩本關嗎？');
        expect(page.el('hud-turns').textContent).toBe('26');
        page.press('Escape');
        expect(page.el('stage-overlay').hidden).toBe(true);
    });

    test('換關前先確認，選「先不換」會保留進度', async () => {
        page.press('KeyL');
        expect(page.dialog()).toBe('levels-dialog');
        expect(page.el('levels-warning').textContent).toBe('換關會清掉第 2 關走的 26 步。');
        pickLevel(3);
        expect(page.dialog()).toBe('levels-dialog');
        expect(page.el('levels-question').textContent).toBe('換到第 3 關？第 2 關走的 26 步會清掉。');
        expect(page.focused()).toBe('btn-stay-level');
        page.el('btn-stay-level').click();
        expect(page.el('levels-confirm').hidden).toBe(true);
        page.el('btn-close-levels').click();
        expect(page.el('hud-level').textContent).toBe('2');
        expect(page.el('hud-turns').textContent).toBe('26');
        page.press('KeyL');
        pickLevel(3);
        for (let i = 0; i < 6; i++) {
            page.el('btn-leave-level').click();
            page.skip(QUIET_MS - 50);
        }
        expect(page.dialog()).toBe('levels-dialog');
        expect(page.el('levels-confirm').hidden).toBe(false);
        page.skip(QUIET_MS);
        page.el('btn-leave-level').click();
        expect(page.dialog()).toBeNull();
        await until(() => page.el('hud-level').textContent === '3');
        expect(page.el('hud-turns').textContent).toBe('0');
    });

    test('還沒走任何一步時，換關不必確認', async () => {
        page.press('KeyL');
        expect(page.el('levels-warning').textContent).toBe('');
        pickLevel(2);
        expect(page.dialog()).toBeNull();
        await until(() => page.el('hud-level').textContent === '2');
        expect(page.el('hud-par').textContent).toBe(String(level.par));
    });

    test('點背景會關閉視窗，但不會在手指放開的瞬間就關，避免誤按底下的按鈕', () => {
        const dialog = page.el('levels-dialog');
        const send = (type, at) => dialog.dispatchEvent(Object.assign(new Event(type), { clientX: at, clientY: at }));
        page.press('KeyL');
        for (const type of ['pointerdown', 'pointerup']) send(type, 9);
        expect(page.dialog()).toBe('levels-dialog');
        send('click', 9);
        expect(page.dialog()).toBeNull();
        page.press('KeyL');
        send('pointerdown', 0);
        send('click', 9);
        expect(page.dialog()).toBe('levels-dialog');
        page.el('btn-close-levels').click();
    });

    test('舊版存檔會換成新格式，保留解鎖進度並清空舊地圖的紀錄', () => {
        const saved = page.saved(STORAGE_KEY);
        expect(saved.schemaVersion).toBe(3);
        expect(saved.highestLevel).toBe(9);
        expect(saved.records).toEqual({});
    });
});
