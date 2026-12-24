/** Gives every word its time, from the model's tokens or, when a model has no times, from where the sound is. */
import { RATE } from "../messages.js";

export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/** How long a token lasts when the model does not say. */
const TOKEN = 0.16;
const FRAME = RATE / 50;
/** A frame counts as speech from this share of the loudest one. */
const VOICED = 0.08;
/** A fifth of a second. */
const PAUSE_FRAMES = 10;

/** A token that begins with a space begins a word. */
export function wordsOfTokens(tokens: string[], starts: number[], durations: number[]): TimedWord[] {
  const words: TimedWord[] = [];
  for (const [index, token] of tokens.entries()) {
    const text = token.replaceAll("▁", " ");
    const start = starts[index] ?? 0;
    const end = start + (durations[index] || TOKEN);
    const last = words.at(-1);
    if (last && !text.startsWith(" ")) {
      last.text += text.trim();
      last.end = end;
    } else words.push({ text: text.trim(), start, end });
  }
  const spoken = words.filter(({ text }) => text !== "");
  return spoken.map((word, index) => ({
    ...word,
    end: Math.min(word.end, spoken[index + 1]?.start ?? word.end),
  }));
}

function loudness(samples: Float32Array): number[] {
  const frames: number[] = [];
  for (let from = 0; from + FRAME <= samples.length; from += FRAME) {
    let sum = 0;
    for (let index = from; index < from + FRAME; index++) sum += (samples[index] ?? 0) ** 2;
    frames.push(Math.sqrt(sum / FRAME));
  }
  return frames;
}

/** An estimate: longer words take longer, and nobody speaks in the pauses. */
export function spreadWords(text: string, samples: Float32Array): TimedWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  const frames = loudness(samples);
  const from = VOICED * Math.max(0, ...frames);
  const voiced = frames.flatMap((one, index) => (one >= from ? [index] : []));
  const total = words.reduce((sum, word) => sum + word.length + 1, 0);
  let written = 0;
  const timeNow = () => {
    const place = Math.min(voiced.length - 1, Math.floor((written / total) * voiced.length));
    return ((voiced[place] ?? 0) * FRAME) / RATE;
  };
  return words.map((word) => {
    const start = timeNow();
    written += word.length + 1;
    return { text: word, start, end: timeNow() };
  });
}

/** The middle of the quietest moment between two places, where a cut hurts no word. */
export function quietestPlace(samples: Float32Array, from: number, to: number): number {
  const frames = loudness(samples.subarray(from, to));
  let best = 0;
  let least = Number.POSITIVE_INFINITY;
  for (let start = 0; start + PAUSE_FRAMES <= frames.length; start++) {
    const sum = frames.slice(start, start + PAUSE_FRAMES).reduce((all, one) => all + one, 0);
    if (sum >= least) continue;
    least = sum;
    best = start;
  }
  return from + (best + PAUSE_FRAMES / 2) * FRAME;
}
