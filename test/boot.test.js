import { afterAll, beforeAll, describe, expect, mock, spyOn, test } from 'bun:test';
import { generateLevel } from '../src/core/generator.js';
import { LevelSource } from '../src/core/levelSource.js';
import { STORAGE_KEY } from '../src/core/storage.js';
import { installDom } from './dom.js';

const CODES = { up: 'U', left: 'L', down: 'D', right: 'R', wait: 'W' };
const SAVED_TURNS = 5;

describe('接回進度的關卡還在產生時', () => {
    let page;
    const jobs = [];
    const third = generateLevel(3);
    const requested = () => jobs.map(({ number }) => number);
    const saved = () => page.saved(STORAGE_KEY).session;
    const pickLevel = (number) => {
        const grid = page.el('levels-grid');
        grid.closest = () => grid.children[number - 1].children[0];
        grid.click();
    };

    beforeAll(async () => {
        const session = {
            level: 3, fingerprint: third.fingerprint, timeMs: 9000,
            moves: third.solution.slice(0, SAVED_TURNS).map((action) => CODES[action]).join('')
        };
        const save = { schemaVersion: 3, activeLevel: 3, highestLevel: 6, sound: false, seenHelp: true, records: {}, session };
        page = installDom({ width: 288, height: 282, stored: { [STORAGE_KEY]: JSON.stringify(save) } });
        spyOn(LevelSource.prototype, 'load').mockImplementation((number) => {
            jobs.at(-1)?.reject(new Error('已放棄'));
            jobs.push({ number, ...Promise.withResolvers() });
            return jobs.at(-1).promise;
        });
        await import('../src/main.js?boot');
    });

    afterAll(() => {
        mock.restore();
        page.restore();
    });

    test('選關會警告並先確認，選「先不換」不會動到存檔', () => {
        expect(requested()).toEqual([3]);
        page.press('KeyL');
        expect(page.el('levels-warning').hidden).toBe(false);
        expect(page.el('levels-warning').textContent).toBe(`換關會清掉第 3 關走的 ${SAVED_TURNS} 步。`);
        pickLevel(2);
        expect(page.dialog()).toBe('levels-dialog');
        expect(page.el('levels-confirm').hidden).toBe(false);
        page.el('btn-stay-level').click();
        expect(requested()).toEqual([3]);
        expect(saved().moves.length).toBe(SAVED_TURNS);
    });

    test('選回存檔的關卡，產生完會接著原本的進度', async () => {
        pickLevel(3);
        expect(page.dialog()).toBeNull();
        jobs.at(-1).resolve(third);
        await Bun.sleep(0);
        expect(page.el('overlay-title').textContent).toBe('已接回上次的進度');
        expect(page.el('hud-turns').textContent).toBe(String(SAVED_TURNS));
        expect(saved().moves.length).toBe(SAVED_TURNS);
    });
});
