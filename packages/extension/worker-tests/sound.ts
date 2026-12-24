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

/** 1 when half a second out of the middle is exactly the file at some moment, about 0 when it is something else. */
export function likeness(samples: Float32Array): number {
  const length = RATE / 2;
  const from = Math.floor((samples.length - length) / 2);
  const part = samples.subarray(from, from + length);
  const file = Float32Array.from({ length: RATE * SECONDS * 2 }, (_, at) => toneAt((at / RATE) % SECONDS));
  const power = (values: Float32Array) => Math.sqrt(values.reduce((sum, one) => sum + one * one, 0));
  let best = 0;
  for (let shift = 0; shift < RATE * SECONDS; shift += 1) {
    const window = file.subarray(shift, shift + length);
    let sum = 0;
    // Every fourth sample is enough to tell, and keeps this under a second.
    for (let at = 0; at < length; at += 4) sum += (part[at] ?? 0) * (window[at] ?? 0);
    best = Math.max(best, (sum * 4) / (power(part) * power(window) || 1));
  }
  return best;
}
