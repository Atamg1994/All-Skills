/**
 * dungeon.js — rooms & corridors dungeon generator (dependency-free, ESM).
 *
 * JS port of the generator used in HELLFORGE: ENDLESS LOOP
 * (Godot 4 / GDScript: scripts/level_generator.gd, mode 0 "dungeon").
 *
 * Algorithm: classic "rooms and corridors" from the roguelike tutorial
 *   https://rogueliketutorials.com/tutorials/tcod/v2/part-3/
 * BSP background (not used here, only for reference):
 *   https://www.roguebasin.com/index.php/Basic_BSP_Dungeon_generation
 *
 * Layout: random non-overlapping rooms of varied size joined by L-shaped
 * tunnels (1 cell wide by default). Every room is reachable from the start
 * room; the exit room is the farthest one from the start (BFS over the
 * room graph). A start room and a far-away exit room are always distinct.
 */

export const DEFAULTS = Object.freeze({
  gridSize: 30,        // grid is gridSize x gridSize cells
  maxRooms: 16,        // stop after this many rooms
  minRoom: 4,          // min room size in cells
  maxRoom: 8,          // max room size in cells
  corridorWidth: 1,    // tunnel width in cells
  extraLoopChance: 0.5, // chance to add an extra loop tunnel to an older room
  maxTries: 400,       // placement attempts before giving up
  seed: 1,             // deterministic seed (any number)
});

/** Deterministic PRNG (mulberry32). Returns () => float in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** True when `room` touches or overlaps `other` grown by 1 cell (keeps a 1-cell gap). */
function intersectsGrown(other, room) {
  const ax = other.x - 1;
  const ay = other.y - 1;
  const aw = other.w + 2;
  const ah = other.h + 2;
  return ax < room.x + room.w && ax + aw > room.x && ay < room.y + room.h && ay + ah > room.y;
}

/** Center cell of a room ({x, y, w, h}). */
export function roomCenter(r) {
  return { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
}

/** True when cell (x, y) is inside the room rectangle. */
export function roomHasPoint(r, x, y) {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/**
 * Generate a dungeon layout.
 *
 * @param {Partial<typeof DEFAULTS>} [options]
 * @returns {{
 *   config: object,
 *   size: number,
 *   grid: number[][],           // grid[y][x] === 1 -> walkable floor
 *   rooms: {x:number,y:number,w:number,h:number}[],
 *   adjacency: number[][],      // room graph (indices into rooms)
 *   startRoom: number,          // index of the start room (always 0)
 *   exitRoom: number,           // index of the farthest room from start
 *   start: {x:number,y:number}, // start room center (cell coords)
 *   exit: {x:number,y:number},  // exit room center (cell coords)
 *   floorCells: {x:number,y:number}[],
 *   enemySpawns: {x:number,y:number}[] // floor cells outside the start room
 * }}
 */
export function generateDungeon(options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  const N = cfg.gridSize | 0;
  const rng = mulberry32(cfg.seed);
  const randInt = (min, max) => min + Math.floor(rng() * (max - min + 1));

  const floor = new Set();
  const key = (x, y) => x + ',' + y;
  const setFloor = (x, y) => floor.add(key(Math.max(0, Math.min(N - 1, x)), Math.max(0, Math.min(N - 1, y))));

  const carveRect = (r) => {
    for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) setFloor(x, y);
  };
  const carveH = (x0, x1, y, w) => {
    const lo = Math.min(x0, x1);
    const hi = Math.max(x0, x1);
    for (let x = lo; x <= hi; x++) for (let k = 0; k < w; k++) setFloor(x, y + k);
  };
  const carveV = (y0, y1, x, w) => {
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    for (let y = lo; y <= hi; y++) for (let k = 0; k < w; k++) setFloor(x + k, y);
  };
  const carveTunnel = (a, b) => {
    const w = Math.max(1, cfg.corridorWidth | 0);
    if (randInt(0, 1) === 0) {
      carveH(a.x, b.x, a.y, w);
      carveV(a.y, b.y, b.x, w);
    } else {
      carveV(a.y, b.y, a.x, w);
      carveH(a.x, b.x, b.y, w);
    }
  };

  // --- rooms ---
  const rooms = [];
  const adj = [];
  let tries = 0;
  const connect = (a, b) => {
    carveTunnel(roomCenter(rooms[a]), roomCenter(rooms[b]));
    if (!adj[a].includes(b)) adj[a].push(b);
    if (!adj[b].includes(a)) adj[b].push(a);
  };

  while (rooms.length < cfg.maxRooms && tries < cfg.maxTries) {
    tries++;
    const w = randInt(cfg.minRoom, cfg.maxRoom);
    const h = randInt(cfg.minRoom, cfg.maxRoom);
    const room = { x: randInt(1, N - w - 2), y: randInt(1, N - h - 2), w, h };
    if (rooms.some((r) => intersectsGrown(r, room))) continue;
    carveRect(room);
    rooms.push(room);
    adj.push([]);
    const idx = rooms.length - 1;
    if (idx > 0) {
      connect(idx, idx - 1);
      if (idx > 1 && randInt(0, 1) === 0) connect(idx, randInt(0, idx - 2));
    }
  }

  // Safety net: at least two rooms so start and exit never coincide.
  if (rooms.length < 2) {
    const big = { x: 2, y: 2, w: N - 4, h: N - 4 };
    carveRect(big);
    rooms.length = 0;
    adj.length = 0;
    rooms.push(big);
    adj.push([]);
  }

  const startRoom = 0;
  const exitRoom = farthestRoom(adj, startRoom);

  // --- outputs ---
  const grid = [];
  for (let y = 0; y < N; y++) {
    const row = new Array(N).fill(0);
    for (let x = 0; x < N; x++) if (floor.has(key(x, y))) row[x] = 1;
    grid.push(row);
  }

  const floorCells = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (grid[y][x] === 1) floorCells.push({ x, y });

  const startRect = rooms[startRoom];
  const enemySpawns = floorCells.filter((c) => !roomHasPoint(startRect, c.x, c.y));

  return {
    config: cfg,
    size: N,
    grid,
    rooms,
    adjacency: adj,
    startRoom,
    exitRoom,
    start: roomCenter(rooms[startRoom]),
    exit: roomCenter(rooms[exitRoom]),
    floorCells,
    enemySpawns,
  };
}

/** BFS over the room graph; returns the index of the room farthest from `from`. */
export function farthestRoom(adjacency, from = 0) {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  let best = from;
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const nb of adjacency[cur]) {
      if (!dist.has(nb)) {
        dist.set(nb, dist.get(cur) + 1);
        queue.push(nb);
        if (dist.get(nb) > dist.get(best)) best = nb;
      }
    }
  }
  return best;
}

/** True when cell (x, y) is walkable floor. */
export function isWalkable(dungeon, x, y) {
  return y >= 0 && y < dungeon.size && x >= 0 && x < dungeon.size && dungeon.grid[y][x] === 1;
}

/**
 * Convert cell coordinates to centered world coordinates (same convention as
 * the Godot original): the grid is centered on the world origin.
 *
 * @param {{x:number,y:number}} cell
 * @param {{size?:number, cellSize?:number, height?:number}} [opts]
 * @returns {{x:number,y:number,z:number}}
 */
export function cellToWorld(cell, opts = {}) {
  const size = opts.size ?? DEFAULTS.gridSize;
  const cellSize = opts.cellSize ?? 7;
  const height = opts.height ?? 0;
  const half = (size * cellSize) / 2;
  return {
    x: (cell.x + 0.5) * cellSize - half,
    y: height,
    z: (cell.y + 0.5) * cellSize - half,
  };
}

/**
 * Render the dungeon as ASCII (for debugging / tests).
 * '#' wall, '.' floor, 'S' start, 'E' exit.
 */
export function ascii(dungeon) {
  const N = dungeon.size;
  const lines = [];
  for (let y = 0; y < N; y++) {
    let row = '';
    for (let x = 0; x < N; x++) {
      let ch = dungeon.grid[y][x] === 1 ? '.' : '#';
      if (dungeon.start.x === x && dungeon.start.y === y) ch = 'S';
      else if (dungeon.exit.x === x && dungeon.exit.y === y) ch = 'E';
      row += ch;
    }
    lines.push(row);
  }
  return lines.join('\n');
}

export default { generateDungeon, mulberry32, farthestRoom, roomCenter, roomHasPoint, isWalkable, cellToWorld, ascii, DEFAULTS };
