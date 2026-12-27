import { afterEach, beforeEach, describe, expect, jest, spyOn, test } from 'bun:test';
import { generateLevel } from '../src/core/generator.js';
import { LevelSource } from '../src/core/levelSource.js';

const START_LIMIT_MS = 6000;
const PAINT_MS = 200;

const message = (data) => Object.assign(new Event('message'), { data });

class FakeWorker extends EventTarget {
    constructor() {
        super();
        this.requests = [];
        this.terminated = false;
    }

    postMessage({ number }) {
        this.requests.push(number);
    }

    terminate() {
        this.terminated = true;
    }

    start() {
        this.dispatchEvent(message({ ready: true }));
    }

    finish(number) {
        this.dispatchEvent(message({ level: { level: number } }));
    }
}

describe('在背景產生關卡', () => {
    const originalFrame = globalThis.requestAnimationFrame;
    let warned;
    let workers;

    const createSource = () => new LevelSource(() => {
        workers.push(new FakeWorker());
        return workers.at(-1);
    });

    beforeEach(() => {
        workers = [];
        globalThis.requestAnimationFrame = (callback) => setTimeout(callback, 0);
        warned = spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.useRealTimers();
        globalThis.requestAnimationFrame = originalFrame;
        warned.mockRestore();
    });

    test('真正的 Worker 與主執行緒產生的內容完全相同', async () => {
        const source = new LevelSource();
        expect(await source.load(3)).toEqual(generateLevel(3));
        expect(source.isReady).toBe(true);
        await expect(source.load(0)).rejects.toThrow('關卡必須是正整數');
        source.stop();
    });

    test('Worker 沒有啟動時，6 秒後改在主執行緒產生', async () => {
        jest.useFakeTimers();
        const source = createSource();
        const loading = source.load(2);
        jest.advanceTimersByTime(START_LIMIT_MS - 1);
        expect(source.inBackground).toBe(true);
        jest.advanceTimersByTime(1);
        expect(source.inBackground).toBe(false);
        expect(workers[0].terminated).toBe(true);
        jest.advanceTimersByTime(PAINT_MS);
        expect((await loading).level).toBe(2);
        workers[0].start();
        expect(workers[0].requests).toEqual([]);
        expect(warned).toHaveBeenCalledTimes(1);
    });

    test('Worker 已經啟動就會等它算完，不論要多久', async () => {
        jest.useFakeTimers();
        const source = createSource();
        const loading = source.load(250);
        workers[0].start();
        jest.advanceTimersByTime(START_LIMIT_MS * 20);
        expect(source.inBackground).toBe(true);
        workers[0].finish(250);
        expect((await loading).level).toBe(250);
        expect(warned).not.toHaveBeenCalled();
    });

    test('換到別關會停掉舊的產生工作，晚到的舊結果不算數', async () => {
        const source = createSource();
        workers[0].start();
        const abandoned = source.load(4);
        const loading = source.load(9);
        await expect(abandoned).rejects.toThrow('已放棄產生第 4 關');
        expect(workers[0].terminated).toBe(true);
        workers[0].finish(4);
        workers[1].start();
        expect(workers[1].requests).toEqual([9]);
        workers[1].finish(9);
        expect((await loading).level).toBe(9);
        source.stop();
    });

    test('Worker 還沒啟動時換關，不會重新計時，也只產生最後選的那一關', async () => {
        jest.useFakeTimers();
        const source = createSource();
        const abandoned = source.load(4).catch(() => 'abandoned');
        jest.advanceTimersByTime(START_LIMIT_MS - 1);
        const loading = source.load(1);
        expect(await abandoned).toBe('abandoned');
        expect(workers.length).toBe(1);
        jest.advanceTimersByTime(1 + PAINT_MS);
        expect((await loading).level).toBe(1);
    });

    test('Worker 載入失敗時改在主執行緒產生', async () => {
        const source = createSource();
        const loading = source.load(2);
        workers[0].dispatchEvent(Object.assign(new Event('error'), { message: '載入失敗' }));
        expect((await loading).level).toBe(2);
        expect(source.inBackground).toBe(false);
        expect(workers[0].terminated).toBe(true);
        expect((await source.load(1)).level).toBe(1);
        expect(warned).toHaveBeenCalledTimes(1);
    });

    test('瀏覽器不支援 Worker 時改在主執行緒產生', async () => {
        const source = new LevelSource(() => {
            throw new TypeError('Worker is not defined');
        });
        expect(source.inBackground).toBe(false);
        expect((await source.load(1)).level).toBe(1);
        await expect(source.load(0)).rejects.toThrow('關卡必須是正整數');
    });
});
