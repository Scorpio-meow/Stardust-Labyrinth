import { SoundSynth } from './audio/soundSynth.js';
import { DIRECTIONS, GHOST_KINDS, ITEM_KINDS, RULES } from './core/constants.js';
import { bearing, describeSurroundings } from './core/describe.js';
import { getNewcomers } from './core/difficulty.js';
import { LevelSource } from './core/levelSource.js';
import { GameSession } from './core/session.js';
import { SaveStore, updateRecord } from './core/storage.js';
import { COLORS } from './render/sprites.js';
import { StageRenderer } from './render/stage.js';
import { HelpDialog, LevelsDialog, ResultDialog } from './ui/dialogs.js';
import { byId } from './ui/dom.js';
import { heldKeys } from './ui/heldKeys.js';
import { Announcer, HudView, StageOverlay } from './ui/hud.js';
import { InputController } from './ui/input.js';
import { QuietGate } from './ui/quietGate.js';

const NEAR_DISTANCE = 3;
const AWAY_DISTANCE = 5;
const RESULT_DELAY_MS = 700;
const NEWCOMER_TOAST = { durationMs: 12000, keepMs: 2000 };
const ITEM_TOAST = { keepMs: 1200 };
const DESCRIBE_TOAST = { durationMs: 8000 };
const SLOW_LOAD_MS = 800;

function getLocalStorage() {
    try {
        return window.localStorage;
    } catch (error) {
        console.warn('無法使用 localStorage，進度不會保存:', error);
        return null;
    }
}

class App {
    constructor() {
        this.store = new SaveStore(getLocalStorage());
        this.profile = this.store.load();
        this.session = new GameSession(() => performance.now());
        this.source = new LevelSource();
        this.ticket = 0;
        this.arrived = null;
        this.restartGate = new QuietGate();
        this.sound = new SoundSynth();
        this.sound.enabled = this.profile.sound;
        this.renderer = new StageRenderer(byId('game-canvas'));
        this.hud = new HudView();
        this.announcer = new Announcer();
        this.board = byId('board');
        this.resultTimer = 0;
        this.introducePending = false;
        this.nearby = new Set();
        this.alarmed = new Set();
        this.blockedAt = '';
        this.overlay = new StageOverlay({
            onResume: () => this.resume(),
            onRestart: () => this.command('restart'),
            onLevels: () => this.openLevels()
        });
        this.result = new ResultDialog((choice) => {
            const won = this.session.state.status === 'won';
            if (won && choice !== 'replay') this.loadLevel(this.session.level.level + 1);
            else this.restart();
        });
        this.help = new HelpDialog(() => this.afterDialog());
        this.levels = new LevelsDialog((choice) => this.chooseLevel(choice));
        this.input = new InputController({
            surface: this.board,
            pad: byId('pad'),
            onMove: (action, isHeld) => this.act(action, isHeld),
            onCommand: (command) => this.command(command),
            isBlocked: () => this.isBlocked
        });
    }

    get hasDialog() {
        return this.result.isOpen || this.help.isOpen || this.levels.isOpen;
    }

    get isBlocked() {
        return this.hasDialog || this.overlay.mode !== null || !this.session.isPlaying;
    }

    get waitingSave() {
        return this.session.level === null ? this.profile.session : null;
    }

    get progress() {
        const { session, waitingSave } = this;
        if (waitingSave) return { level: waitingSave.level, turns: waitingSave.moves.length };
        return session.isPlaying && session.state.turn > 0 ? { level: session.level.level, turns: session.state.turn } : null;
    }

    async init() {
        this.watchMotion();
        this.watchPixelRatio();
        this.hud.renderSound(this.profile.sound);
        this.sound.bind(window);
        heldKeys.bind(window);
        this.input.bind();
        this.bindButtons();
        new ResizeObserver(([entry]) => {
            this.renderer.resize(entry.contentRect.width, entry.contentRect.height);
        }).observe(this.board);
        setInterval(() => {
            if (this.session.level) this.hud.renderTime(this.session.timeMs);
        }, 250);
        document.addEventListener('visibilitychange', () => {
            this.sound.setHidden(document.visibilityState === 'hidden');
            if (document.visibilityState === 'hidden') {
                if (!this.isBlocked && this.session.state.turn > 0) this.pause();
                this.persist();
            }
        });
        window.addEventListener('pagehide', () => this.persist());
        await this.loadLevel(this.profile.activeLevel, this.profile.session);
    }

    watchMotion() {
        const query = window.matchMedia('(prefers-reduced-motion: reduce)');
        const apply = () => {
            this.renderer.reducedMotion = query.matches;
            this.renderer.invalidate();
        };
        query.addEventListener('change', apply);
        apply();
    }

    watchPixelRatio() {
        const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
        query.addEventListener('change', () => {
            this.renderer.resize(this.renderer.width, this.renderer.height);
            this.watchPixelRatio();
        }, { once: true });
    }

    bindButtons() {
        for (const name of ['pause', 'describe', 'levels', 'sound', 'help']) {
            byId(`btn-${name}`).addEventListener('click', (e) => {
                this.command(name);
                if (e.detail > 0 && !this.isBlocked) this.board.focus({ preventScroll: true });
            });
        }
    }

    persist() {
        if (!this.session.level) return;
        this.profile.session = this.session.snapshot();
        this.store.save(this.profile);
    }

    abandonLoad() {
        this.ticket++;
        this.arrived = null;
        this.source.cancel();
    }

    whenUncovered(action) {
        if (this.hasDialog) this.arrived = action;
        else action();
    }

    async loadLevel(number, snapshot = null) {
        this.abandonLoad();
        const { ticket } = this;
        clearTimeout(this.resultTimer);
        this.session.pauseClock();
        this.renderer.setActive(false);
        this.announcer.clearToast();
        this.overlay.show('loading', `正在產生第 ${number} 關`, '產生迷宮，並確認真的走得完', {
            instant: !this.source.inBackground
        });
        const slowTimer = setTimeout(() => this.announcer.say(`正在產生第 ${number} 關`), SLOW_LOAD_MS);
        let level;
        try {
            level = await this.source.load(number);
        } catch (error) {
            if (ticket !== this.ticket) return;
            console.error(`第 ${number} 關產生失敗:`, error);
            this.whenUncovered(() => this.showFailure());
            return;
        } finally {
            clearTimeout(slowTimer);
        }
        if (ticket === this.ticket) this.whenUncovered(() => this.enterLevel(level, snapshot));
    }

    enterLevel(level, snapshot) {
        this.session.load(level, snapshot);
        this.profile.activeLevel = level.level;
        this.profile.highestLevel = Math.max(this.profile.highestLevel, level.level);
        this.nearby.clear();
        this.alarmed.clear();
        this.renderer.setLevel(level, this.session.map, this.session.state);
        this.hud.renderLevel(level);
        this.hud.render(this.session);
        this.persist();
        this.overlay.hide();
        if (this.session.state.turn > 0) {
            this.pause('已接回上次的進度');
        } else if (this.profile.seenHelp) {
            this.renderer.setActive(true);
            this.introduce(level, true);
        } else {
            this.introducePending = true;
        }
        if (!this.profile.seenHelp) this.openHelp({ withDetails: false });
    }

    showFailure() {
        const title = '這一關產生失敗';
        const advice = '找不到能走完的迷宮，請先玩其他關卡。';
        this.overlay.show('error', title, advice);
        this.announcer.say(`${title}。${advice}`);
        this.overlay.levels.focus();
    }

    introduce(level, isFirstLook) {
        this.introducePending = false;
        this.board.focus({ preventScroll: true });
        const kinds = isFirstLook ? getNewcomers(level.level) : [];
        const newcomers = this.describeNewcomers(kinds);
        if (newcomers) {
            const cells = [...level.ghosts, ...level.items].filter(({ kind }) => kinds.includes(kind)).map(({ cell }) => cell);
            this.toast(newcomers, NEWCOMER_TOAST, cells);
        }
        const names = [...new Set(level.ghosts.map((ghost) => GHOST_KINDS[ghost.kind].name))].join('、');
        const summary = `第 ${level.level} 關，${level.stars.length} 顆星塵，${level.ghosts.length} 隻幽靈：${names}。`;
        const lesson = newcomers && `${newcomers}。`;
        this.announcer.say(`${summary}${lesson}${describeSurroundings(level, this.session.map, this.session.state)}`);
    }

    describeNewcomers(kinds) {
        return kinds.map((kind) => {
            const label = kind in GHOST_KINDS ? '新幽靈' : '新道具';
            const { name, trait } = GHOST_KINDS[kind] ?? ITEM_KINDS[kind];
            return `${label}「${name}」：${trait}`;
        }).join('；');
    }

    bump(action, isHeld) {
        const spot = `${this.session.state.turn} ${action}`;
        if (isHeld && this.blockedAt === spot) return;
        this.blockedAt = spot;
        this.sound.playBlocked();
        this.renderer.bump(action);
        this.announcer.say(`${DIRECTIONS[action].label}方是牆`);
    }

    act(action, isHeld) {
        const { moved, events } = this.session.act(action);
        if (!moved) {
            this.bump(action, isHeld);
            return;
        }
        const { state } = this.session;
        this.renderer.setState(state, isHeld ? 'steady' : 'step');
        this.announcer.stepToast(this.renderer.roomAround([]));
        this.hud.render(this.session);
        if (events.length === 0) this.sound.playStep();
        const messages = events.map((event) => this.present(event)).filter(Boolean);
        const nearing = this.findNearing(state);
        messages.push(...nearing.map((i) => this.describeNearing(state, i)));
        this.alarm([...nearing, ...events.filter(({ type }) => type === 'alert').map(({ ghost }) => ghost)]);
        if (messages.length > 0) this.announcer.say(messages.join('，'));
        if (state.status !== 'playing') this.finish();
    }

    ghostName(index) {
        return GHOST_KINDS[this.session.level.ghosts[index].kind].name;
    }

    present(event) {
        const { level, state } = this.session;
        const { renderer, sound } = this;
        switch (event.type) {
            case 'star':
                renderer.pickUp(event.cell, () => renderer.burst(event.cell, COLORS.star));
                sound.playStar(1 - event.left / level.stars.length);
                return event.left > 0 ? `撿到星塵，剩 ${event.left} 顆` : '撿到最後一顆星塵';
            case 'item': {
                const { name, trait } = ITEM_KINDS[event.kind];
                renderer.pickUp(event.cell, () => renderer.ring(event.cell, COLORS[event.kind]));
                if (event.kind === 'freeze') sound.playFreeze();
                else sound.playDispel();
                this.toast(`${name} ${event.turns} 回合：${trait}`, ITEM_TOAST);
                return `撿到${name}，持續 ${event.turns} 回合，${trait}`;
            }
            case 'dispelled':
                renderer.burst(event.cell, COLORS[level.ghosts[event.ghost].kind], 16);
                sound.playSendAway();
                this.toast(`${this.ghostName(event.ghost)}離場 ${RULES.awayTurns} 回合`, ITEM_TOAST);
                return `趕走${this.ghostName(event.ghost)}`;
            case 'returned':
                renderer.ring(state.ghosts[event.ghost].cell, COLORS[level.ghosts[event.ghost].kind]);
                return `${this.ghostName(event.ghost)}回來了`;
            case 'alert':
                return `${this.ghostName(event.ghost)}發現你了`;
            case 'effectEnd':
                sound.playEffectEnd();
                return `${ITEM_KINDS[event.kind].name}結束`;
            case 'caught':
                renderer.ring(state.player, COLORS.danger);
                sound.playLose();
                return `被${this.ghostName(event.ghost)}抓到了`;
            case 'won':
                renderer.celebrate();
                sound.playWin();
                return `第 ${level.level} 關過關`;
            default:
                throw new Error(`未知的事件: ${event.type}`);
        }
    }

    findNearing(state) {
        const { map } = this.session;
        const isHarmless = state.freeze > 0 || state.dispel > 0;
        const nearing = [];
        state.ghosts.forEach((ghost, i) => {
            const distance = ghost.away > 0 || isHarmless ? Infinity : map.distance(state.player, ghost.cell);
            if (distance >= AWAY_DISTANCE) this.nearby.delete(i);
            if (distance === Infinity || (distance >= AWAY_DISTANCE && ghost.alert === 0)) this.alarmed.delete(i);
            if (distance > NEAR_DISTANCE || this.nearby.has(i) || state.status !== 'playing') return;
            this.nearby.add(i);
            nearing.push(i);
        });
        return nearing;
    }

    describeNearing(state, index) {
        const { map } = this.session;
        const { cell } = state.ghosts[index];
        return `${this.ghostName(index)}靠近，在${bearing(map, state.player, cell)} ${map.distance(state.player, cell)} 步`;
    }

    alarm(ghosts) {
        if (ghosts.some((i) => !this.alarmed.has(i))) this.sound.playAlert();
        for (const i of ghosts) this.alarmed.add(i);
    }

    finish() {
        const { session, profile } = this;
        const won = session.state.status === 'won';
        const record = won
            ? updateRecord(profile, session.level.level, {
                score: session.score,
                turns: session.state.turn,
                timeMs: session.timeMs,
                rank: session.rank
            })
            : null;
        if (won) profile.activeLevel = session.level.level + 1;
        this.persist();
        this.resultTimer = setTimeout(() => {
            this.renderer.setActive(false);
            this.announcer.clearToast();
            if (won) this.result.showWin(session, profile, record);
            else this.result.showLose(session, profile);
        }, RESULT_DELAY_MS);
    }

    toast(message, options, cells = []) {
        this.announcer.toast(message, this.renderer.roomAround(cells), options);
    }

    restart() {
        this.announcer.clearToast();
        this.session.restart();
        this.profile.activeLevel = this.session.level.level;
        this.nearby.clear();
        this.alarmed.clear();
        this.renderer.setLevel(this.session.level, this.session.map, this.session.state);
        this.hud.resetProgress();
        this.hud.render(this.session);
        this.persist();
        this.overlay.hide();
        this.renderer.setActive(true);
        this.introduce(this.session.level, false);
    }

    askRestart() {
        this.suspend();
        this.announcer.clearToast();
        const title = '要重玩本關嗎？';
        const loss = `第 ${this.session.level.level} 關走的 ${this.session.state.turn} 步與 ${this.session.score} 分會清掉。`;
        this.overlay.show('confirm', title, loss);
        this.restartGate.arm();
        this.announcer.say(`${title}${loss}`);
        this.overlay.resume.focus();
    }

    pause(title = '已暫停') {
        this.suspend();
        this.announcer.clearToast();
        const { state, level } = this.session;
        this.overlay.show('paused', title, `第 ${level.level} 關，走了 ${state.turn} 步，目前 ${this.session.score} 分`);
        this.announcer.say(title);
        this.overlay.resume.focus();
    }

    resume() {
        this.overlay.hide();
        this.renderer.setActive(true);
        if (this.session.state.turn > 0) this.session.resumeClock();
        this.board.focus({ preventScroll: true });
        this.announcer.say('繼續');
    }

    suspend() {
        this.session.pauseClock();
        this.renderer.setActive(false);
    }

    afterDialog() {
        if (this.arrived) {
            const { arrived } = this;
            this.arrived = null;
            arrived();
            return;
        }
        if (this.overlay.mode !== null || !this.session.isPlaying) return;
        this.renderer.setActive(true);
        if (this.session.state.turn > 0) this.session.resumeClock();
        if (this.introducePending) this.introduce(this.session.level, true);
        else this.board.focus({ preventScroll: true });
    }

    openLevels() {
        this.suspend();
        this.levels.show(this.profile, this.progress);
    }

    chooseLevel(choice) {
        const { session, overlay, waitingSave } = this;
        const number = Number(choice);
        const isCurrent = number === session.level?.level && session.isPlaying;
        if (choice && !isCurrent) {
            this.loadLevel(number, waitingSave?.level === number ? waitingSave : null);
        } else if (choice && overlay.mode !== null) {
            this.abandonLoad();
            this.resume();
        } else {
            this.afterDialog();
        }
    }

    openHelp({ withDetails }) {
        this.profile.seenHelp = true;
        this.persist();
        this.suspend();
        this.help.show({ withDetails });
    }

    toggleSound() {
        this.profile.sound = !this.profile.sound;
        this.sound.setEnabled(this.profile.sound);
        this.hud.renderSound(this.profile.sound);
        this.persist();
        this.sound.playClick();
        this.announcer.say(this.profile.sound ? '音效已開啟' : '音效已關閉');
    }

    command(name) {
        if (name === 'sound') {
            this.toggleSound();
            return;
        }
        if (this.hasDialog) return;
        const { mode } = this.overlay;
        const ended = mode === null && !this.session.isPlaying;
        switch (name) {
            case 'pause':
                if (mode === 'paused' || mode === 'confirm') this.resume();
                else if (!this.isBlocked) this.pause();
                return;
            case 'restart':
                if (mode === 'confirm') {
                    if (this.restartGate.pass()) this.restart();
                } else if (mode === 'paused' && this.session.state.turn === 0) this.restart();
                else if (mode === 'paused' || (!this.isBlocked && this.session.state.turn > 0)) this.askRestart();
                return;
            case 'describe': {
                if (this.isBlocked) return;
                const text = describeSurroundings(this.session.level, this.session.map, this.session.state);
                this.announcer.say(text);
                this.toast(text, DESCRIBE_TOAST);
                return;
            }
            case 'levels':
                if (!ended) this.openLevels();
                return;
            case 'help':
                if (!ended) this.openHelp({ withDetails: true });
                return;
            default:
                throw new Error(`未知的指令: ${name}`);
        }
    }
}

new App().init();
