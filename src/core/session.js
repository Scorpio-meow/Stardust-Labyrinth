import { ACTIONS } from './constants.js';
import { createMap } from './maze.js';
import { advance, createState } from './rules.js';
import { rankRun, scoreRun } from './score.js';

const CODES = { up: 'U', left: 'L', down: 'D', right: 'R', wait: 'W' };
const ACTION_BY_CODE = Object.fromEntries(ACTIONS.map((action) => [CODES[action], action]));

export class GameSession {
    constructor(now) {
        this.now = now;
        this.level = null;
        this.map = null;
        this.state = null;
        this.moves = '';
        this.elapsed = 0;
        this.startedAt = null;
    }

    load(level, snapshot = null) {
        this.level = level;
        this.map = createMap(level.rows);
        this.restart();
        if (snapshot?.fingerprint === level.fingerprint) this.restore(snapshot);
    }

    restart() {
        this.state = createState(this.level);
        this.moves = '';
        this.elapsed = 0;
        this.startedAt = null;
    }

    restore(snapshot) {
        let state = createState(this.level);
        for (const code of snapshot.moves) {
            const next = advance(this.level, this.map, state, ACTION_BY_CODE[code]);
            if (next === state) return;
            state = next;
        }
        if (state.status !== 'playing') return;
        this.state = state;
        this.moves = snapshot.moves;
        this.elapsed = snapshot.timeMs;
    }

    act(action) {
        const events = [];
        const previous = this.state;
        this.state = advance(this.level, this.map, previous, action, events);
        const moved = this.state !== previous;
        if (moved) {
            this.moves += CODES[action];
            if (this.isPlaying) this.resumeClock();
            else this.pauseClock();
        }
        return { moved, events };
    }

    resumeClock() {
        if (this.startedAt === null) this.startedAt = this.now();
    }

    pauseClock() {
        if (this.startedAt === null) return;
        this.elapsed += this.now() - this.startedAt;
        this.startedAt = null;
    }

    get isPlaying() {
        return this.state !== null && this.state.status === 'playing';
    }

    get timeMs() {
        return Math.round(this.elapsed + (this.startedAt === null ? 0 : this.now() - this.startedAt));
    }

    get score() {
        return scoreRun(this.level, this.state);
    }

    get rank() {
        return rankRun(this.level, this.state);
    }

    snapshot() {
        if (!this.isPlaying || this.moves === '') return null;
        return { level: this.level.level, fingerprint: this.level.fingerprint, moves: this.moves, timeMs: this.timeMs };
    }
}
