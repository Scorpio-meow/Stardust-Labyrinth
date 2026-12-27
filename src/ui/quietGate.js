const QUIET_MS = 500;

export class QuietGate {
    constructor() {
        this.opensAt = 0;
    }

    arm() {
        this.opensAt = performance.now() + QUIET_MS;
    }

    pass() {
        if (performance.now() >= this.opensAt) return true;
        this.arm();
        return false;
    }
}
