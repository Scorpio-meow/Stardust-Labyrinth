import { HOLD_STEP_MS } from '../core/constants.js';

const KEY_ACTIONS = {
    ArrowUp: 'up',
    ArrowLeft: 'left',
    ArrowDown: 'down',
    ArrowRight: 'right',
    KeyW: 'up',
    KeyA: 'left',
    KeyS: 'down',
    KeyD: 'right',
    Space: 'wait'
};

const KEY_COMMANDS = {
    KeyE: 'describe',
    KeyP: 'pause',
    Escape: 'pause',
    KeyR: 'restart',
    KeyL: 'levels',
    KeyM: 'sound'
};

const HOLD_DELAY_MS = 280;
const REPEAT_TIMEOUT_MS = 600;
const SWIPE_FIRST_PX = 22;
const SWIPE_NEXT_PX = 34;

export class InputController {
    constructor({ surface, pad, onMove, onCommand, isBlocked }) {
        this.surface = surface;
        this.pad = pad;
        this.onMove = onMove;
        this.onCommand = onCommand;
        this.isBlocked = isBlocked;
        this.lastRepeatAt = 0;
        this.holdTimer = 0;
        this.holdSource = null;
        this.swipe = null;
    }

    bind() {
        const markInput = (kind) => {
            document.documentElement.dataset.input = kind;
        };
        window.addEventListener('keydown', () => markInput('keyboard'), true);
        window.addEventListener('pointerdown', () => markInput('pointer'), true);
        window.addEventListener('keydown', (e) => this.handleKey(e));
        window.addEventListener('keyup', (e) => {
            if (e.code === this.holdSource) this.stopHold();
        });
        window.addEventListener('blur', () => this.stopHold());
        window.addEventListener('contextmenu', (e) => {
            if (!e.defaultPrevented) this.stopHold();
        });
        this.bindPad();
        this.bindSwipe();
    }

    move(action, isHeld = false) {
        if (this.isBlocked()) return;
        this.onMove(action, isHeld);
    }

    handleKey(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) {
            this.stopHold();
            return;
        }
        if (document.querySelector('dialog[open]')) {
            if (e.code === 'KeyM' && !e.repeat) this.onCommand('sound');
            return;
        }
        const pressed = e.target instanceof Element ? e.target.closest('button, a') : null;
        const action = e.code === 'Enter' ? pressed?.dataset.move : KEY_ACTIONS[e.code];
        if (action) {
            if (e.code === 'Space' && pressed) return;
            if (this.isBlocked()) return;
            e.preventDefault();
            if (!e.repeat) {
                this.startHold(e.code);
                this.move(action);
            } else if (e.code === this.holdSource) {
                this.lastRepeatAt = performance.now();
                if (this.holdTimer === 0) this.repeatHold(action, performance.now());
            }
            return;
        }
        const command = e.key === '?' || e.key === '/' ? 'help' : KEY_COMMANDS[e.code];
        if (!command || e.repeat) return;
        e.preventDefault();
        this.onCommand(command);
    }

    bindPad() {
        for (const button of this.pad.querySelectorAll('[data-move]')) {
            const action = button.dataset.move;
            button.addEventListener('mousedown', (e) => e.preventDefault());
            button.addEventListener('contextmenu', (e) => e.preventDefault());
            button.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return;
                button.setPointerCapture(e.pointerId);
                this.startHold(e.pointerId);
                this.move(action);
                this.holdTimer = setTimeout(() => this.repeatHold(action, performance.now()), HOLD_DELAY_MS);
            });
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
                button.addEventListener(type, (e) => {
                    if (e.pointerId === this.holdSource) this.stopHold();
                });
            }
            button.addEventListener('click', (e) => {
                if (e.detail === 0) this.move(action);
            });
        }
    }

    startHold(source) {
        this.stopHold();
        this.holdSource = source;
    }

    repeatHold(action, due) {
        if (this.isBlocked()) {
            this.stopHold();
            return;
        }
        const isKey = typeof this.holdSource === 'string';
        if (isKey && performance.now() - this.lastRepeatAt > REPEAT_TIMEOUT_MS) {
            this.holdTimer = 0;
            return;
        }
        const next = Math.max(due + HOLD_STEP_MS, performance.now());
        this.holdTimer = setTimeout(() => this.repeatHold(action, next), next - performance.now());
        this.move(action, true);
    }

    stopHold() {
        clearTimeout(this.holdTimer);
        this.holdTimer = 0;
        this.holdSource = null;
    }

    bindSwipe() {
        const { surface } = this;
        surface.addEventListener('mousedown', (e) => e.preventDefault());
        surface.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            this.swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, threshold: SWIPE_FIRST_PX };
            surface.setPointerCapture(e.pointerId);
            surface.focus({ preventScroll: true });
        });
        surface.addEventListener('pointermove', (e) => {
            const { swipe } = this;
            if (!swipe || swipe.id !== e.pointerId) return;
            const dx = e.clientX - swipe.x;
            const dy = e.clientY - swipe.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < swipe.threshold) return;
            swipe.x = e.clientX;
            swipe.y = e.clientY;
            swipe.threshold = SWIPE_NEXT_PX;
            if (Math.abs(dx) > Math.abs(dy)) this.move(dx > 0 ? 'right' : 'left');
            else this.move(dy > 0 ? 'down' : 'up');
        });
        for (const type of ['pointerup', 'pointercancel']) {
            surface.addEventListener(type, (e) => {
                if (this.swipe?.id === e.pointerId) this.swipe = null;
            });
        }
    }
}
