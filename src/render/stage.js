import { DIRECTIONS, HOLD_STEP_MS } from '../core/constants.js';
import { interceptTarget, restsOnTurn } from '../core/ghosts.js';
import { stepToward } from '../core/maze.js';
import { COLORS, drawGhost, drawItem, drawPlayer, drawStar } from './sprites.js';

const BUMP_MS = 170;
const BUMP_REACH = 0.1;
const IDLE_FRAME_MS = 30;
const WALL_WIDTH = 0.5;
const STACK_SPREAD = 0.32;
const PEEK_RISE = 0.3;

const PACES = {
    step: { ms: 110, arriveMs: 65, ease: (t) => 1 - (1 - t) ** 3 },
    steady: { ms: HOLD_STEP_MS, arriveMs: 105, ease: (t) => t }
};

export function ghostOffsets({ player, ghosts }) {
    return ghosts.map((ghost, i) => {
        const underPlayer = ghost.cell === player;
        if (ghost.away > 0 && !underPlayer) return { x: 0, y: 0 };
        const peers = [...ghosts.keys()].filter((k) => ghosts[k].cell === ghost.cell && (underPlayer || ghosts[k].away === 0));
        const slot = peers.indexOf(i) - (peers.length - 1) / 2;
        if (!underPlayer) return { x: slot * STACK_SPREAD, y: 0 };
        const x = peers.length === 1 ? STACK_SPREAD : (slot / (peers.length - 1)) * STACK_SPREAD * 2;
        return { x, y: -PEEK_RISE };
    });
}

export class StageRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.walls = document.createElement('canvas');
        this.reducedMotion = false;
        this.active = false;
        this.width = 0;
        this.height = 0;
        this.level = null;
        this.map = null;
        this.state = null;
        this.positions = [];
        this.origins = [];
        this.tweenStart = 0;
        this.pace = PACES.step;
        this.arrivals = [];
        this.bumped = null;
        this.particles = [];
        this.rings = [];
        this.frame = 0;
        this.isDirty = false;
        this.lastTime = 0;
    }

    setLevel(level, map, state) {
        this.level = level;
        this.map = map;
        this.routes = level.ghosts.map((ghost) => (ghost.kind === 'patroller' ? this.traceRoute(ghost.route) : null));
        this.arrivals = [];
        this.bumped = null;
        this.particles = [];
        this.rings = [];
        this.layout();
        this.setState(state, null);
    }

    traceRoute(route) {
        const cells = [route[0]];
        for (let i = 0; i < route.length; i++) {
            const target = route[(i + 1) % route.length];
            while (cells.at(-1) !== target) cells.push(stepToward(this.map, cells.at(-1), target));
        }
        return cells;
    }

    targetPositions(state) {
        const offsets = [{ x: 0, y: 0 }, ...ghostOffsets(state)];
        return [state.player, ...state.ghosts.map((g) => g.cell)].map((cell, i) => ({
            x: this.map.xOf(cell) + offsets[i].x,
            y: this.map.yOf(cell) + offsets[i].y
        }));
    }

    setState(state, pace = 'step') {
        const previous = this.state;
        const targets = this.targetPositions(state);
        const now = performance.now();
        if (pace && !this.reducedMotion && this.positions.length === targets.length) {
            this.origins = this.positions.map((p, i) => {
                const sentHome = i > 0 && state.ghosts[i - 1].away > 0 && previous.ghosts[i - 1].away === 0;
                return sentHome ? targets[i] : { ...p };
            });
            this.tweenStart = now;
            this.pace = PACES[pace];
        } else {
            this.origins = targets;
            this.tweenStart = 0;
        }
        if (this.reducedMotion) this.rings = [];
        this.state = state;
        this.targets = targets;
        this.invalidate();
    }

    resize(width, height) {
        this.width = width;
        this.height = height;
        const ratio = Math.min(window.devicePixelRatio || 1, 3);
        this.canvas.width = Math.max(1, Math.round(width * ratio));
        this.canvas.height = Math.max(1, Math.round(height * ratio));
        this.ratio = ratio;
        this.layout();
        this.invalidate();
    }

    layout() {
        if (!this.map || this.width === 0 || this.height === 0) return;
        const padding = Math.min(20, this.width * 0.02);
        const spanX = this.map.width - 1 + WALL_WIDTH;
        const spanY = this.map.height - 1 + WALL_WIDTH;
        this.cell = Math.min((this.width - padding * 2) / spanX, (this.height - padding * 2) / spanY, 62);
        this.offsetX = (this.width - (this.map.width - 1) * this.cell) / 2;
        this.offsetY = (this.height - (this.map.height - 1) * this.cell) / 2;
        this.paintWalls();
    }

    roomAround(cells) {
        const rows = [this.state.player, ...cells].map((cell) => this.map.yOf(cell));
        const topOf = (row) => this.offsetY + (row - 0.5) * this.cell;
        return { above: topOf(Math.min(...rows)), below: this.height - topOf(Math.max(...rows)) - this.cell };
    }

    paintWalls() {
        const { map, cell, ratio } = this;
        this.walls.width = this.canvas.width;
        this.walls.height = this.canvas.height;
        const ctx = this.walls.getContext('2d');
        ctx.scale(ratio, ratio);
        ctx.translate(this.offsetX, this.offsetY);
        ctx.scale(cell, cell);
        ctx.beginPath();
        for (let y = 0; y < map.height; y++) {
            for (let x = 0; x < map.width; x++) {
                if (map.rows[y][x] !== '#') continue;
                ctx.moveTo(x, y);
                ctx.lineTo(x, y);
                if (map.rows[y][x + 1] === '#') {
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + 1, y);
                }
                if (map.rows[y + 1]?.[x] === '#') {
                    ctx.moveTo(x, y);
                    ctx.lineTo(x, y + 1);
                }
            }
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = WALL_WIDTH;
        ctx.strokeStyle = COLORS.wallEdge;
        ctx.stroke();
        ctx.lineWidth = WALL_WIDTH - 3 / cell;
        ctx.strokeStyle = COLORS.wall;
        ctx.stroke();
    }

    setActive(active) {
        this.active = active;
        this.invalidate();
    }

    invalidate() {
        this.isDirty = true;
        this.schedule();
    }

    schedule() {
        if (this.frame || !this.state || !this.cell) return;
        this.frame = requestAnimationFrame((time) => {
            this.frame = 0;
            if (!this.isDirty && time - this.lastTime < IDLE_FRAME_MS) {
                this.schedule();
                return;
            }
            this.isDirty = false;
            this.draw(time);
        });
    }

    bump(direction) {
        this.bumped = { ...DIRECTIONS[direction], at: performance.now() };
        this.invalidate();
    }

    pickUp(cell, effect) {
        if (this.tweenStart === 0) effect();
        else this.arrivals.push({ cell, effect, at: this.tweenStart + this.pace.arriveMs });
    }

    settleArrivals(time) {
        const reached = this.arrivals.filter(({ at }) => time >= at);
        this.arrivals = this.arrivals.filter(({ at }) => time < at);
        for (const { effect } of reached) effect();
    }

    burst(cell, color, count = 12) {
        if (this.reducedMotion) return;
        for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
            const speed = 1.4 + Math.random() * 2.2;
            this.particles.push({
                x: this.map.xOf(cell),
                y: this.map.yOf(cell),
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1,
                color
            });
        }
    }

    ring(cell, color) {
        this.rings.push({ x: this.map.xOf(cell), y: this.map.yOf(cell), color, life: this.reducedMotion ? 0.45 : 1 });
    }

    celebrate() {
        for (const cell of this.level.stars) this.burst(cell, COLORS.star, 8);
        this.burst(this.state.player, COLORS.player, 20);
    }

    at(x, y, draw) {
        const { ctx } = this;
        ctx.save();
        ctx.translate(x, y);
        draw(ctx);
        ctx.restore();
    }

    draw(time) {
        const { ctx, state, level, map } = this;
        const dt = Math.min(0.05, (time - this.lastTime) / 1000);
        this.lastTime = time;
        const progress = this.tweenStart === 0 ? 1 : Math.min(1, Math.max(0, (time - this.tweenStart) / this.pace.ms));
        const eased = this.pace.ease(progress);
        this.positions = this.targets.map((target, i) => ({
            x: this.origins[i].x + (target.x - this.origins[i].x) * eased,
            y: this.origins[i].y + (target.y - this.origins[i].y) * eased
        }));
        this.settleArrivals(time);
        const isWaiting = (cell) => this.arrivals.some((arrival) => arrival.cell === cell);
        const seconds = this.reducedMotion ? 0 : time / 1000;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.drawImage(this.walls, 0, 0);
        ctx.scale(this.ratio, this.ratio);
        ctx.translate(this.offsetX, this.offsetY);
        ctx.scale(this.cell, this.cell);

        this.drawHints();
        level.stars.forEach((cell, i) => {
            if (!(state.stars & (1 << i)) && !isWaiting(cell)) return;
            this.at(map.xOf(cell), map.yOf(cell), (c) => drawStar(c, 0.75 + 0.25 * Math.sin(seconds * 2.4 + i * 1.7)));
        });
        level.items.forEach((item, i) => {
            if (!(state.items & (1 << i)) && !isWaiting(item.cell)) return;
            const lift = this.reducedMotion ? 0 : Math.sin(seconds * 2 + i) * 0.04;
            this.at(map.xOf(item.cell), map.yOf(item.cell) + lift, (c) => drawItem(c, item.kind));
        });
        this.drawGhosts(seconds);
        const nudge = this.drawBump(time);
        this.at(this.positions[0].x + nudge.x, this.positions[0].y + nudge.y, (c) => drawPlayer(c, state.facing));
        this.drawParticles(dt);

        const moving = progress < 1 || this.bumped || this.arrivals.length > 0 || this.particles.length > 0
            || (!this.reducedMotion && this.rings.length > 0);
        if (moving) this.invalidate();
        else if (this.active && !this.reducedMotion) this.schedule();
    }

    drawBump(time) {
        if (!this.bumped) return { x: 0, y: 0 };
        const { ctx } = this;
        const { dx, dy, at } = this.bumped;
        const progress = Math.max(0, (time - at) / BUMP_MS);
        if (progress >= 1) {
            this.bumped = null;
            return { x: 0, y: 0 };
        }
        const { x, y } = this.positions[0];
        ctx.globalAlpha = 1 - progress;
        ctx.strokeStyle = COLORS.player;
        ctx.lineWidth = 0.09;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + dx * 0.72 - dy * 0.3, y + dy * 0.72 - dx * 0.3);
        ctx.lineTo(x + dx * 0.72 + dy * 0.3, y + dy * 0.72 + dx * 0.3);
        ctx.stroke();
        ctx.globalAlpha = 1;
        const reach = this.reducedMotion ? 0 : Math.sin(progress * Math.PI) * BUMP_REACH;
        return { x: dx * reach, y: dy * reach };
    }

    drawHints() {
        const { ctx, state, level, map } = this;
        level.ghosts.forEach((definition, i) => {
            const ghost = state.ghosts[i];
            if (ghost.away > 0) return;
            if (definition.kind === 'patroller') {
                ctx.beginPath();
                this.routes[i].forEach((cell) => ctx.lineTo(map.xOf(cell), map.yOf(cell)));
                ctx.strokeStyle = COLORS.patroller;
                ctx.globalAlpha = 0.5;
                ctx.lineWidth = 0.05;
                ctx.lineCap = 'round';
                ctx.setLineDash([0.01, 0.25]);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.globalAlpha = 1;
            }
            if (definition.kind === 'interceptor' && state.freeze === 0 && state.dispel === 0) {
                const target = interceptTarget(map, ghost.cell, state.player, state.facing);
                if (target !== state.player) this.drawReticle(map.xOf(target), map.yOf(target));
            }
        });
    }

    drawReticle(x, y) {
        this.at(x, y, (ctx) => {
            ctx.strokeStyle = COLORS.interceptor;
            ctx.globalAlpha = 0.75;
            ctx.lineWidth = 0.05;
            ctx.beginPath();
            for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                ctx.moveTo(sx * 0.38, sy * 0.2);
                ctx.lineTo(sx * 0.38, sy * 0.38);
                ctx.lineTo(sx * 0.2, sy * 0.38);
            }
            ctx.stroke();
        });
    }

    drawGhosts(seconds) {
        const { state, level } = this;
        level.ghosts.forEach((definition, i) => {
            const ghost = state.ghosts[i];
            const position = this.positions[i + 1];
            if (ghost.away > 0) {
                this.at(position.x, position.y, (ctx) => {
                    ctx.strokeStyle = COLORS[definition.kind];
                    ctx.fillStyle = COLORS[definition.kind];
                    ctx.lineWidth = 0.05;
                    ctx.setLineDash([0.12, 0.1]);
                    ctx.beginPath();
                    ctx.arc(0, 0, 0.34, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.scale(0.02, 0.02);
                    ctx.font = '600 20px "Geist Mono", ui-monospace, monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(String(ghost.away), 0, 1);
                });
                return;
            }
            const mode = state.freeze > 0 ? 'frozen' : state.dispel > 0 ? 'dispelled' : 'normal';
            const bob = this.reducedMotion || mode === 'frozen' ? 0 : Math.sin(seconds * 3 + i * 2) * 0.03;
            this.at(position.x, position.y + bob, (ctx) => drawGhost(ctx, definition.kind, {
                mode,
                closed: restsOnTurn(definition, state.turn + 1, state.dispel > 0),
                alert: ghost.alert > 0
            }));
        });
    }

    drawParticles(dt) {
        const { ctx } = this;
        for (const ring of this.rings) {
            ctx.strokeStyle = ring.color;
            ctx.globalAlpha = ring.life;
            ctx.lineWidth = 0.07;
            ctx.beginPath();
            ctx.arc(ring.x, ring.y, 0.5 + (1 - ring.life) * 1.4, 0, Math.PI * 2);
            ctx.stroke();
            if (!this.reducedMotion) ring.life -= dt * 1.8;
        }
        for (const p of this.particles) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt * 1.7;
            if (p.life <= 0) continue;
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 0.08 * p.life + 0.02, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        this.rings = this.rings.filter((ring) => ring.life > 0);
        this.particles = this.particles.filter((p) => p.life > 0);
    }
}
