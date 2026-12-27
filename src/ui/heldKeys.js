class HeldKeys {
    constructor() {
        this.down = new Set();
        this.stale = new Set();
    }

    bind(target) {
        target.addEventListener('keydown', (e) => {
            if (!e.repeat) {
                this.down.add(e.code);
                this.stale.delete(e.code);
            } else if (this.stale.has(e.code)) {
                e.preventDefault();
            }
        }, true);
        target.addEventListener('keyup', (e) => {
            this.down.delete(e.code);
            if (this.stale.delete(e.code)) e.preventDefault();
        }, true);
    }

    expire() {
        this.stale = new Set(this.down);
    }
}

export const heldKeys = new HeldKeys();
