// One small interface over sherpa-onnx, live or offline. This is the code the hub would copy.
import { createRequire } from 'node:module';
import { join } from 'node:path';
const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
const RATE = 16000, LEAD = 0.5;

const nemo = (featureDim, extra = {}) => ({ live: true, featureDim, files: ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx'], ...extra });
export const ENGINES = {
  'moonshine-tiny-en': { live: false, moonshine: true },
  'moonshine-base-en': { live: false, moonshine: true },
  'parakeet-v3': { live: false, files: ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx'], featureDim: 80, modelType: 'nemo_transducer', languages: true },
  'parakeet-ultra': { live: false, files: ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx'], featureDim: 80, modelType: 'nemo_transducer', languages: true },
  'parakeet-redux': { live: false, files: ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx'], featureDim: 80, modelType: 'nemo_transducer', languages: true },
  'nemotron-en-160': nemo(128), 'nemotron-en-560': nemo(128),
  'nemotron35-320': nemo(128, { languages: true }), 'nemotron35-560': nemo(128, { languages: true }),
  'fastconformer-480': nemo(80),
  'zipformer-en': { live: true, featureDim: 80, files: ['encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx', 'decoder-epoch-99-avg-1-chunk-16-left-128.onnx', 'joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx'] },
  'whisper-small-en': { live: false, whisper: 'small.en' },
  'whisper-turbo': { live: false, whisper: 'turbo', languages: true },
};

export function open(id, dir, { threads = 2 } = {}) {
  const e = ENGINES[id], at = (f) => join(dir, f), [encoder, decoder, joiner] = (e.files ?? []).map(at);
  const modelConfig = { tokens: at(e.whisper ? `${e.whisper}-tokens.txt` : 'tokens.txt'), numThreads: threads, provider: 'cpu', debug: 0 };
  if (e.moonshine) modelConfig.moonshine = { encoder: at('encoder_model.ort'), mergedDecoder: at('decoder_model_merged.ort') };
  else if (e.whisper) modelConfig.whisper = { encoder: at(`${e.whisper}-encoder.int8.onnx`), decoder: at(`${e.whisper}-decoder.int8.onnx`), language: 'en', task: 'transcribe', tailPaddings: 800 };
  else modelConfig.transducer = { encoder, decoder, joiner };
  if (e.modelType) modelConfig.modelType = e.modelType;
  const config = { featConfig: { sampleRate: RATE, featureDim: e.featureDim ?? 80 }, modelConfig };
  return e.live ? live(new sherpa.OnlineRecognizer(config)) : offline(new sherpa.OfflineRecognizer(config), config, e);
}

// Tokens carry their own leading space; join them into words with a start time in seconds.
export function toWords(r) {
  const words = [];
  (r.tokens ?? []).forEach((t, i) => {
    t = t.replaceAll('▁', ' ');
    if (/^<.*>$/.test(t.trim())) return;
    if (t.startsWith(' ') || !words.length) words.push({ w: '', start: r.timestamps?.[i] });
    words.at(-1).w += t.trim();
  });
  return words.filter((w) => w.w);
}
const result = (r) => ({ text: r.text.replace(/<[a-z]{2}-[A-Z]{2}>/g, '').trim(), words: r.timestamps?.length ? toWords(r) : null });

function live(rec) {
  const drain = (s) => { while (rec.isReady(s)) rec.decode(s); };
  return { live: true, start(language) {
    const s = rec.createStream(); if (language) s.setOption('language', language);
    // Live models miss a word that starts at once, so silence goes in first. It costs no waiting; the times are corrected below.
    s.acceptWaveform({ samples: new Float32Array(RATE * LEAD), sampleRate: RATE });
    const read = () => { const r = result(rec.getResult(s)); r.words?.forEach((w) => { w.start -= LEAD; }); return r; };
    return {
      push(samples) { s.acceptWaveform({ samples, sampleRate: RATE }); drain(s); return read(); },
      // Silence pushes the last words through the model's look-ahead window without waiting in real time.
      finish() { s.acceptWaveform({ samples: new Float32Array(RATE * 1.2), sampleRate: RATE }); s.inputFinished(); drain(s); return read(); },
    };
  } };
}
function offline(rec, config, e) {
  const stream = (samples) => { const s = rec.createStream(); s.acceptWaveform({ samples, sampleRate: RATE }); return s; };
  const decode = (samples) => { const s = stream(samples); rec.decode(s); return result(rec.getResult(s)); };
  const decodeAsync = async (samples) => result(await rec.decodeAsync(stream(samples)));
  return { live: false, decode, decodeAsync, start: () => new Redecoder(decodeAsync),
    language(l) { if (e.whisper) { config.modelConfig.whisper.language = l; rec.setConfig(config); } } };
}

// Live text from an offline model: decode the growing buffer again and again, one decode at a time, off the main thread.
// Past WINDOW seconds the oldest words are frozen at a pause, so a long remark stays as fast as a short one.
const EVERY = 0.4, WINDOW = 10, KEEP = 3;
class Redecoder {
  buf = new Float32Array(RATE * 30); len = 0; from = 0; decoded = 0; frozen = []; tail = { text: '', words: [] }; running = null;
  constructor(decode) { this.decode = decode; }
  push(samples) {
    if (this.len + samples.length > this.buf.length) { const b = new Float32Array(this.buf.length * 2); b.set(this.buf.subarray(0, this.len)); this.buf = b; }
    this.buf.set(samples, this.len); this.len += samples.length;
    if (!this.running && !this.ended && this.len - this.decoded >= EVERY * RATE) this.running = this.pass().finally(() => { this.running = null; });
    return this.read();
  }
  async pass() {
    const from = this.from, to = this.len, r = await this.decode(this.buf.slice(from, to));
    this.decoded = to; r.words?.forEach((w) => { w.start += from / RATE; }); this.tail = r;
    if (!r.words || to - from < WINDOW * RATE) return;
    let cut = -1, gap = 0; // freeze everything before the longest pause that is at least KEEP seconds old
    for (let i = 1; i < r.words.length && r.words[i].start < to / RATE - KEEP; i++) { const g = r.words[i].start - r.words[i - 1].start; if (g > gap && r.words[i].start > from / RATE + 2) { gap = g; cut = i; } }
    if (cut < 0) return;
    this.frozen.push(...r.words.slice(0, cut)); this.from = Math.round((r.words[cut].start - 0.12) * RATE); this.tail = { words: r.words.slice(cut) };
  }
  read() { const words = this.tail.words ? [...this.frozen, ...this.tail.words] : null; return { text: words ? words.map((w) => w.w).join(' ') : this.tail.text, words }; }
  async finish() { this.ended = true; await this.running; await this.pass(); return this.read(); }
}
export const readWav = (p) => sherpa.readWave(p, false).samples;
