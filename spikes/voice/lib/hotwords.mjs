// Does biasing toward words visible on the page help? Parakeet v3, beam search, hotwords per stream.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { align, norm } from './score.mjs';
import { readWav } from './engines.mjs';
const sherpa = createRequire(import.meta.url)('sherpa-onnx-node'), root = fileURLToPath(new URL('../', import.meta.url)), d = root + 'models/parakeet-v3/';
writeFileSync(d + 'bpe.vocab', readFileSync(d + 'tokens.txt', 'utf8').split('\n').filter((l) => l.trim()).map((l) => `${l.split(' ')[0]}\t-1.0`).join('\n') + '\n');
const cfg = (method, score) => ({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: d + 'encoder.int8.onnx', decoder: d + 'decoder.int8.onnx', joiner: d + 'joiner.int8.onnx' }, tokens: d + 'tokens.txt', modelType: 'nemo_transducer', numThreads: 2, provider: 'cpu', debug: 0, modelingUnit: 'bpe', bpeVocab: d + 'bpe.vocab' }, decodingMethod: method, hotwordsScore: score });
const words = 'quote/delivery instructions/label/save/console/date picker/invoice tab/passenger name/tooltip/checkbox/row/pickup time/time zone/sidebar/table/column/button/total';
const clips = JSON.parse(readFileSync(root + 'audio/index.json')).filter((c) => ['clean', 'noise'].includes(c.set));
for (const [name, m, score, hw] of [['greedy', 'greedy_search', 0], ['beam', 'modified_beam_search', 0], ['beam + page words 1.5', 'modified_beam_search', 1.5, words], ['beam + page words 2.5', 'modified_beam_search', 2.5, words]]) {
  const r = new sherpa.OfflineRecognizer(cfg(m, score)), sum = {}; let ms = 0;
  for (const c of clips) { const x = readWav(`${root}audio/${c.id}.wav`), t = performance.now(), s = r.createStream(hw); s.acceptWaveform({ samples: x, sampleRate: 16000 }); r.decode(s); const text = r.getResult(s).text; ms += performance.now() - t;
    const k = c.set === 'noise' ? 'noise' : c.v === 'Zuzana' ? 'czech accent' : 'others', a = align(norm(c.ref), norm(text)); sum[k] ??= [0, 0]; sum[k][0] += a.errors; sum[k][1] += norm(c.ref).length; }
  console.log(name.padEnd(24), Object.entries(sum).map(([k, [e, n]]) => `${k} ${(100 * e / n).toFixed(1)}%`).join(', '), `| ${(ms / clips.length).toFixed(0)} ms per remark`);
}
