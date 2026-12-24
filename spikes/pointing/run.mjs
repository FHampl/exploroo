// node spikes/pointing/run.mjs [--eval]   Reproduces every check. --eval also asks Claude again (about 5 minutes).
import { mkdir } from 'node:fs/promises';
import { buildExtension } from './build.mjs';
import { a11y } from './checks/a11y.mjs';
import { launch, shots } from './checks/browser.mjs';
import { frames, late, movement } from './checks/frames.mjs';
import { hostile } from './checks/hostile.mjs';
import { perf } from './checks/perf.mjs';
import { redaction } from './checks/redaction.mjs';
import { serve } from './serve.mjs';

const results = [];
const report = (group, list) => {
  for (const r of list) {
    results.push(r.ok);
    console.log(`${r.ok ? 'pass' : 'FAIL'}  ${group}: ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
  }
};
await mkdir(shots, { recursive: true });
const { path, sizes } = await buildExtension();
report('size', [{ name: 'in-page layer under 30 KB gzipped', ok: sizes.layer.gzip < 30 * 1024, detail: `${sizes.layer.gzip} bytes gzipped, ${sizes.layer.raw} raw` }]);
const server = await serve();
const start = (options) => launch(path, options);
const inOne = async (group, check, options) => {
  const browser = await start(options);
  try {
    report(group, await check(browser, server.base));
  } catch (error) {
    report(group, [{ name: 'ran to the end', ok: false, detail: error.message.split('\n')[0] }]);
  } finally {
    await browser.close();
  }
};
try {
  // Timing first and alone, so that nothing else competes for the processor.
  report('speed', await perf(launch, server.base, path));
  await Promise.all([
    hostile(() => start(), server.base).then((list) => report('hostile', list.map((r) => ({ name: r.attack, ok: r.ok, detail: r.fails.join('; ') || (r.harbour === 'body' ? 'moved into a closed root on body' : '') })))),
    inOne('redaction', redaction),
    inOne('frames', frames, { real: true }),
    inOne('movement', movement),
    inOne('late', late),
    inOne('names', a11y),
  ]);
  if (process.argv.includes('--eval')) {
    const { evaluate } = await import('./eval/run-eval.mjs');
    report('eval', await evaluate(start, server.base));
  }
} finally {
  server.close();
}
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
