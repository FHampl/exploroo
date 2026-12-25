/** A sound file for the browser's fake microphone, and how well what arrived is the same sound. */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { FromSurface } from "@exploroo/protocol";

export const RATE = 16_000;
const FILE_RATE = 48_000;
const SECONDS = 2;

/** A tone that climbs from 200 to 2200 Hz, so every moment of it sounds different. */
const toneAt = (seconds: number) => 0.5 * Math.sin(2 * Math.PI * (200 * seconds + 500 * seconds * seconds));

const FOLDER = fileURLToPath(new URL("./.out/", import.meta.url));
export const SOUND = `${FOLDER}tone.wav`;

export function writeSound(): void {
  const count = FILE_RATE * SECONDS;
  const wav = Buffer.alloc(44 + count * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + count * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(FILE_RATE, 24);
  wav.writeUInt32LE(FILE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(count * 2, 40);
  for (let at = 0; at < count; at += 1)
    wav.writeInt16LE(Math.round(toneAt(at / FILE_RATE) * 32767), 44 + at * 2);
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(SOUND, wav);
}

/** Puts the pieces of one remark together again, and fails when one is missing or came twice. */
export function samplesOf(heard: readonly FromSurface[], id: string): Float32Array {
  const pieces = heard.flatMap((m) => (m.type === "remark" && m.phase === "audio" && m.id === id ? [m] : []));
  pieces.forEach((piece, index) => {
    if (piece.sequence !== (pieces[0]?.sequence ?? 0) + index)
      throw new Error("A piece is missing or doubled.");
  });
  const bytes = Buffer.concat(pieces.map(({ samples }) => Buffer.from(samples, "base64")));
  return Float32Array.from({ length: bytes.length / 2 }, (_, at) => bytes.readInt16LE(at * 2) / 32768);
}

const WINDOW = RATE / 10;
/** On a very busy computer the browser itself slips by one of its buffers of 10 ms. A piece of ours is 100 ms. */
const SLIP = RATE / 40;
/** 5 ms. The tenth of a second with a slip in it agrees less, and says nothing about ours. */
const SAME = RATE / 200;

/** Where in the file the loudest agreement with this part lies, in samples, and how good it is. */
function placeOf(part: Float32Array): { shift: number; likeness: number } {
  const power = Math.sqrt(part.reduce((sum, one) => sum + one * one, 0)) || 1;
  const whole = RATE * SECONDS;
  const file = Float32Array.from({ length: whole + part.length }, (_, at) => toneAt((at % whole) / RATE));
  let best = { shift: 0, likeness: 0 };
  for (let shift = 0; shift < whole; shift += 1) {
    let [sum, own] = [0, 0];
    for (let at = 0; at < part.length; at += 2) {
      const value = file[shift + at] ?? 0;
      sum += (part[at] ?? 0) * value;
      own += value * value;
    }
    const likeness = (sum * 2) / (power * Math.sqrt(own * 2) || 1);
    if (likeness > best.likeness) best = { shift, likeness };
  }
  return best;
}

export interface Heard {
  /** Silence before the first sound. */
  leadMs: number;
  /** Moments at which the sound jumps against the file, with how far. A gap is positive, a repetition negative. */
  jumps: { atMs: number; byMs: number }[];
  /** The worst agreement of any tenth of a second, apart from those with a slip or the file's own end in them. */
  worst: number;
}

/** Follows the whole remark through the file, a tenth of a second at a time. */
export function follow(samples: Float32Array): Heard {
  const start = samples.findIndex((one) => Math.abs(one) > 0.02);
  const heard: Heard = { leadMs: (start / RATE) * 1000, jumps: [], worst: 1 };
  const whole = RATE * SECONDS;
  const parts: { at: number; lies: number | undefined; likeness: number }[] = [];
  for (let at = start + WINDOW; at + WINDOW <= samples.length; at += WINDOW) {
    const { shift, likeness } = placeOf(samples.subarray(at, at + WINDOW));
    const isAtEnd = shift > whole - 2 * WINDOW || shift < WINDOW;
    parts.push({ at, lies: isAtEnd ? undefined : shift - at, likeness });
  }
  const off = (index: number) => {
    const [before, now] = [parts[index - 1]?.lies, parts[index]?.lies];
    return before === undefined || now === undefined ? 0 : now - before;
  };
  for (const [index, { at, lies, likeness }] of parts.entries()) {
    const by = off(index);
    if (Math.abs(by) > SLIP) heard.jumps.push({ atMs: (at / RATE) * 1000, byMs: (by / RATE) * 1000 });
    // A slip late in one part is seen only in the next.
    const isSteady = Math.abs(by) < SAME && Math.abs(off(index + 1)) < SAME;
    if (lies !== undefined && isSteady) heard.worst = Math.min(heard.worst, likeness);
  }
  return heard;
}
