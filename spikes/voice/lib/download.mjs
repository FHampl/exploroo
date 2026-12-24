import { readFileSync } from 'node:fs';
import { installPack } from './install.mjs';
const root = new URL('../models', import.meta.url).pathname;
const packs = JSON.parse(readFileSync(new URL('../packs.json', import.meta.url)));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(packs);
const queue = [...ids];
await Promise.all([1, 2, 3, 4].map(async () => {
  for (let id; (id = queue.shift());) {
    const t = Date.now();
    for (let n = 1; ; n++) try { await installPack(root, id, packs[id]); break; } catch (e) { console.log(id, 'try', n, e.message); if (n === 5) break; }
    console.log(id, ((Date.now() - t) / 1000).toFixed(0) + ' s');
  }
}));
