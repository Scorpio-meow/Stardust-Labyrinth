import { describe, expect, test } from 'bun:test';
import { describeSurroundings } from '../src/core/describe.js';
import { generateLevel } from '../src/core/generator.js';
import { rankRun, scoreRun } from '../src/core/score.js';
import { GameSession } from '../src/core/session.js';
import { SaveStore, STORAGE_KEY, createProfile, parseProfile, totalScore, updateRecord } from '../src/core/storage.js';
import { levelFrom } from './helpers.js';

function memoryBackend(initial = {}) {
    const data = { ...initial };
    return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
}

describe('遊戲進行', () => {
    test('照驗證路線走完會過關，計時只在進行中累加', () => {
        let clock = 0;
        const session = new GameSession(() => clock);
        const level = generateLevel(1);
        session.load(level);
        expect(session.timeMs).toBe(0);
        for (const action of level.solution) {
            clock += 100;
            session.act(action);
        }
        expect(session.state.status).toBe('won');
        expect(session.rank).toBe('S');
        const finished = session.timeMs;
        expect(finished).toBe((level.solution.length - 1) * 100);
        clock += 9999;
        expect(session.timeMs).toBe(finished);
        expect(session.snapshot()).toBeNull();
    });

    test('暫停期間不計時', () => {
        let clock = 0;
        const session = new GameSession(() => clock);
        session.load(generateLevel(1));
        session.act('wait');
        clock = 500;
        session.pauseClock();
        clock = 5000;
        expect(session.timeMs).toBe(500);
    });

    test('關閉再開會接回同一個局面，重玩會清空', () => {
        const level = generateLevel(2);
        const first = new GameSession(() => 0);
        first.load(level);
        level.solution.slice(0, 6).forEach((action) => first.act(action));
        const second = new GameSession(() => 0);
        second.load(level, first.snapshot());
        expect(second.state).toEqual(first.state);
        second.restart();
        expect(second.state.turn).toBe(0);
        expect(second.snapshot()).toBeNull();
    });

    test('迷宮內容不符或步驟不合法的進度會被忽略', () => {
        const level = generateLevel(1);
        const session = new GameSession(() => 0);
        session.load(level, { level: 1, fingerprint: level.fingerprint + 1, moves: 'W', timeMs: 5 });
        expect(session.state.turn).toBe(0);
        session.load(level, { level: 1, fingerprint: level.fingerprint, moves: 'UUUUUUUUUUUUUUUUUUUU', timeMs: 5 });
        expect(session.state.turn).toBe(0);
    });
});

describe('計分與紀錄', () => {
    test('分數由星塵、驅散、過關與省下的步數組成', () => {
        const { level, state } = levelFrom(['######', '#@**.#', '######']);
        expect(scoreRun(level, state)).toBe(0);
        expect(scoreRun(level, { ...state, stars: 1, sent: 2 })).toBe(500);
        expect(scoreRun(level, { ...state, stars: 0, status: 'won', turn: 15 })).toBe(200 + 500 + 50);
        expect(scoreRun(level, { ...state, stars: 0, status: 'won', turn: 99 })).toBe(700);
    });

    test('最佳分數與最佳評級分開保存，高分的 A 不會蓋掉 S', () => {
        const profile = createProfile();
        const result = (score, rank) => ({ score, rank, turns: 5, timeMs: 50 });
        updateRecord(profile, 1, result(900, 'S'));
        expect(updateRecord(profile, 1, result(1100, 'A'))).toMatchObject({ isRecord: true, isBetterRank: false });
        expect(profile.records[1]).toMatchObject({ score: 1100, rank: 'S' });
        updateRecord(profile, 2, result(1100, 'A'));
        expect(updateRecord(profile, 2, result(900, 'S'))).toMatchObject({ isRecord: false, isBetterRank: true });
        expect(profile.records[2]).toMatchObject({ score: 1100, rank: 'S' });
        const store = new SaveStore(memoryBackend());
        store.save({ ...createProfile(), records: { 1: result(900, 'S') } });
        store.save({ ...createProfile(), records: { 1: result(1100, 'B') } });
        expect(store.load().records[1]).toMatchObject({ score: 1100, rank: 'S' });
    });

    test('進行中的關卡與目前關卡不同，或關卡編號超出範圍時不採用', () => {
        const save = { ...createProfile(), activeLevel: 2, highestLevel: 5, session: { level: 2, fingerprint: 7, moves: 'UU', timeMs: 10 } };
        expect(parseProfile(JSON.stringify(save)).session).toEqual(save.session);
        expect(parseProfile(JSON.stringify({ ...save, activeLevel: 3 })).session).toBeNull();
        expect(parseProfile(JSON.stringify({ ...save, highestLevel: Number.MAX_SAFE_INTEGER })).highestLevel).toBe(1);
    });

    test('評級以 S 門檻為準', () => {
        const { level, state } = levelFrom(['####', '#@*#', '####']);
        const rank = (turn) => rankRun(level, { ...state, status: 'won', turn });
        expect([rank(10), rank(11), rank(15), rank(16)]).toEqual(['S', 'A', 'A', 'B']);
        expect(rankRun(level, state)).toBeNull();
    });

    test('只有更高分，或同分但更快才刷新紀錄', () => {
        const profile = createProfile();
        const result = (score, timeMs) => ({ score, timeMs, turns: 5, rank: 'A' });
        expect(updateRecord(profile, 1, result(900, 50)).isRecord).toBe(true);
        expect(updateRecord(profile, 1, result(800, 10)).isRecord).toBe(false);
        expect(profile.records[1].score).toBe(900);
        expect(updateRecord(profile, 1, result(900, 40)).isRecord).toBe(true);
        updateRecord(profile, 2, result(100, 1));
        expect(profile.highestLevel).toBe(3);
        expect(totalScore(profile)).toBe(1000);
    });
});

describe('存檔', () => {
    test('寫入後能完整讀回', () => {
        const backend = memoryBackend();
        const profile = createProfile();
        updateRecord(profile, 1, { score: 900, turns: 20, timeMs: 1000, rank: 'S' });
        profile.activeLevel = 2;
        profile.sound = false;
        profile.session = { level: 2, fingerprint: 7, moves: 'UDW', timeMs: 300 };
        expect(new SaveStore(backend).save(profile)).toBe(true);
        expect(backend.data[STORAGE_KEY]).toBeDefined();
        expect(new SaveStore(backend).load()).toEqual(profile);
    });

    test('另一個分頁先存的最佳紀錄與已解鎖關卡不會被舊資料蓋掉', () => {
        const store = new SaveStore(memoryBackend());
        const stale = store.load();
        const fresh = store.load();
        updateRecord(fresh, 1, { score: 900, turns: 20, timeMs: 1000, rank: 'S' });
        updateRecord(fresh, 2, { score: 700, turns: 30, timeMs: 1000, rank: 'A' });
        store.save(fresh);
        updateRecord(stale, 1, { score: 800, turns: 25, timeMs: 900, rank: 'A' });
        updateRecord(stale, 2, { score: 950, turns: 22, timeMs: 900, rank: 'S' });
        stale.sound = false;
        store.save(stale);
        const merged = store.load();
        expect([merged.records[1].score, merged.records[2].score]).toEqual([900, 950]);
        expect(merged.highestLevel).toBe(3);
        expect(merged.sound).toBe(false);
    });

    test.each([1, 2])('第 %i 版存檔保留已解鎖關卡與設定，清空舊地圖的紀錄與對局', (schemaVersion) => {
        const session = { level: 4, fingerprint: 7, moves: 'UD', timeMs: 300 };
        const record = { score: 5000, turns: 200, timeMs: 1000, rank: 'S' };
        const old = { schemaVersion, activeLevel: 4, highestLevel: 7, sound: false, seenHelp: true, records: { 1: record }, session };
        const store = new SaveStore(memoryBackend({ [STORAGE_KEY]: JSON.stringify(old) }));
        const profile = store.load();
        expect(profile).toEqual({ ...old, schemaVersion: 3, records: {}, session: null });
        updateRecord(profile, 1, { ...record, score: 3000 });
        store.save(profile);
        expect(store.load().records[1].score).toBe(3000);
        expect(store.load().highestLevel).toBe(7);
        expect(parseProfile(JSON.stringify({ ...old, schemaVersion: 4 }))).toEqual(createProfile());
    });

    test('損壞或被竄改的存檔不會讓遊戲壞掉', () => {
        expect(parseProfile('{oops')).toEqual(createProfile());
        expect(parseProfile('null')).toEqual(createProfile());
        const odd = parseProfile(JSON.stringify({
            schemaVersion: 3,
            activeLevel: 9,
            highestLevel: 3,
            records: { 1: { score: -5 }, x: {}, 2: null },
            session: { level: 3, fingerprint: 1, moves: 'XYZ', timeMs: 1 }
        }));
        expect(odd.activeLevel).toBe(3);
        expect(odd.records).toEqual({});
        expect(odd.session).toBeNull();
    });

    test('沒有可用的儲存空間時仍能遊玩', () => {
        const store = new SaveStore(null);
        expect(store.load()).toEqual(createProfile());
        const broken = new SaveStore({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } });
        expect(broken.load()).toEqual(createProfile());
        expect(broken.save(createProfile())).toBe(false);
    });
});

describe('文字描述', () => {
    test('說明可走方向、最近星塵與幽靈位置', () => {
        const { level, map, state } = levelFrom(['#######', '#@.*.G#', '#######']);
        const text = describeSurroundings(level, map, state);
        expect(text).toContain('可以往右走。');
        expect(text).toContain('最近的星塵在右方 2 步，先往右。');
        expect(text).toContain('追獵者在右方 4 步。');
        expect(text).toContain('剩下 1 顆星塵。');
    });

    test('與幽靈同格時直接說明，不會寫成 0 步', () => {
        const { level, map, state } = levelFrom(['#######', '#@.*.G#', '#######']);
        const text = describeSurroundings(level, map, { ...state, freeze: 3, player: state.ghosts[0].cell });
        expect(text).toContain('追獵者和你在同一格。');
        expect(text).not.toContain(' 0 步');
    });
});
