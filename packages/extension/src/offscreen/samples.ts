/** Turns sound into what the hub takes: 16 kHz mono signed 16-bit, low byte first, as base64. Pure. */

export const RATE = 16_000;
/** A tenth of a second. Small enough for words to appear while they are spoken. */
export const PIECE = 1600;
/** Quieter than this is a silent room. */
export const HEARD_FROM = 0.01;
const LOUD = 0.15;

/** Values beyond the range are cut off, not wrapped around. */
export function toInt16(samples: Float32Array): Int16Array<ArrayBuffer> {
  const whole = new Int16Array(samples.length);
  for (let index = 0; index < samples.length; index++) {
    const value = Math.max(-1, Math.min(1, samples[index] ?? 0));
    whole[index] = Math.round(value < 0 ? value * 0x8000 : value * 0x7fff);
  }
  return whole;
}

export function toBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (const [index, sample] of samples.entries()) view.setInt16(index * 2, sample, true);
  return btoa(String.fromCharCode(...bytes));
}

/** The middle strength of the sound: 0 is nothing at all, a raised voice is about 0.15. */
export function loudnessOf(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return samples.length > 0 ? Math.sqrt(sum / samples.length) : 0;
}

export const isHeard = (samples: Float32Array) => loudnessOf(samples) >= HEARD_FROM;

/** How loud a piece is, from 0 for a silent room to 1 for a raised voice. Only for the wave in the panel. */
export function loudness(samples: Float32Array): number {
  const strength = loudnessOf(samples);
  return strength < HEARD_FROM ? 0 : Math.min(1, Math.sqrt(strength / LOUD));
}

/** Silence in pieces, for the time between the press and the first sound. The marks are timed from the press. */
export function silence(ms: number): Int16Array<ArrayBuffer>[] {
  const pieces: Int16Array<ArrayBuffer>[] = [];
  for (let left = Math.round((Math.max(0, ms) * RATE) / 1000); left > 0; left -= PIECE)
    pieces.push(new Int16Array(Math.min(left, PIECE)));
  return pieces;
}

/** The way back, for the sound the hub makes. */
export function fromBase64(text: string): Float32Array<ArrayBuffer> {
  const bytes = Uint8Array.from(atob(text), (sign) => sign.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  return Float32Array.from({ length: bytes.length >> 1 }, (_, at) => view.getInt16(at * 2, true) / 0x8000);
}
