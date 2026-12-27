export const COLORS = {
    wall: '#26333a',
    wallEdge: '#5b6d75',
    star: '#f3d98b',
    starCore: '#fff6d8',
    player: '#7fdcc0',
    playerCore: '#d9fff2',
    ink: '#0c1013',
    chaser: '#f0958a',
    interceptor: '#bda4f7',
    patroller: '#86b9f5',
    freeze: '#a9def9',
    dispel: '#f7b8e0',
    frozen: '#c5e6f5',
    danger: '#f0958a'
};

const FACING_OFFSET = { up: [0, -1], left: [-1, 0], down: [0, 1], right: [1, 0] };

function star4(ctx, radius, waist) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? radius : waist;
        const angle = (i * Math.PI) / 4 - Math.PI / 2;
        ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    ctx.closePath();
}

export function drawStar(ctx, glow = 1) {
    ctx.fillStyle = COLORS.star;
    ctx.globalAlpha = 0.16 * glow;
    ctx.beginPath();
    ctx.arc(0, 0, 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    star4(ctx, 0.27 + 0.04 * glow, 0.09);
    ctx.fill();
    ctx.fillStyle = COLORS.starCore;
    ctx.beginPath();
    ctx.arc(0, 0, 0.07, 0, Math.PI * 2);
    ctx.fill();
}

function drawSnowflake(ctx, radius) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
        const angle = (i * Math.PI) / 3 + Math.PI / 2;
        ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        ctx.lineTo(-Math.cos(angle) * radius, -Math.sin(angle) * radius);
    }
    ctx.stroke();
}

function drawBurst(ctx, inner, outer) {
    ctx.beginPath();
    ctx.arc(0, 0, inner * 0.55, 0, Math.PI * 2);
    for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
        ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    }
    ctx.stroke();
}

export function drawItem(ctx, kind) {
    ctx.strokeStyle = COLORS[kind];
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.05;
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.roundRect(-0.36, -0.36, 0.72, 0.72, 0.2);
    ctx.fill();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = COLORS[kind];
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    ctx.lineWidth = 0.075;
    if (kind === 'freeze') drawSnowflake(ctx, 0.22);
    else drawBurst(ctx, 0.14, 0.24);
}

export function drawPlayer(ctx, facing) {
    const [dx, dy] = FACING_OFFSET[facing];
    ctx.fillStyle = COLORS.player;
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.arc(0, 0, 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.ellipse(dx * 0.11, dy * 0.11 - 0.02, 0.21, 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.playerCore;
    ctx.beginPath();
    ctx.arc(dx * 0.18 - 0.05, dy * 0.16 - 0.06, 0.05, 0, Math.PI * 2);
    ctx.fill();
}

function hem(ctx, left, right, bottom) {
    const width = (right - left) / 3;
    for (let i = 0; i < 3; i++) {
        const x = right - i * width;
        ctx.quadraticCurveTo(x - width / 4, bottom + 0.09, x - width / 2, bottom - 0.05);
        ctx.quadraticCurveTo(x - width * 0.75, bottom + 0.05, x - width, bottom);
    }
}

const BODIES = {
    chaser(ctx) {
        ctx.moveTo(-0.33, 0.3);
        ctx.lineTo(-0.33, -0.1);
        ctx.lineTo(-0.36, -0.42);
        ctx.lineTo(-0.13, -0.27);
        ctx.quadraticCurveTo(0, -0.31, 0.13, -0.27);
        ctx.lineTo(0.36, -0.42);
        ctx.lineTo(0.33, -0.1);
        ctx.lineTo(0.33, 0.3);
        hem(ctx, -0.33, 0.33, 0.3);
    },
    interceptor(ctx) {
        ctx.moveTo(0, -0.45);
        ctx.lineTo(0.4, 0);
        ctx.lineTo(0, 0.45);
        ctx.lineTo(-0.4, 0);
    },
    patroller(ctx) {
        ctx.moveTo(-0.36, 0.3);
        ctx.lineTo(-0.36, -0.12);
        ctx.quadraticCurveTo(-0.34, -0.4, 0, -0.4);
        ctx.quadraticCurveTo(0.34, -0.4, 0.36, -0.12);
        ctx.lineTo(0.36, 0.3);
    }
};

function drawEyes(ctx, kind, closed) {
    ctx.fillStyle = COLORS.ink;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 0.06;
    ctx.lineCap = 'round';
    if (kind === 'patroller') {
        ctx.beginPath();
        if (closed) {
            ctx.moveTo(-0.17, -0.06);
            ctx.lineTo(0.17, -0.06);
            ctx.stroke();
        } else {
            ctx.arc(0, -0.06, 0.16, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0.04, -0.1, 0.055, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(-0.34, 0.18);
        ctx.lineTo(0.34, 0.18);
        ctx.stroke();
        return;
    }
    for (const side of [-1, 1]) {
        ctx.beginPath();
        if (closed) {
            ctx.moveTo(side * 0.06, -0.02);
            ctx.lineTo(side * 0.19, -0.02);
            ctx.stroke();
        } else if (kind === 'chaser') {
            ctx.moveTo(side * 0.05, -0.02);
            ctx.lineTo(side * 0.22, -0.13);
            ctx.lineTo(side * 0.2, 0.05);
            ctx.closePath();
            ctx.fill();
        } else {
            ctx.ellipse(side * 0.12, -0.04, 0.05, 0.08, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (kind === 'interceptor') {
        ctx.beginPath();
        ctx.moveTo(-0.1, 0.13);
        ctx.lineTo(0, 0.22);
        ctx.lineTo(0.1, 0.13);
        ctx.stroke();
    }
}

export function drawGhost(ctx, kind, { mode = 'normal', closed = false, alert = false } = {}) {
    const color = mode === 'frozen' ? COLORS.frozen : COLORS[kind];
    ctx.lineJoin = 'round';
    ctx.beginPath();
    BODIES[kind](ctx);
    ctx.closePath();
    ctx.fillStyle = mode === 'dispelled' ? COLORS.ink : color;
    ctx.fill();
    ctx.lineWidth = 0.06;
    ctx.strokeStyle = color;
    ctx.setLineDash(mode === 'dispelled' ? [0.1, 0.09] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    if (mode === 'dispelled') {
        ctx.fillStyle = color;
        for (const side of [-1, 1]) {
            ctx.beginPath();
            if (closed) ctx.rect(side * 0.12 - 0.07, -0.07, 0.14, 0.05);
            else ctx.arc(side * 0.12, -0.05, 0.055, 0, Math.PI * 2);
            ctx.fill();
        }
        return;
    }
    drawEyes(ctx, kind, closed || mode === 'frozen');
    if (mode === 'frozen') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        ctx.moveTo(-0.24, 0.02);
        ctx.lineTo(-0.12, -0.24);
        ctx.moveTo(-0.14, 0.02);
        ctx.lineTo(-0.06, -0.16);
        ctx.stroke();
    }
    if (alert) {
        ctx.fillStyle = COLORS.star;
        ctx.beginPath();
        ctx.roundRect(0.3, -0.56, 0.11, 0.24, 0.05);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0.355, -0.24, 0.06, 0, Math.PI * 2);
        ctx.fill();
    }
}

export const ICONS = {
    player: (ctx) => drawPlayer(ctx, 'right'),
    star: (ctx) => drawStar(ctx),
    chaser: (ctx) => drawGhost(ctx, 'chaser'),
    interceptor: (ctx) => drawGhost(ctx, 'interceptor'),
    patroller: (ctx) => drawGhost(ctx, 'patroller'),
    freeze: (ctx) => drawItem(ctx, 'freeze'),
    dispel: (ctx) => drawItem(ctx, 'dispel')
};

export function paintIcon(canvas, draw) {
    const size = canvas.clientWidth || Number(canvas.getAttribute('width'));
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(canvas.width * 0.92, canvas.height * 0.92);
    draw(ctx);
}
