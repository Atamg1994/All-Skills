#!/usr/bin/env node
// Генератор подземелий без зависимостей. Один seed = одна и та же карта (сервер и клиент).
// CLI: node dungeon.mjs [--seed abc] [--w 64] [--h 48] [--rooms 12] [--loops 0.15] [--json]
export const WALL = 0, FLOOR = 1, DOOR_LOCKED = 2;

export function rng(seed) {                       // xmur3 + mulberry32
  let h = 1779033703 ^ String(seed).length;
  for (const c of String(seed)) { h = Math.imul(h ^ c.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  return f;
}

export function generate({ seed = 'dungeon', w = 64, h = 48, rooms = 12, loops = 0.15, patrol = 2 } = {}) {
  if (!(w >= 16 && h >= 16)) throw new Error('w и h должны быть >= 16');
  const r = rng(seed), grid = Array.from({ length: h }, () => Array(w).fill(WALL)), list = [];
  for (let i = 0; i < rooms * 40 && list.length < rooms; i++) {
    const rw = r.int(4, 9), rh = r.int(4, 8), x = r.int(1, w - rw - 1), y = r.int(1, h - rh - 1);
    if (list.some(o => x <= o.x + o.w && o.x <= x + rw && y <= o.y + o.h && o.y <= y + rh)) continue;
    list.push({ id: list.length, x, y, w: rw, h: rh, cx: x + (rw >> 1), cy: y + (rh >> 1), type: 'fight', mobs: [] });
  }
  if (list.length < 2) throw new Error('комнаты не поместились: увеличьте карту');

  // связи: минимальное остовное дерево (Прим) + несколько петель
  const dist = (a, b) => Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy);
  const edges = [], seen = new Set([0]);
  while (seen.size < list.length) {
    let best;
    for (const i of seen) for (const o of list) if (!seen.has(o.id)) {
      const d = dist(list[i], o); if (!best || d < best.d) best = { a: i, b: o.id, d };
    }
    seen.add(best.b); edges.push({ a: best.a, b: best.b, tree: true });
  }
  const linked = (a, b) => edges.some(e => (e.a === a && e.b === b) || (e.a === b && e.b === a));
  for (const a of list) for (const b of list)
    if (a.id < b.id && !linked(a.id, b.id) && dist(a, b) < (w + h) / 4 && r() < loops) edges.push({ a: a.id, b: b.id, tree: false });

  for (const o of list) for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) grid[y][x] = FLOOR;
  for (const e of edges) {
    const a = list[e.a], b = list[e.b]; let x = a.cx, y = a.cy; const xFirst = r() < 0.5;
    const goX = () => { while (x !== b.cx) { x += Math.sign(b.cx - x); grid[y][x] = FLOOR; } };
    const goY = () => { while (y !== b.cy) { y += Math.sign(b.cy - y); grid[y][x] = FLOOR; } };
    xFirst ? (goX(), goY()) : (goY(), goX());
  }

  // глубина по клеткам от старта -> босс самый дальний
  const start = list[0], d0 = flood(grid, start.cx, start.cy);
  for (const o of list) o.depth = d0[o.cy][o.cx];
  const boss = [...list].sort((a, b) => b.depth - a.depth)[0];
  start.type = 'start'; boss.type = 'boss';

  // ключ и замок: закрываем одну клетку так, чтобы босс стал недоступен, а ключ остался доступен
  let lock = null, key = null;
  const cells = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++)
    if (grid[y][x] === FLOOR && !list.some(o => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) &&
        (grid[y][x - 1] + grid[y][x + 1] === 0 || grid[y - 1][x] + grid[y + 1][x] === 0)) cells.push({ x, y });
  cells.sort((a, b) => d0[b.y][b.x] - d0[a.y][a.x]);
  for (const c of cells) {
    grid[c.y][c.x] = DOOR_LOCKED;
    const open = flood(grid, start.cx, start.cy);
    const free = list.filter(o => o !== start && o !== boss && open[o.cy][o.cx] >= 0);
    if (open[boss.cy][boss.cx] < 0 && free.length) {
      const room = free.sort((a, b) => b.depth - a.depth)[0];
      room.type = 'key'; lock = c; key = { x: room.cx, y: room.cy, room: room.id }; break;
    }
    grid[c.y][c.x] = FLOOR;
  }

  // мобы: чем глубже, тем сильнее; радиус патруля маленький и внутри комнаты
  const max = boss.depth || 1;
  for (const o of list) {
    if (o.type === 'start') continue;
    if (o.type === 'fight' && r() < 0.15) { o.type = 'treasure'; continue; }
    const level = 1 + Math.round(9 * o.depth / max), n = o.type === 'boss' ? 1 : r.int(1, 3);
    for (let i = 0; i < n; i++) o.mobs.push({ x: r.int(o.x + 1, o.x + o.w - 2), y: r.int(o.y + 1, o.y + o.h - 2), level, patrol, boss: o.type === 'boss' });
  }
  return { seed, w, h, grid, rooms: list, edges, lock, key, start: { x: start.cx, y: start.cy }, boss: { x: boss.cx, y: boss.cy } };
}

// BFS: расстояние до каждой клетки, -1 = недостижима. Запертая дверь непроходима.
export function flood(grid, sx, sy) {
  const d = grid.map(row => row.map(() => -1)), q = [[sx, sy]]; d[sy][sx] = 0;
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]])
      if (grid[ny]?.[nx] === FLOOR && d[ny][nx] < 0) { d[ny][nx] = d[y][x] + 1; q.push([nx, ny]); }
  }
  return d;
}

export function ascii(m) {
  const g = m.grid.map(row => row.map(v => ['#', '.', '+'][v]));
  for (const o of m.rooms) for (const b of o.mobs) g[b.y][b.x] = b.boss ? 'B' : 'm';
  if (m.key) g[m.key.y][m.key.x] = 'K';
  g[m.start.y][m.start.x] = 'S';
  return g.map(row => row.join('')).join('\n');
}

if (globalThis.process?.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const a = process.argv.slice(2), opt = {};
  for (let i = 0; i < a.length; i++) if (a[i].startsWith('--') && a[i] !== '--json') {
    const k = a[i].slice(2), v = a[++i]; opt[k] = k === 'seed' ? v : Number(v);
  }
  const m = generate(opt);
  console.log(a.includes('--json') ? JSON.stringify(m) : ascii(m));
}
