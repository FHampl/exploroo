import { cp, mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const here = new URL('.', import.meta.url).pathname;

export async function buildExtension() {
  const out = `${here}dist/ext`;
  await mkdir(out, { recursive: true });
  await cp(`${here}ext/manifest.json`, `${out}/manifest.json`);
  const options = { bundle: true, minify: true, format: 'iife', target: 'chrome138', write: false, legalComments: 'none' };
  const sizes = {};
  for (const [name, entry] of [['layer', 'src/layer/main.js'], ['worker', 'src/worker.js']]) {
    const result = await build({ ...options, entryPoints: [`${here}${entry}`] });
    const code = result.outputFiles[0].contents;
    await writeFile(`${out}/${name}.js`, code);
    sizes[name] = { raw: code.length, gzip: gzipSync(code, { level: 9 }).length };
  }
  return { path: out, sizes };
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log(await buildExtension());
