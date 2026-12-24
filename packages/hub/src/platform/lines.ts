/** Messages between two local programs: one JSON value on each line, with a size limit. */
import type { Duplex } from "node:stream";
import { Refusal } from "./refusal.js";

/** Calls `onValue` for each complete line. Throws on a line that is too long or not JSON. */
export function lineReader(
  maxBytes: () => number,
  onValue: (value: unknown) => void,
): (part: Buffer) => void {
  let parts: Buffer[] = [];
  let size = 0;
  const add = (part: Buffer) => {
    size += part.length;
    if (size > maxBytes()) throw new Refusal("A message was larger than allowed.");
    parts.push(part);
  };
  return (part) => {
    let rest = part;
    for (let end = rest.indexOf(10); end !== -1; end = rest.indexOf(10)) {
      add(rest.subarray(0, end));
      const line = Buffer.concat(parts).toString("utf8");
      parts = [];
      size = 0;
      rest = rest.subarray(end + 1);
      if (line.trim() !== "") onValue(JSON.parse(line));
    }
    add(rest);
  };
}

/** Resolves when the message is handed over, so a slow reader slows the writer down. */
export function writeLine(stream: Duplex, value: unknown, maxBytes: number): Promise<void> {
  const line = `${JSON.stringify(value)}\n`;
  if (Buffer.byteLength(line) > maxBytes)
    return Promise.reject(new Refusal("A message is larger than allowed."));
  return new Promise((resolve, reject) => {
    stream.write(line, (error) => (error ? reject(new Refusal("The connection is closed.")) : resolve()));
  });
}
