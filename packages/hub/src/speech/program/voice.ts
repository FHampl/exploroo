/** Loads the model that speaks, and turns sounds into samples. */
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { readText } from "../../platform/files.js";
import { Reader, readLexicon } from "./reading/index.js";

export interface LoadedVoice {
  reader: Pick<Reader, "soundsOf">;
  /** 24 kHz mono, between -1 and 1. */
  speak(sounds: string, speaker: number): Promise<Float32Array>;
}

interface Tts {
  generateAsync(request: object): Promise<{ samples: Float32Array }>;
}
interface Sherpa {
  OfflineTts: { createAsync(config: object): Promise<Tts> };
  GenerationConfig: new (config: object) => object;
}

/** More made no difference on ten cores, and the app under test needs the rest. */
const MOST_THREADS = 4;

const MOST_LEXICON = 20_000_000;

export async function loadVoice(folder: string): Promise<LoadedVoice> {
  const { OfflineTts, GenerationConfig } = createRequire(import.meta.url)("sherpa-onnx-node") as Sherpa;
  const at = (name: string) => join(folder, name);
  const lexicon = at("lexicon-us-en.txt");
  const [text, tts] = await Promise.all([
    readText(lexicon, MOST_LEXICON),
    OfflineTts.createAsync({
      model: {
        kokoro: { model: at("model.onnx"), voices: at("voices.bin"), tokens: at("tokens.txt"), lexicon },
        numThreads: Math.max(1, Math.min(MOST_THREADS, Math.floor(availableParallelism() / 2))),
        provider: "cpu",
        debug: 0,
      },
      maxNumSentences: 1,
    }),
  ]);
  const speak = async (sounds: string, speaker: number) => {
    const phonemeCodepoints = [[...sounds].map((sound) => sound.codePointAt(0) ?? 0)];
    const generationConfig = new GenerationConfig({ sid: speaker, speed: 1, phonemeCodepoints });
    const { samples } = await tts.generateAsync({ text: "", enableExternalBuffer: false, generationConfig });
    return samples;
  };
  // The first use takes longer, so it happens before anyone waits.
  await speak("ɹˈɛdi.", 3);
  return { reader: new Reader(readLexicon(text ?? "")), speak };
}
