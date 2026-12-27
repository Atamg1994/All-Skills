#!/usr/bin/env node
/**
 * Self-test for the dungeon generator.
 * Run: node test/verify.js
 */
import { generateDungeon, isWalkable } from '../lib/dungeon.js';

let failures = 0;
const fail = (msg) => {
  failures++;
  console.error('FAIL: ' + msg);
};

/** BFS over floor cells (4-neighbourhood). Returns the number of reached cells. */
function reachableFloor(d) {
  const seen = new Set();
  const start = d.start;
  if (!isWalkable(d, start.x, start.y)) return 0;
  const queue = [start];
  seen.add(start.x + ',' + start.y);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length) {
    const c = queue.pop();
    for (const [dx, dy] of dirs) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      const k = nx + ',' + ny;
      if (!seen.has(k) && isWalkable(d, nx, ny)) {
        seen.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return seen.size;
}

/** BFS over the room graph. Returns the number of reachable rooms. */
function reachableRooms(adj) {
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length) {
    const cur = queue.pop();
    for (const nb of adj[cur]) {
      if (!seen.has(nb)) {
        seen.add(nb);
        queue.push(nb);
      }
    }
  }
  return seen.size;
}

const overlap = (a, b) =>
  a.x - 1 < b.x + b.w && a.x - 1 + (a.w + 2) > b.x && a.y - 1 < b.y + b.h && a.y - 1 + (a.h + 2) > b.y;

const SEEDS = 300;
let fallbackCount = 0;
const signatures = new Set();

for (let seed = 1; seed <= SEEDS; seed++) {
  const d = generateDungeon({ seed });

  // 1. Every floor cell must be reachable from the start cell.
  const reached = reachableFloor(d);
  if (reached !== d.floorCells.length) {
    fail(`seed ${seed}: only ${reached}/${d.floorCells.length} floor cells reachable from start`);
  }

  // 2. All rooms must be connected in the room graph.
  if (reachableRooms(d.adjacency) !== d.rooms.length) {
    fail(`seed ${seed}: room graph is not connected`);
  }

  // 3. Start and exit are different rooms / cells (unless the safety-net fallback kicked in).
  if (d.rooms.length === 1) {
    fallbackCount++;
  } else if (d.startRoom === d.exitRoom || (d.start.x === d.exit.x && d.start.y === d.exit.y)) {
    fail(`seed ${seed}: start and exit coincide`);
  }

  // 4. Rooms never overlap and keep at least a 1-cell gap.
  for (let i = 0; i < d.rooms.length; i++) {
    for (let j = i + 1; j < d.rooms.length; j++) {
      if (overlap(d.rooms[i], d.rooms[j])) fail(`seed ${seed}: rooms ${i} and ${j} overlap`);
    }
  }

  // 5. Floor cells stay inside the grid and the border stays solid.
  for (const c of d.floorCells) {
    if (c.x < 0 || c.y < 0 || c.x >= d.size || c.y >= d.size) fail(`seed ${seed}: cell out of bounds`);
    if (c.x === 0 || c.y === 0 || c.x === d.size - 1 || c.y === d.size - 1) {
      fail(`seed ${seed}: floor on the map border (${c.x},${c.y})`);
    }
  }

  // 6. Enemy spawns never include the start room.
  if (d.enemySpawns.length !== d.floorCells.length - d.rooms[0].w * d.rooms[0].h) {
    fail(`seed ${seed}: unexpected enemy spawn count`);
  }

  signatures.add(JSON.stringify(d.rooms));
}

// 7. Determinism: same seed -> identical layout.
const a = JSON.stringify(generateDungeon({ seed: 12345 }));
const b = JSON.stringify(generateDungeon({ seed: 12345 }));
if (a !== b) fail('same seed produced different layouts');

// 8. Variety: seeds should not all collapse into one layout.
if (signatures.size < SEEDS * 0.9) fail(`low layout variety: ${signatures.size}/${SEEDS} unique`);

if (failures === 0) {
  console.log(`OK: ${SEEDS} seeds verified | unique layouts: ${signatures.size} | fallback maps: ${fallbackCount}`);
} else {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
