/** What the hub and a speech process say to each other: sound in and words back, or words in and sound back. */
import { z } from "zod";

const Id = z.string().max(100);

export const ToEar = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("begin"), id: Id }),
  /** 16 kHz mono signed 16-bit samples, little endian, as base64. */
  z.strictObject({ type: z.literal("audio"), id: Id, samples: z.string() }),
  z.strictObject({ type: z.literal("end"), id: Id }),
  z.strictObject({ type: z.literal("cancel"), id: Id }),
  /** For the process that speaks. `speaker` is the number of the voice in its model. */
  z.strictObject({
    type: z.literal("speak"),
    id: Id,
    text: z.string(),
    speaker: z.number().int().min(0),
    gain: z.number().positive(),
  }),
]);
export type ToEar = z.infer<typeof ToEar>;

const Word = z.strictObject({ text: z.string(), start: z.number(), end: z.number() });

export const FromEar = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ready") }),
  z.strictObject({
    type: z.literal("heard"),
    id: Id,
    text: z.string(),
    /** Milliseconds since the remark began. */
    words: z.array(Word),
    final: z.boolean(),
  }),
  /** 24 kHz mono signed 16-bit samples as base64. */
  z.strictObject({
    type: z.literal("sound"),
    id: Id,
    samples: z.string(),
    end: z.enum(["done", "failed"]).optional(),
  }),
]);
export type FromEar = z.infer<typeof FromEar>;

export const RATE = 16_000;
export const SPOKEN_RATE = 24_000;
/** Above the largest piece of sound a surface may send, and above the words of a very long remark. */
export const MOST_BYTES = 2_000_000;

export function packSamples(samples: Int16Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString("base64");
}

export function unpackSamples(text: string): Float32Array {
  const bytes = Buffer.from(text, "base64");
  const samples = new Float32Array(Math.floor(bytes.length / 2));
  for (let index = 0; index < samples.length; index++) samples[index] = bytes.readInt16LE(index * 2) / 32_768;
  return samples;
}
