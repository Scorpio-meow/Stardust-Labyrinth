import { generateLevel } from './generator.js';

const HIDDEN_PAINT_MS = 150;
const READY_MS = 6000;

const spawnWorker = () => new Worker(new URL('./levelWorker.js', import.meta.url), { type: 'module' });

const nextPaint = () => new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
    setTimeout(resolve, HIDDEN_PAINT_MS);
});

export class LevelSource {
    constructor(spawn = spawnWorker) {
        this.spawn = spawn;
        this.worker = null;
        this.isReady = false;
        this.readyTimer = 0;
        this.request = null;
        this.start();
    }

    get inBackground() {
        return this.worker !== null;
    }

    start() {
        let worker;
        try {
            worker = this.spawn();
        } catch (error) {
            this.giveUp(error);
            return;
        }
        const whileCurrent = (handle) => (e) => {
            if (worker === this.worker) handle(e);
        };
        this.worker = worker;
        worker.addEventListener('message', whileCurrent(({ data }) => this.receive(data)));
        worker.addEventListener('error', whileCurrent((e) => this.giveUp(e.message || '無法載入背景程式')));
        this.readyTimer = setTimeout(() => this.giveUp(`背景程式 ${READY_MS / 1000} 秒內沒有啟動`), READY_MS);
    }

    stop() {
        clearTimeout(this.readyTimer);
        this.worker?.terminate();
        this.worker = null;
        this.isReady = false;
    }

    giveUp(reason) {
        console.warn('無法在背景產生關卡，改由主執行緒產生，過程中畫面會短暫停住:', reason);
        this.stop();
        this.dispatch();
    }

    receive({ ready, level, error }) {
        if (ready) {
            clearTimeout(this.readyTimer);
            this.isReady = true;
            this.dispatch();
            return;
        }
        const { resolve, reject } = this.request;
        this.request = null;
        if (error) reject(new Error(error));
        else resolve(level);
    }

    dispatch() {
        if (!this.request) return;
        if (!this.worker) this.generateHere(this.request);
        else if (this.isReady) this.worker.postMessage({ number: this.request.number });
    }

    async generateHere(request) {
        await nextPaint();
        if (request !== this.request) return;
        this.request = null;
        try {
            request.resolve(generateLevel(request.number));
        } catch (error) {
            request.reject(error);
        }
    }

    load(number) {
        this.cancel();
        return new Promise((resolve, reject) => {
            this.request = { number, resolve, reject };
            this.dispatch();
        });
    }

    cancel() {
        if (!this.request) return;
        const { number, reject } = this.request;
        this.request = null;
        if (this.isReady) {
            this.stop();
            this.start();
        }
        reject(new Error(`已放棄產生第 ${number} 關`));
    }
}
