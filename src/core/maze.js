import { DIRECTIONS, DIRECTION_NAMES } from './constants.js';

export const WALL = '#';
export const FLOOR = '.';

const UNREACHABLE = -1;

export function carveMaze(width, height, extraLoops, rng) {
    if (width % 2 === 0 || height % 2 === 0 || width < 5 || height < 5) {
        throw new Error(`迷宮寬高必須是 5 以上的奇數，收到 ${width}x${height}`);
    }
    const grid = Array.from({ length: height }, () => Array(width).fill(WALL));
    const roomNeighbors = (x, y) => DIRECTION_NAMES
        .map((name) => DIRECTIONS[name])
        .map(({ dx, dy }) => ({ x: x + dx * 2, y: y + dy * 2, wallX: x + dx, wallY: y + dy }))
        .filter((n) => n.x > 0 && n.y > 0 && n.x < width && n.y < height);

    const startX = rng.nextInt(0, (width - 3) / 2) * 2 + 1;
    const startY = rng.nextInt(0, (height - 3) / 2) * 2 + 1;
    grid[startY][startX] = FLOOR;
    const stack = [{ x: startX, y: startY }];
    while (stack.length > 0) {
        const room = stack[stack.length - 1];
        const next = rng.shuffle(roomNeighbors(room.x, room.y)).find((n) => grid[n.y][n.x] === WALL);
        if (!next) {
            stack.pop();
            continue;
        }
        grid[next.wallY][next.wallX] = FLOOR;
        grid[next.y][next.x] = FLOOR;
        stack.push(next);
    }

    const closedSides = (x, y) => roomNeighbors(x, y).filter((n) => grid[n.wallY][n.wallX] === WALL);
    const isDeadEnd = (x, y) => roomNeighbors(x, y).length - closedSides(x, y).length === 1;
    const rooms = [];
    for (let y = 1; y < height; y += 2) {
        for (let x = 1; x < width; x += 2) rooms.push({ x, y });
    }
    rng.shuffle(rooms);
    for (const { x, y } of rooms) {
        if (!isDeadEnd(x, y)) continue;
        const sides = rng.shuffle(closedSides(x, y));
        const side = sides.find((n) => isDeadEnd(n.x, n.y)) ?? sides[0];
        grid[side.wallY][side.wallX] = FLOOR;
    }

    let remaining = extraLoops;
    for (const { x, y } of rooms) {
        if (remaining === 0) break;
        const sides = closedSides(x, y);
        if (sides.length === 0) continue;
        const side = sides[rng.nextInt(0, sides.length - 1)];
        grid[side.wallY][side.wallX] = FLOOR;
        remaining--;
    }
    return grid.map((row) => row.join(''));
}

export function createMap(rows) {
    const height = rows.length;
    const width = rows[0].length;
    const size = width * height;
    const isFloor = (cell) => cell >= 0 && cell < size && rows[Math.floor(cell / width)][cell % width] !== WALL;
    const steps = Array(size).fill(null);
    const neighbors = Array(size).fill(null);
    const floor = [];
    for (let cell = 0; cell < size; cell++) {
        if (!isFloor(cell)) continue;
        floor.push(cell);
        const x = cell % width;
        steps[cell] = {};
        for (const name of DIRECTION_NAMES) {
            const { dx, dy } = DIRECTIONS[name];
            const target = cell + dy * width + dx;
            const inside = x + dx >= 0 && x + dx < width;
            steps[cell][name] = inside && isFloor(target) ? target : -1;
        }
        neighbors[cell] = DIRECTION_NAMES.map((name) => steps[cell][name]).filter((target) => target !== -1);
    }

    const table = new Int16Array(size * size).fill(UNREACHABLE);
    for (const origin of floor) {
        const base = origin * size;
        table[base + origin] = 0;
        const queue = [origin];
        for (let i = 0; i < queue.length; i++) {
            const cell = queue[i];
            for (const next of neighbors[cell]) {
                if (table[base + next] !== UNREACHABLE) continue;
                table[base + next] = table[base + cell] + 1;
                queue.push(next);
            }
        }
    }

    return {
        rows,
        width,
        height,
        size,
        floor,
        steps,
        neighbors,
        distance: (from, to) => table[from * size + to],
        xOf: (cell) => cell % width,
        yOf: (cell) => Math.floor(cell / width)
    };
}

export function stepToward(map, from, target) {
    let best = from;
    let bestDistance = map.distance(target, from);
    for (const next of map.neighbors[from]) {
        const d = map.distance(target, next);
        if (d !== UNREACHABLE && d < bestDistance) {
            best = next;
            bestDistance = d;
        }
    }
    return best;
}

export function stepAway(map, from, threat) {
    let best = from;
    let bestDistance = map.distance(threat, from);
    for (const next of map.neighbors[from]) {
        const d = map.distance(threat, next);
        if (d > bestDistance) {
            best = next;
            bestDistance = d;
        }
    }
    return best;
}
