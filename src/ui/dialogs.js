import { GHOST_KINDS } from '../core/constants.js';
import { totalScore } from '../core/storage.js';
import { ICONS, paintIcon } from '../render/sprites.js';
import { byId, formatDuration } from './dom.js';
import { heldKeys } from './heldKeys.js';
import { QuietGate } from './quietGate.js';

const RANK_TITLES = {
    S: '步數在 S 門檻以內',
    A: '離 S 門檻不遠',
    B: '星塵全部撿完了'
};

const LOSE_TIPS = {
    chaser: '它永遠走最短的路。繞圈時算準它閉眼休息的那一回合，就能多拉開一步。',
    interceptor: '紫色準星就是它要去的地方。看到準星擋在前面時，掉頭換條路。',
    patroller: '它只在直線上看得到你。避開藍色虛線，或等它走過去再通過。'
};

function describeRecord({ previous, isRecord, isBetterRank }, rank) {
    if (!previous) return '第一次過關，已記錄成績。';
    const promotion = isBetterRank ? `評級從 ${previous.rank} 進步到 ${rank}` : '';
    if (isRecord) return `新紀錄，之前最佳 ${previous.score} 分。${promotion && `${promotion}。`}`;
    if (promotion) return `${promotion}，最佳分數仍是 ${previous.score} 分。`;
    return `本關最佳 ${previous.score} 分，最佳評級 ${previous.rank}。`;
}

class Dialog {
    constructor(id, onClose) {
        this.root = byId(id);
        this.root.addEventListener('close', () => {
            const choice = this.root.returnValue;
            this.root.returnValue = '';
            heldKeys.expire();
            onClose(choice);
        });
    }

    get isOpen() {
        return this.root.open;
    }

    open() {
        heldKeys.expire();
        if (!this.root.open) this.root.showModal();
    }

    close(choice = '') {
        if (this.root.open) this.root.close(choice);
    }

    closeOnBackdrop() {
        const outside = (e) => {
            const box = this.root.getBoundingClientRect();
            return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
        };
        let pressedOutside = false;
        this.root.addEventListener('pointerdown', (e) => {
            pressedOutside = outside(e);
        });
        this.root.addEventListener('click', (e) => {
            if (pressedOutside && e.target === this.root && outside(e)) this.close();
            pressedOutside = false;
        });
    }
}

export class ResultDialog extends Dialog {
    constructor(onClose) {
        super('result-dialog', onClose);
        this.el = {
            badge: byId('result-badge'),
            eyebrow: byId('result-eyebrow'),
            title: byId('result-title'),
            score: byId('result-score'),
            turns: byId('result-turns'),
            time: byId('result-time'),
            total: byId('result-total'),
            note: byId('result-note'),
            next: byId('btn-next'),
            replay: byId('btn-replay')
        };
        this.root.addEventListener('keydown', (e) => {
            if (e.code !== 'KeyR' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
            e.preventDefault();
            this.close('replay');
        });
    }

    fill(session, profile) {
        this.el.score.textContent = String(session.score);
        this.el.turns.textContent = `${session.state.turn} / ${session.level.par}`;
        this.el.time.textContent = formatDuration(session.timeMs);
        this.el.total.textContent = String(totalScore(profile));
    }

    showWin(session, profile, record) {
        this.fill(session, profile);
        this.el.badge.dataset.rank = session.rank;
        this.el.badge.textContent = session.rank;
        this.el.eyebrow.textContent = `第 ${session.level.level} 關過關，評級 ${session.rank}`;
        this.el.title.textContent = RANK_TITLES[session.rank];
        this.el.note.textContent = describeRecord(record, session.rank);
        this.el.note.classList.toggle('is-record', record.isRecord || record.isBetterRank);
        this.present(true);
    }

    showLose(session, profile) {
        const { kind } = session.level.ghosts[session.state.caughtBy];
        this.fill(session, profile);
        this.el.badge.dataset.rank = 'lost';
        const icon = document.createElement('canvas');
        icon.width = 56;
        icon.className = 'badge-ghost';
        this.el.badge.replaceChildren(icon);
        this.el.eyebrow.textContent = `第 ${session.level.level} 關失敗`;
        this.el.title.textContent = `被${GHOST_KINDS[kind].name}抓到了`;
        this.el.note.textContent = LOSE_TIPS[kind];
        this.el.note.classList.remove('is-record');
        this.present(false);
        paintIcon(icon, ICONS[kind]);
    }

    present(won) {
        this.el.next.hidden = !won;
        this.el.replay.classList.toggle('btn-primary', !won);
        this.el.replay.classList.toggle('btn-quiet', won);
        this.el.replay.firstElementChild.textContent = won ? '重玩本關' : '再試一次';
        this.open();
        (won ? this.el.next : this.el.replay).focus();
    }
}

export class LevelsDialog extends Dialog {
    constructor(onClose) {
        super('levels-dialog', onClose);
        this.grid = byId('levels-grid');
        this.summary = byId('levels-summary');
        this.warning = byId('levels-warning');
        this.list = byId('levels-list');
        this.confirm = byId('levels-confirm');
        this.question = byId('levels-question');
        this.leave = byId('btn-leave-level');
        this.stay = byId('btn-stay-level');
        this.progress = null;
        this.wanted = null;
        this.leaveGate = new QuietGate();
        byId('btn-close-levels').addEventListener('click', () => this.close());
        this.closeOnBackdrop();
        this.grid.addEventListener('click', (e) => {
            const button = e.target.closest('[data-level]');
            if (button) this.pick(button);
        });
        this.leave.addEventListener('click', () => {
            if (this.leaveGate.pass()) this.close(this.wanted.dataset.level);
        });
        this.stay.addEventListener('click', () => {
            const { wanted } = this;
            this.ask(null);
            wanted.focus();
        });
    }

    pick(button) {
        const { level } = button.dataset;
        if (this.progress && Number(level) !== this.progress.level) this.ask(button);
        else this.close(level);
    }

    ask(button) {
        heldKeys.expire();
        this.wanted = button;
        this.list.hidden = button !== null;
        this.confirm.hidden = button === null;
        this.warning.hidden = button !== null || this.progress === null;
        if (!button) return;
        const { level, turns } = this.progress;
        this.question.textContent = `換到第 ${button.dataset.level} 關？第 ${level} 關走的 ${turns} 步會清掉。`;
        this.leave.textContent = `換到第 ${button.dataset.level} 關`;
        this.stay.textContent = '先不換';
        this.leaveGate.arm();
        this.stay.focus();
    }

    show(profile, progress) {
        const cleared = Object.keys(profile.records).length;
        this.progress = progress;
        this.ask(null);
        this.summary.textContent = `已過 ${cleared} 關，總分 ${totalScore(profile)}`;
        this.warning.textContent = progress ? `換關會清掉第 ${progress.level} 關走的 ${progress.turns} 步。` : '';
        this.grid.replaceChildren(...Array.from({ length: profile.highestLevel }, (_, i) => {
            const level = i + 1;
            const record = profile.records[level];
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'level-tile';
            button.dataset.level = String(level);
            const current = level === profile.activeLevel;
            if (current) button.setAttribute('aria-current', 'true');
            button.setAttribute('aria-label', record
                ? `第 ${level} 關，評級 ${record.rank}，最佳 ${record.score} 分`
                : `第 ${level} 關，尚未過關`);
            const number = document.createElement('span');
            number.className = 'level-number';
            number.textContent = String(level);
            const rank = document.createElement('span');
            rank.className = 'level-rank';
            rank.textContent = record ? `${record.rank} · ${record.score}` : '未過關';
            button.append(number, rank);
            item.append(button);
            return item;
        }));
        this.open();
        const active = this.grid.querySelector('[aria-current]');
        active.focus();
        active.scrollIntoView({ block: 'nearest' });
    }
}

export class HelpDialog extends Dialog {
    constructor(onClose) {
        super('help-dialog', onClose);
        this.details = byId('help-more');
        this.body = byId('help-body');
        byId('btn-close-help').addEventListener('click', () => this.close());
        byId('btn-start').addEventListener('click', () => this.close());
        this.closeOnBackdrop();
    }

    show({ withDetails }) {
        this.details.open = withDetails;
        this.open();
        this.body.scrollTop = 0;
        for (const canvas of this.root.querySelectorAll('canvas[data-icon]')) {
            paintIcon(canvas, ICONS[canvas.dataset.icon]);
        }
    }
}
