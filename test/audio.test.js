import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { SoundSynth } from '../src/audio/soundSynth.js';

class FakeParam {
    constructor(value) {
        this.value = value;
        this.ramps = [];
    }

    setValueAtTime(value) {
        this.value = value;
    }

    linearRampToValueAtTime(value, time) {
        this.ramps.push([value, time]);
        this.value = value;
    }

    exponentialRampToValueAtTime() {}

    cancelScheduledValues() {}
}

class FakeContext {
    constructor() {
        this.state = 'suspended';
        this.currentTime = 0;
        this.destination = {};
        this.started = [];
        this.resumeDelay = 0;
        this.blocked = false;
        FakeContext.created.push(this);
    }

    createGain() {
        return { gain: new FakeParam(1), connect: () => {} };
    }

    createOscillator() {
        return { frequency: new FakeParam(440), connect: () => {}, start: (at) => this.started.push(at), stop: () => {} };
    }

    async resume() {
        if (this.resumeDelay > 0) await Bun.sleep(this.resumeDelay);
        if (!this.blocked) this.state = 'running';
    }

    async suspend() {
        this.state = 'suspended';
    }
}

describe('音效', () => {
    const original = globalThis.window;
    let page;
    let sound;
    const context = () => FakeContext.created.at(-1);
    const fire = (type, detail = {}) => page.dispatchEvent(Object.assign(new Event(type), detail));

    beforeEach(() => {
        FakeContext.created = [];
        page = Object.assign(new EventTarget(), { AudioContext: FakeContext });
        globalThis.window = page;
        sound = new SoundSynth();
        sound.bind(page);
    });

    afterEach(() => {
        globalThis.window = original;
    });

    test('瀏覽器還不允許播放時直接略過，不會排隊等著一次放出', async () => {
        fire('pointerdown', { pointerType: 'touch' });
        for (let i = 0; i < 7; i++) sound.playStep();
        expect(FakeContext.created.length).toBe(0);
        fire('touchend');
        await Bun.sleep(1);
        expect(context().state).toBe('running');
        expect(context().started.length).toBe(0);
        sound.playStep();
        expect(context().started.length).toBe(1);
    });

    test('在捕獲階段解鎖，不會被其他元件攔住', () => {
        const added = spyOn(page, 'addEventListener');
        new SoundSynth().bind(page);
        expect(added.mock.calls.map(([type, , options]) => [type, options.capture])).toEqual(expect.arrayContaining([
            ['pointerup', true], ['touchend', true], ['keydown', true]
        ]));
    });

    test('第一次按鍵或按滑鼠就會有聲音', async () => {
        fire('keydown');
        sound.playStep();
        await Bun.sleep(1);
        expect(context().started.length).toBe(1);
    });

    test('被系統中斷時先恢復再播放，拖太久就丟棄', async () => {
        fire('pointerdown', { pointerType: 'mouse' });
        await Bun.sleep(1);
        const ctx = context();
        ctx.state = 'interrupted';
        sound.playStep();
        await Bun.sleep(1);
        expect(ctx.started.length).toBe(1);
        ctx.state = 'interrupted';
        ctx.resumeDelay = 170;
        sound.playStep();
        await Bun.sleep(200);
        expect(ctx.state).toBe('running');
        expect(ctx.started.length).toBe(1);
    });

    test('關閉音效會在 30 毫秒內淡出，之後不再播放', async () => {
        fire('keydown');
        await Bun.sleep(1);
        sound.playWin();
        const before = context().started.length;
        sound.setEnabled(false);
        expect(sound.master.gain.ramps.at(-1)).toEqual([0, 0.03]);
        sound.playStep();
        expect(context().started.length).toBe(before);
        sound.setEnabled(true);
        expect(sound.master.gain.ramps.at(-1)).toEqual([1, 0.03]);
    });

    test('分頁隱藏時停止音訊，回來後恢復', async () => {
        fire('keydown');
        await Bun.sleep(1);
        sound.setHidden(true);
        sound.playStep();
        await Bun.sleep(1);
        expect(context().state).toBe('suspended');
        expect(context().started.length).toBe(0);
        sound.setHidden(false);
        await Bun.sleep(1);
        expect(context().state).toBe('running');
    });

    test('關閉音效時不會建立音訊環境', () => {
        sound.enabled = false;
        fire('keydown');
        sound.playStep();
        expect(FakeContext.created.length).toBe(0);
    });
});
