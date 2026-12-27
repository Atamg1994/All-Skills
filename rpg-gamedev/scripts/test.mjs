import { generate, flood, ascii, FLOOR } from './dungeon.mjs';
let locked = 0, fail = 0; const N = 2000;
for (let i = 0; i < N; i++) {
  const m = generate({ seed: i });
  const open = m.grid.map(r => r.map(v => v ? FLOOR : 0));
  const all = flood(open, m.start.x, m.start.y);
  if (m.rooms.some(o => all[o.cy][o.cx] < 0)) fail++;
  if (m.lock) { locked++;
    const d = flood(m.grid, m.start.x, m.start.y);
    if (d[m.key.y][m.key.x] < 0 || d[m.boss.y][m.boss.x] >= 0) fail++;
  }
  if (ascii(m) !== ascii(generate({ seed: i }))) fail++;
}
console.log({ N, locked, fail }); process.exit(fail ? 1 : 0);
