#!/usr/bin/env node
/**
 * CLI for the dungeon generator.
 *
 * Usage:
 *   node scripts/generate.js                      # ascii map, seed 1
 *   node scripts/generate.js --seed=42 --ascii
 *   node scripts/generate.js --seed=42 --json     # full JSON (grid, rooms, spawns)
 *   node scripts/generate.js --size=40 --rooms=20 --min=3 --max=7 --seed=7
 */
import { generateDungeon, ascii, cellToWorld } from '../lib/dungeon.js';

const args = process.argv.slice(2);
const opt = {};
for (const a of args) {
  const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a);
  if (!m) continue;
  opt[m[1]] = m[2] === undefined ? true : m[2];
}

const num = (v, d) => (v === undefined || v === true ? d : Number(v));

const options = {
  seed: num(opt.seed, 1),
  gridSize: num(opt.size, 30),
  maxRooms: num(opt.rooms, 16),
  minRoom: num(opt.min, 4),
  maxRoom: num(opt.max, 8),
  corridorWidth: num(opt.width, 1),
};

const dungeon = generateDungeon(options);

if (opt.json) {
  const out = {
    ...dungeon,
    startWorld: cellToWorld(dungeon.start, { size: dungeon.size }),
    exitWorld: cellToWorld(dungeon.exit, { size: dungeon.size }),
  };
  console.log(JSON.stringify(out));
} else {
  console.log(ascii(dungeon));
  console.log(
    `rooms=${dungeon.rooms.length} size=${dungeon.size} start=(${dungeon.start.x},${dungeon.start.y}) ` +
      `exit=(${dungeon.exit.x},${dungeon.exit.y}) ` +
      `floor=${dungeon.floorCells.length} spawns=${dungeon.enemySpawns.length}`
  );
}
