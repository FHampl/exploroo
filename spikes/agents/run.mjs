// Usage: node run.mjs [ask gate tools parallel cancel speed user account mention env] [--agent claude|codex] [--runs 3]
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import * as claude from './cases-claude.mjs';
import * as codex from './cases-codex.mjs';
import { experiments } from './experiments.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { agent: { type: 'string' }, runs: { type: 'string', default: '3' }, width: { type: 'string', default: '10' } } });
const agents = Object.entries({ claude, codex }).filter(([name]) => !values.agent || values.agent === name);
const wanted = positionals.length ? positionals : Object.keys(experiments);

const jobs = wanted.flatMap((kind) => agents.flatMap(([agent, cases]) => experiments[kind](agent, cases).flatMap((job) =>
  Array.from({ length: job.once ? 1 : Number(values.runs) }, (_, run) => ({ ...job, kind, agent, run })))));

const rows = [];
async function worker(queue) {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const { kind, agent, name, run } = job;
    const id = `${kind}-${agent}-${name}-${run}`.replace(/[^\w.-]+/g, '_');
    const result = await Promise.race([job.start(id), late(150_000)]).catch((error) => ({ error: String(error?.message ?? error) }));
    rows.push({ kind, agent, name, run, ...result });
    console.log(JSON.stringify(rows.at(-1)));
  }
}
const late = (ms) => new Promise((_, reject) => { setTimeout(() => reject(new Error(`no result after ${ms} ms`)), ms).unref(); });

const drain = (queue, width) => Promise.all(Array.from({ length: width }, () => worker(queue)));
await drain(jobs.filter(({ kind }) => kind !== 'speed'), Number(values.width));
await drain(jobs.filter(({ kind }) => kind === 'speed'), 2); // the clock runs here, so little else may
mkdirSync(new URL('out/', import.meta.url), { recursive: true });
writeFileSync(new URL(`out/rows-${wanted.join('-')}-${values.agent ?? 'all'}.json`, import.meta.url), JSON.stringify(rows, null, 1));
const failed = rows.filter((row) => row.error || row.pass === false);
console.log(`${rows.length} runs, ${failed.length} not as expected`);
for (const row of failed) console.log(JSON.stringify(row));
process.exit(failed.length ? 1 : 0);
