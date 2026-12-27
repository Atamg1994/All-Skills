#!/usr/bin/env node
// Поиск по всем справочникам: node find.mjs подземелье loot "lock and key"
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const words = process.argv.slice(2).map(w => w.toLowerCase());
if (!words.length) { console.log('использование: node find.mjs <слова>'); process.exit(1); }
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.md') ? [p] : []; });
const hits = [];
for (const file of walk(root)) {
  let head = '', buf = [], line0 = 1;
  const flush = () => { const t = (head + '\n' + buf.join('\n')).toLowerCase();
    const score = words.reduce((s, w) => s + (t.includes(w) ? 10 + Math.min(t.split(w).length - 1, 5) + (head.toLowerCase().includes(w) ? 5 : 0) : 0), 0);
    if (score) hits.push({ score, at: `${relative(root, file)}:${line0}`, head }); };
  readFileSync(file, 'utf8').split('\n').forEach((l, i) => { if (/^#{1,3} /.test(l)) { flush(); head = l; buf = []; line0 = i + 1; } else buf.push(l); });
  flush();
}
hits.sort((a, b) => b.score - a.score).slice(0, 8).forEach(h => console.log(`${h.at}  ${h.head}`));
if (!hits.length) console.log('ничего не найдено — попробуйте английское слово');
