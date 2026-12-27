const STALE_MS = 150;
const FADE_SECONDS = 0.03;

export class SoundSynth {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.enabled = true;
        this.hidden = false;
    }

    bind(target) {
        for (const type of ['pointerup', 'touchend', 'keydown']) {
            target.addEventListener(type, () => this.unlock(), { capture: true, passive: true });
        }
        target.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse') this.unlock();
        }, { capture: true });
    }

    unlock() {
        if (!this.enabled) return;
        if (!this.ctx) this.open();
        this.wake();
    }

    open() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
    }

    async wake() {
        if (!this.ctx || this.hidden || this.ctx.state === 'running') return;
        try {
            await this.ctx.resume();
        } catch (error) {
            console.warn('音效無法啟動:', error);
        }
    }

    setEnabled(enabled) {
        this.enabled = enabled;
        if (enabled) this.unlock();
        if (!this.ctx) return;
        const { gain } = this.master;
        const now = this.ctx.currentTime;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(gain.value, now);
        gain.linearRampToValueAtTime(enabled ? 1 : 0, now + FADE_SECONDS);
    }

    setHidden(hidden) {
        this.hidden = hidden;
        if (hidden) this.ctx?.suspend();
        else if (this.enabled) this.wake();
    }

    async play(tones) {
        if (!this.enabled || !this.ctx || this.hidden) return;
        if (this.ctx.state !== 'running') {
            const askedAt = performance.now();
            await this.wake();
            const isStale = performance.now() - askedAt > STALE_MS;
            if (isStale || !this.enabled || this.ctx.state !== 'running') return;
        }
        for (const tone of tones) this.tone(tone);
    }

    tone({ type = 'sine', from, to = from, at = 0, length, volume }) {
        const start = this.ctx.currentTime + at;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, start);
        osc.frequency.exponentialRampToValueAtTime(to, start + length);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + length);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(start);
        osc.stop(start + length);
    }

    playStep() {
        this.play([{ type: 'triangle', from: 440, to: 520, length: 0.045, volume: 0.035 }]);
    }

    playClick() {
        this.play([{ from: 440, to: 880, length: 0.08, volume: 0.1 }]);
    }

    playBlocked() {
        this.play([{ type: 'square', from: 260, to: 170, length: 0.09, volume: 0.05 }]);
    }

    playStar(progress) {
        const base = 520 * 2 ** progress;
        this.play([
            { type: 'triangle', from: base, length: 0.14, volume: 0.12 },
            { from: base * 1.5, at: 0.07, length: 0.28, volume: 0.1 }
        ]);
    }

    playFreeze() {
        this.play([1318.5, 1046.5, 784, 1568].map((from, i) => ({ from, at: i * 0.06, length: 0.35, volume: 0.07 })));
    }

    playDispel() {
        this.play([392, 523.25, 659.25, 880].map((from, i) => (
            { type: 'triangle', from, to: from * 1.12, at: i * 0.05, length: 0.22, volume: 0.09 }
        )));
    }

    playEffectEnd() {
        this.play([1046.5, 784, 587.33].map((from, i) => ({ from, at: i * 0.09, length: 0.2, volume: 0.09 })));
    }

    playSendAway() {
        this.play([{ from: 880, to: 180, length: 0.3, volume: 0.12 }]);
    }

    playAlert() {
        this.play([
            { type: 'square', from: 620, length: 0.09, volume: 0.1 },
            { type: 'square', from: 930, at: 0.11, length: 0.14, volume: 0.1 }
        ]);
    }

    playLose() {
        this.play([392, 311.13, 246.94, 164.81].map((from, i) => (
            { type: 'triangle', from, to: from * 0.94, at: i * 0.13, length: 0.4, volume: 0.12 }
        )));
    }

    playWin() {
        this.play([261.63, 329.63, 392, 493.88, 587.33, 659.25].map((from, i) => (
            { from, at: i * 0.1, length: 1.2, volume: 0.12 }
        )));
    }
}
