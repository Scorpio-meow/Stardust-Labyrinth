import { readFileSync, writeFileSync } from 'node:fs';
import { getLevelParams } from '../src/core/difficulty.js';
import { buildCandidate, certify, levelSeed } from '../src/core/generator.js';
import { createMap } from '../src/core/maze.js';
import { PLAYERS, winRate } from '../src/core/player.js';
import { hashSeed } from '../src/core/prng.js';
import { SCREENED_ATTEMPTS } from '../src/core/screened.js';

const MAX_ATTEMPTS = 1500;
const PREVIEW = { games: 20, tolerance: 0.16 };
const CASUAL = { games: 160, tolerance: 0.05 };
const CONFIRM = { games: 320, tolerance: 0.05, fallback: 0.06 };
const SKILLED = { games: 40, minimum: 0.85 };
const PER_ROW = 20;
const TABLE = new URL('../src/core/screened.js', import.meta.url);

function measure(level, attempt) {
    const { casual: target } = getLevelParams(level);
    const candidate = buildCandidate(level, levelSeed(level, attempt));
    const map = createMap(candidate.rows);
    const play = (label, player, games) => winRate(candidate, map, player, games, hashSeed(`${label}${level}/${attempt}`));
    const strays = (label, { games, tolerance }) => Math.abs(play(label, PLAYERS.casual, games) - target) > tolerance;
    if (strays('q', PREVIEW) || strays('c', CASUAL) || !certify(candidate, map)) return null;
    const casual = play('v', PLAYERS.casual, CONFIRM.games);
    if (Math.abs(casual - target) > CONFIRM.fallback) return null;
    const skilled = play('s', PLAYERS.skilled, SKILLED.games);
    if (skilled < SKILLED.minimum) return null;
    return { attempt, target, casual, skilled, gap: Math.abs(casual - target) };
}

function screen(level) {
    let best = null;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const result = measure(level, attempt);
        if (result && result.gap < (best?.gap ?? Infinity)) best = result;
        if (best && best.gap <= CONFIRM.tolerance) break;
    }
    if (!best) throw new Error(`第 ${level} 關試了 ${MAX_ATTEMPTS} 個種子都不合格，請調整 difficulty.js 的參數`);
    return best;
}

function record(level, attempt) {
    const attempts = readFileSync(TABLE, 'utf8').match(/\d+/g).map(Number);
    attempts[level - 1] = attempt;
    const rows = [];
    for (let i = 0; i < attempts.length; i += PER_ROW) rows.push(`    ${attempts.slice(i, i + PER_ROW).join(', ')}`);
    writeFileSync(TABLE, `export const SCREENED_ATTEMPTS = [\n${rows.join(',\n')}\n];\n`);
}

const [from, to] = process.argv.slice(2).map(Number);
if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || from > SCREENED_ATTEMPTS.length + 1) {
    throw new Error(`用法：bun tools/screen-levels.js <起始關> <結束關>，起始關不可超過 ${SCREENED_ATTEMPTS.length + 1}`);
}

for (let level = from; level <= to; level++) {
    const { attempt, target, casual, skilled } = screen(level);
    record(level, attempt);
    console.log(`第 ${level} 關：種子 ${attempt}，目標 ${target.toFixed(2)}，普通 ${casual.toFixed(2)}，熟練 ${skilled.toFixed(2)}`);
}
