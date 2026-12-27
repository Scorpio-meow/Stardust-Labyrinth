import { GHOST_KINDS, ITEM_KINDS, PLAYER } from '../core/constants.js';
import { countBits } from '../core/rules.js';
import { ICONS, paintIcon } from '../render/sprites.js';
import { byId, formatDuration } from './dom.js';
import { heldKeys } from './heldKeys.js';

const HOUR_MS = 3600000;

export class HudView {
    constructor() {
        this.el = {
            root: byId('hud'),
            level: byId('hud-level'),
            spec: byId('hud-spec'),
            effects: byId('hud-effects'),
            turns: byId('hud-turns'),
            par: byId('hud-par'),
            score: byId('hud-score'),
            time: byId('hud-time'),
            progress: byId('hud-progress'),
            fill: byId('hud-progress-fill'),
            label: byId('hud-progress-label'),
            roster: byId('roster')
        };
    }

    renderLevel(level) {
        this.el.level.textContent = String(level.level);
        this.el.spec.replaceChildren(...[
            `${level.ghosts.length} 隻幽靈，`,
            `每 ${level.ghosts[0].rest} 回合`,
            '休息 1 次'
        ].map((text) => {
            const phrase = document.createElement('span');
            phrase.textContent = text;
            return phrase;
        }));
        this.el.par.textContent = String(level.par);
        this.renderRoster(level);
        this.resetProgress();
    }

    resetProgress() {
        const { fill } = this.el;
        fill.style.transition = 'none';
        fill.style.transform = 'scaleX(0)';
        fill.getBoundingClientRect();
        fill.style.transition = '';
    }

    renderRoster(level) {
        const counts = new Map();
        for (const { kind } of level.ghosts) counts.set(kind, (counts.get(kind) ?? 0) + 1);
        const entries = [
            { ...PLAYER, count: 1, draw: ICONS.player },
            ...[...counts].map(([kind, count]) => ({ ...GHOST_KINDS[kind], count, draw: ICONS[kind] })),
            ...[...new Set(level.items.map((item) => item.kind))].map((kind) => (
                { ...ITEM_KINDS[kind], count: 1, draw: ICONS[kind] }
            ))
        ];
        this.el.roster.replaceChildren(...entries.map((entry) => {
            const item = document.createElement('li');
            const icon = document.createElement('canvas');
            icon.width = 30;
            icon.className = 'roster-icon';
            icon.setAttribute('aria-hidden', 'true');
            const name = document.createElement('span');
            name.className = 'roster-name';
            name.textContent = entry.count > 1 ? `${entry.name} ×${entry.count}` : entry.name;
            const trait = document.createElement('span');
            trait.className = 'roster-trait';
            trait.textContent = entry.trait;
            item.append(icon, name, trait);
            return item;
        }));
        this.el.roster.querySelectorAll('canvas').forEach((canvas, i) => paintIcon(canvas, entries[i].draw));
    }

    render(session) {
        const { level, state } = session;
        const total = level.stars.length;
        const collected = total - countBits(state.stars);
        this.el.turns.textContent = String(state.turn);
        this.el.turns.parentElement.classList.toggle('is-over', state.turn > level.par);
        this.el.score.textContent = String(session.score);
        this.el.fill.style.transform = `scaleX(${collected / total})`;
        this.el.label.textContent = `${collected} / ${total}`;
        this.el.progress.setAttribute('aria-valuemax', String(total));
        this.el.progress.setAttribute('aria-valuenow', String(collected));
        this.renderEffects(level, state);
        this.renderTime(session.timeMs);
    }

    renderEffects(level, state) {
        const active = Object.keys(ITEM_KINDS).filter((kind) => state[kind] > 0);
        this.el.spec.hidden = active.length > 0;
        this.el.effects.replaceChildren(...active.map((kind) => {
            const chip = document.createElement('span');
            chip.className = 'effect';
            chip.dataset.kind = kind;
            chip.style.setProperty('--left', String(state[kind] / level.effectTurns));
            chip.textContent = `${ITEM_KINDS[kind].name} ${state[kind]} 回合`;
            return chip;
        }));
    }

    renderTime(ms) {
        this.el.time.textContent = formatDuration(ms);
        this.el.root.classList.toggle('is-long', ms >= HOUR_MS);
    }

    renderSound(enabled) {
        byId('btn-sound').setAttribute('aria-pressed', String(enabled));
    }
}

export class StageOverlay {
    constructor({ onResume, onRestart, onLevels }) {
        this.root = byId('stage-overlay');
        this.title = byId('overlay-title');
        this.desc = byId('overlay-desc');
        this.actions = byId('overlay-actions');
        this.resume = byId('btn-resume');
        this.restart = byId('btn-restart');
        this.mode = null;
        this.resume.addEventListener('click', onResume);
        this.restart.addEventListener('click', onRestart);
        this.levels = byId('btn-overlay-levels');
        this.levels.addEventListener('click', onLevels);
    }

    show(mode, title, description, { instant = false } = {}) {
        heldKeys.expire();
        this.mode = mode;
        this.root.dataset.mode = mode;
        this.root.classList.toggle('is-instant', instant);
        this.title.textContent = title;
        this.desc.textContent = description;
        this.actions.hidden = mode === 'loading';
        this.resume.hidden = mode === 'error';
        this.restart.hidden = mode === 'error';
        this.levels.hidden = mode === 'confirm';
        this.root.hidden = false;
    }

    hide() {
        heldKeys.expire();
        this.mode = null;
        this.root.hidden = true;
    }
}

export function placeToast(room, height) {
    const side = room.above > room.below ? 'above' : 'below';
    return { side, spill: Math.max(0, Math.ceil(height - room[side])) };
}

export class Announcer {
    constructor() {
        this.region = byId('toast-region');
        this.status = byId('sr-status');
        this.timer = 0;
        this.keepUntil = 0;
        this.covers = null;
        this.toggle = false;
    }

    toast(message, room, { durationMs = 2200, keepMs = 0 } = {}) {
        clearTimeout(this.timer);
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.textContent = message;
        this.region.replaceChildren(toast);
        const height = this.region.offsetHeight;
        const { side, spill } = placeToast(room, height);
        this.covers = { side, depth: height - spill };
        this.region.dataset.side = side;
        this.region.style.setProperty('--spill', `${spill}px`);
        this.timer = setTimeout(() => toast.remove(), durationMs);
        this.keepUntil = performance.now() + keepMs;
    }

    stepToast(room) {
        const { covers } = this;
        if (performance.now() >= this.keepUntil || room[covers.side] < covers.depth) this.clearToast();
    }

    clearToast() {
        clearTimeout(this.timer);
        this.keepUntil = 0;
        this.region.replaceChildren();
    }

    say(message) {
        this.toggle = !this.toggle;
        const region = document.querySelector('dialog[open] [data-status]') ?? this.status;
        region.textContent = this.toggle ? message : `${message}\u00a0`;
    }
}
