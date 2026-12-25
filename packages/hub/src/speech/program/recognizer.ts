/** The one place that touches sherpa-onnx: loads a model and turns a piece of sound into words. */
import { createRequire } from "node:module";
import { join } from "node:path";
import { RATE } from "../messages.js";
import type { Model as AnyModel } from "../pack-list.js";
import { spreadWords, type TimedWord, wordsOfTokens } from "./timing.js";

/** Times are seconds since the start of the piece. */
export type Decode = (samples: Float32Array) => Promise<TimedWord[]>;

type Model = Exclude<AnyModel, "kokoro">;

interface Decoded {
  text: string;
  tokens?: string[];
  timestamps?: number[];
  durations?: number[];
}
interface Stream {
  acceptWaveform(wave: { samples: Float32Array; sampleRate: number }): void;
}
interface Recognizer {
  createStream(): Stream;
  decodeAsync(stream: Stream): Promise<Decoded>;
}
interface Sherpa {
  OfflineRecognizer: { createAsync(config: object): Promise<Recognizer> };
}

/** More made no difference, and the browser and the app under test need the rest. */
const THREADS = 2;
/** Shorter than any word. */
const SHORTEST = RATE / 10;
/** Silence behind the last word, for a key released on its last sound. Only Moonshine hears that word better then. */
const AFTER = { parakeet: 0, moonshine: RATE / 4 };

function modelConfig(model: Model, folder: string): object {
  const at = (name: string) => join(folder, name);
  if (model === "moonshine") {
    return { moonshine: { encoder: at("encoder_model.ort"), mergedDecoder: at("decoder_model_merged.ort") } };
  }
  const transducer = {
    encoder: at("encoder.int8.onnx"),
    decoder: at("decoder.int8.onnx"),
    joiner: at("joiner.int8.onnx"),
  };
  return { transducer, modelType: "nemo_transducer" };
}

export async function loadRecognizer(model: Model, folder: string): Promise<Decode> {
  const { OfflineRecognizer } = createRequire(import.meta.url)("sherpa-onnx-node") as Sherpa;
  const recognizer = await OfflineRecognizer.createAsync({
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: {
      ...modelConfig(model, folder),
      tokens: join(folder, "tokens.txt"),
      numThreads: THREADS,
      provider: "cpu",
      debug: 0,
    },
  });
  return async (samples) => {
    if (samples.length < SHORTEST) return [];
    const stream = recognizer.createStream();
    const padded = new Float32Array(samples.length + AFTER[model]);
    padded.set(samples);
    stream.acceptWaveform({ samples: padded, sampleRate: RATE });
    const { text, tokens = [], timestamps = [], durations = [] } = await recognizer.decodeAsync(stream);
    if (!/[\p{L}\p{N}]/u.test(text)) return [];
    if (timestamps.length > 0 && timestamps.length === tokens.length) {
      return wordsOfTokens(tokens, timestamps, durations);
    }
    return spreadWords(text, samples);
  };
}
