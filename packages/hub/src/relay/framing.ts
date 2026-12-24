/** The browser's native messaging format: four bytes of length, then that many bytes of JSON. */
import { LARGEST_TO_BROWSER } from "@exploroo/protocol";
import { Refusal } from "../platform/refusal.js";

/** What the browser itself lets through towards us. */
export const MOST_IN = 64 * 1024 * 1024;

/** Gives each complete message as it arrives, however the bytes were cut. Throws when the stream is not this format. */
export function frameReader(): (part: Buffer) => Buffer[] {
  let parts: Buffer[] = [];
  let have = 0;
  let bodySize: number | undefined;

  const take = (size: number): Buffer => {
    const all = parts.length === 1 && parts[0] ? parts[0] : Buffer.concat(parts, have);
    parts = all.length > size ? [all.subarray(size)] : [];
    have -= size;
    return all.subarray(0, size);
  };
  return (part) => {
    parts.push(part);
    have += part.length;
    const bodies: Buffer[] = [];
    while (have >= (bodySize ?? 4)) {
      if (bodySize !== undefined) {
        bodies.push(take(bodySize));
        bodySize = undefined;
        continue;
      }
      bodySize = take(4).readUInt32LE(0);
      if (bodySize > MOST_IN) throw new Refusal("The browser sent something that is not a message.");
    }
    return bodies;
  };
}

/** `undefined` when the browser would not take a message of this size. */
export function framed(message: unknown): Buffer | undefined {
  const body = Buffer.from(JSON.stringify(message), "utf8");
  if (body.length > LARGEST_TO_BROWSER) return undefined;
  const head = Buffer.alloc(4);
  // The format asks for the byte order of the machine. Every system we run on is little-endian.
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}
