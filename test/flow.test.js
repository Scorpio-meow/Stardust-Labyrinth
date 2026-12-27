import { afterAll, afterEach, beforeAll, describe, expect, mock, spyOn, test } from 'bun:test';
import { SoundSynth } from '../src/audio/soundSynth.js';
import { HOLD_STEP_MS } from '../src/core/constants.js';
import { generateLevel } from '../src/core/generator.js';
import { LevelSource } from '../src/core/levelSource.js';
import { createMap } from '../src/core/maze.js';
import { STORAGE_KEY } from '../src/core/storage.js';
import { StageRenderer } from '../src/render/stage.js';
import { installDom } from './dom.js';

const KEY_FOR = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', wait: 'Space' };
const CODES = { up: 'U', left: 'L', down: 'D', right: 'R', wait: 'W' };
const RESUMED_TURNS = 5;
const QUIET_MS = 500;

describe('從接回進度到過關', () => {
    let page;
    const third = generateLevel(3);
    const fourth = generateLevel(4);
    const spoken = () => page.el('sr-status').log;
    const turns = () => page.el('hud-turns').textContent;
    const levelNumber = () => page.el('hud-level').textContent;
    const saved = () => page.saved(STORAGE_KEY);
    const walk = (level, from, to) => level.solution.slice(from, to).forEach((action) => page.press(KEY_FOR[action]));
    const key = (type, code, extra = {}) => !window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key: code, ...extra }));
    const until = async (ready) => {
        const deadline = performance.now() + 8000;
        while (!ready() && performance.now() < deadline) await Bun.sleep(5);
        expect(ready()).toBe(true);
    };
    const holdLoads = () => {
        const jobs = [];
        spyOn(LevelSource.prototype, 'load').mockImplementation(() => {
            jobs.push(Promise.withResolvers());
            return jobs.at(-1).promise;
        });
        return jobs;
    };
    const leaveFor = (number) => {
        page.press('KeyL');
        pickLevel(number);
        if (page.el('levels-confirm').hidden) return;
        page.skip(QUIET_MS);
        page.el('btn-leave-level').click();
    };
    const pickLevel = (number) => {
        const grid = page.el('levels-grid');
        grid.closest = () => grid.children[number - 1].children[0];
        grid.click();
    };

    const expectHeldKeyIgnored = () => {
        expect([key('keydown', 'Space', { repeat: true }), key('keyup', 'Space')]).toEqual([true, true]);
        expect([key('keydown', 'Space'), key('keyup', 'Space')]).toEqual([false, false]);
    };

    beforeAll(async () => {
        const session = {
            level: 3, fingerprint: third.fingerprint, timeMs: 9000,
            moves: third.solution.slice(0, RESUMED_TURNS).map((action) => CODES[action]).join('')
        };
        const save = { schemaVersion: 3, activeLevel: 3, highestLevel: 6, sound: false, seenHelp: true, records: {}, session };
        page = installDom({ width: 288, height: 282, stored: { [STORAGE_KEY]: JSON.stringify(save) } });
        await import('../src/main.js?flow');
        await until(() => page.el('overlay-title').textContent === '已接回上次的進度');
    });

    afterEach(() => mock.restore());

    afterAll(() => page.restore());

    test('接回進度時先暫停，暫停期間不計時', async () => {
        expect(turns()).toBe(String(RESUMED_TURNS));
        expect(page.focused()).toBe('btn-resume');
        page.el('btn-resume').click();
        await Bun.sleep(30);
        page.press('KeyP');
        window.dispatchEvent(new Event('pagehide'));
        const { timeMs } = saved().session;
        expect(timeMs).toBeGreaterThan(9000);
        await Bun.sleep(60);
        window.dispatchEvent(new Event('pagehide'));
        expect(saved().session.timeMs).toBe(timeMs);
        page.press('KeyP');
    });

    test('切到其他分頁會自動暫停、存檔並停止音訊', () => {
        const setHidden = spyOn(SoundSynth.prototype, 'setHidden');
        expect(page.el('stage-overlay').hidden).toBe(true);
        document.visibilityState = 'hidden';
        document.dispatchEvent(new Event('visibilitychange'));
        document.visibilityState = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        expect(setHidden.mock.calls).toEqual([[true], [false]]);
        expect(page.el('stage-overlay').hidden).toBe(false);
        expect(page.el('overlay-title').textContent).toBe('已暫停');
        page.el('btn-resume').click();
    });

    test('在選關裡點目前的關卡會回到原本的進度', () => {
        page.press('KeyL');
        pickLevel(3);
        expect(page.dialog()).toBeNull();
        expect([levelNumber(), turns()]).toEqual(['3', String(RESUMED_TURNS)]);
    });

    test('過關後立刻存檔，結算出現前不能打開其他視窗', async () => {
        const effectEnd = spyOn(SoundSynth.prototype, 'playEffectEnd');
        walk(third, RESUMED_TURNS, third.solution.length);
        key('keydown', 'Space');
        expect(effectEnd).toHaveBeenCalledTimes(1);
        expect(saved().records[3]).toMatchObject({ rank: 'S', turns: third.solution.length });
        expect(saved().activeLevel).toBe(4);
        for (const code of ['KeyL', 'KeyP', 'KeyR']) page.press(code);
        page.el('btn-help').click();
        expect(page.dialog()).toBeNull();
        await until(() => page.dialog() === 'result-dialog');
        expect(page.el('result-title').textContent).toBe('步數在 S 門檻以內');
        expect(page.focused()).toBe('btn-next');
        expectHeldKeyIgnored();
    });


    test('過關後按 Esc 也是前往下一關，並介紹新幽靈', async () => {
        page.el('result-dialog').close();
        await until(() => levelNumber() === '4');
        expect(spoken().at(-1)).toContain('新幽靈「巡邏者」');
    });

    test('幽靈每次接近只響一次警示，離開後再接近才會再響', () => {
        const alarms = [];
        spyOn(SoundSynth.prototype, 'playAlert').mockImplementation(() => alarms.push(turns()));
        const before = spoken().length;
        walk(fourth, 0, fourth.solution.length - 1);
        const said = spoken().slice(before);
        expect(said.filter((text) => text.includes('巡邏者靠近')).length).toBe(2);
        expect(said.filter((text) => text.includes('巡邏者發現你了')).length).toBe(2);
        expect(alarms).toEqual(['28', '40']);
    });

    test('重玩時不再介紹已經看過的幽靈，也會把進度條歸零', () => {
        const fill = page.el('hud-progress-fill');
        const measured = spyOn(fill, 'getBoundingClientRect').mockImplementation(() => ({ state: `${fill.style.transition} ${fill.style.transform}` }));
        page.press('KeyR');
        page.skip(QUIET_MS);
        page.press('KeyR');
        expect(turns()).toBe('0');
        expect(spoken().at(-1)).toStartWith('第 4 關，');
        expect(spoken().at(-1)).not.toContain('新幽靈');
        expect(measured.mock.results[0].value.state).toBe('none scaleX(0)');
    });

    test('按住連走用等速移動，撞到同一面牆只提醒一次', async () => {
        const setState = spyOn(StageRenderer.prototype, 'setState');
        const bump = spyOn(StageRenderer.prototype, 'bump');
        const steps = createMap(fourth.rows).steps[fourth.start];
        const wall = KEY_FOR[Object.keys(steps).find((name) => steps[name] === -1)];
        key('keydown', wall);
        for (let i = 0; i < 12; i++) {
            key('keydown', wall, { repeat: true });
            await Bun.sleep(33);
        }
        key('keyup', wall);
        expect(bump.mock.calls.length).toBeLessThanOrEqual(2);
        key('keydown', 'Space');
        key('keydown', 'Space', { repeat: true });
        await Bun.sleep(HOLD_STEP_MS / 2);
        key('keyup', 'Space');
        expect(setState.mock.calls.map(([, pace]) => pace)).toEqual(['step', 'steady']);
    });

    test('關卡產生失敗時說明原因，並把焦點移到選關', async () => {
        const failed = spyOn(console, 'error').mockImplementation(() => {});
        spyOn(LevelSource.prototype, 'load').mockImplementation(() => Promise.reject(new Error('測試用的失敗')));
        leaveFor(5);
        await until(() => page.el('overlay-title').textContent === '這一關產生失敗');
        expect(failed).toHaveBeenCalledTimes(1);
        expect(spoken().at(-1)).toStartWith('這一關產生失敗。');
        expect(page.focused()).toBe('btn-overlay-levels');
    });

    test('失敗後選原本的關卡，會接著原本的進度', () => {
        const before = turns();
        expect(before).not.toBe('0');
        leaveFor(4);
        expect(page.el('stage-overlay').hidden).toBe(true);
        expect([levelNumber(), turns()]).toEqual(['4', before]);
    });

    test('產生關卡時仍可打開選關與說明，結果等視窗關閉才套用', async () => {
        const jobs = holdLoads();
        leaveFor(5);
        expect(page.el('stage-overlay').hidden).toBe(false);
        page.press('KeyL');
        expect(page.dialog()).toBe('levels-dialog');
        page.el('btn-close-levels').click();
        page.press('Slash', '/');
        expect(page.dialog()).toBe('help-dialog');
        jobs[0].resolve(generateLevel(5));
        await Bun.sleep(0);
        expect(levelNumber()).toBe('4');
        page.el('btn-close-help').click();
        expect([levelNumber(), turns()]).toEqual(['5', '0']);
        expect(page.el('stage-overlay').hidden).toBe(true);
    });

    test('產生途中改選別關，晚到的舊關卡不會蓋掉新的', async () => {
        const jobs = holdLoads();
        const failed = spyOn(console, 'error').mockImplementation(() => {});
        for (const number of [2, 3, 1]) leaveFor(number);
        jobs[2].resolve(generateLevel(1));
        await Bun.sleep(0);
        expect(levelNumber()).toBe('1');
        jobs[0].resolve(generateLevel(2));
        jobs[1].reject(new Error('已放棄'));
        await Bun.sleep(0);
        expect(levelNumber()).toBe('1');
        expect(page.el('stage-overlay').hidden).toBe(true);
        expect(failed).not.toHaveBeenCalled();
    });

    test('產生途中選回原本的關卡，會放棄產生並繼續原本的進度', async () => {
        const jobs = holdLoads();
        const cancel = spyOn(LevelSource.prototype, 'cancel');
        walk(generateLevel(1), 0, 3);
        leaveFor(6);
        cancel.mockClear();
        leaveFor(1);
        expect(cancel).toHaveBeenCalledTimes(1);
        jobs[0].resolve(generateLevel(6));
        await Bun.sleep(0);
        expect([levelNumber(), turns()]).toEqual(['1', '3']);
        expect(page.el('stage-overlay').hidden).toBe(true);
    });

    test('失敗後仍可換到其他關', async () => {
        leaveFor(6);
        await until(() => levelNumber() === '6');
        expect(turns()).toBe('0');
    });

    test.each([
        ['暫停', 'btn-pause', 'btn-resume'],
        ['說明', 'btn-help', 'btn-start'],
        ['選關', 'btn-levels', 'btn-close-levels']
    ])('按住空白鍵時點「%s」，放開不會誤按視窗裡的按鈕', (_, opener, closer) => {
        const before = Number(turns());
        key('keydown', 'Space');
        expect(turns()).toBe(String(before + 1));
        page.el(opener).click();
        expectHeldKeyIgnored();
        page.el(closer).click();
        expect(page.el('stage-overlay').hidden && page.dialog() === null).toBe(true);
    });
});
