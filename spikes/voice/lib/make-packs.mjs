// Maintainer step: pins each pack to a Hugging Face commit and records size + sha256 of every file.
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const E = 'csukuangfj2/sherpa-onnx-', O = 'csukuangfj/sherpa-onnx-';
const T = /^(encoder|decoder|joiner)(\.int8)?\.onnx$|^tokens\.txt$/;
const src = {
  'moonshine-tiny-en': [E + 'moonshine-tiny-en-quantized-2026-02-27', /\.ort$|^tokens\.txt$/],
  'moonshine-base-en': [E + 'moonshine-base-en-quantized-2026-02-27', /\.ort$|^tokens\.txt$/],
  'parakeet-v3': [O + 'nemo-parakeet-tdt-0.6b-v3-int8', T],
  'parakeet-ultra': [O + 'nemo-parakeet-tdt-0.6b-ultra-int8', T],
  'parakeet-redux': [O + 'nemo-parakeet-tdt-0.6b-redux-int8', T],
  'nemotron-en-160': [E + 'nemotron-speech-streaming-en-0.6b-160ms-int8-2026-04-25', T],
  'nemotron-en-560': [E + 'nemotron-speech-streaming-en-0.6b-560ms-int8-2026-04-25', T],
  'nemotron35-320': [E + 'nemotron-3.5-asr-streaming-0.6b-320ms-int8-2026-06-11', T],
  'nemotron35-560': [E + 'nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11', T],
  'fastconformer-480': [O + 'nemo-streaming-fast-conformer-transducer-en-480ms-int8', T],
  'zipformer-en': [O + 'streaming-zipformer-en-2023-06-26', /^(encoder|joiner).*int8\.onnx$|^decoder.*left-128\.onnx$|^tokens\.txt$/],
  'whisper-small-en': [O + 'whisper-small.en', /int8\.onnx$|tokens\.txt$/],
  'whisper-turbo': [O + 'whisper-turbo', /int8\.onnx$|tokens\.txt$/],
};
const out = {};
for (const [id, [repo, re]] of Object.entries(src)) {
  const j = (u) => fetch(u).then((r) => { if (!r.ok) throw Error(`${u} ${r.status}`); return r.json(); });
  const { sha } = await j(`https://huggingface.co/api/models/${repo}`);
  const tree = await j(`https://huggingface.co/api/models/${repo}/tree/${sha}`);
  const files = [];
  for (const f of tree.filter((f) => f.type === 'file' && re.test(f.path))) {
    const url = `https://huggingface.co/${repo}/resolve/${sha}/${f.path}`;
    const sha256 = f.lfs?.oid ?? createHash('sha256').update(Buffer.from(await (await fetch(url)).arrayBuffer())).digest('hex');
    files.push({ name: f.path, size: f.size, sha256, url });
  }
  out[id] = { repo, revision: sha, bytes: files.reduce((a, f) => a + f.size, 0), files };
  console.log(id, (out[id].bytes / 1e6).toFixed(0) + ' MB', files.map((f) => f.name).join(' '), '| other:', tree.map((f) => f.path).join(' '));
}
writeFileSync(new URL('../packs.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
