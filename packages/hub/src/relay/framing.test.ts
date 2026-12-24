/** Proves that messages survive any cutting of the bytes, and that nothing too large ever reaches the browser. */
import { LARGEST_TO_BROWSER } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { framed, frameReader, MOST_IN } from "./framing.js";

const frame = (value: unknown) => framed(value) ?? Buffer.alloc(0);
const texts = (bodies: Buffer[]) => bodies.map((body) => JSON.parse(body.toString("utf8")));
const MESSAGES = [{ a: "Příliš žluťoučký" }, "", { b: "x".repeat(5000) }, 7];
const STREAM = Buffer.concat(MESSAGES.map(frame));

test("SPD-3.c: messages arrive whole when the bytes come one by one, all at once or cut anywhere", () => {
  for (const size of [1, 3, 4, 5, 1000, STREAM.length]) {
    const read = frameReader();
    const got: unknown[] = [];
    for (let at = 0; at < STREAM.length; at += size) got.push(...texts(read(STREAM.subarray(at, at + size))));
    expect(got).toEqual(MESSAGES);
  }
});

test("ISS-5.c: a message the browser would end the connection for is not framed, counted in bytes", () => {
  const largest = "x".repeat(LARGEST_TO_BROWSER - 2);
  expect(framed(largest)?.length).toBe(LARGEST_TO_BROWSER + 4);
  expect(framed(`${largest}x`)).toBeUndefined();
  expect(framed("ž".repeat(LARGEST_TO_BROWSER / 2))).toBeUndefined();
});

test("SEC-8.a: input that is not the browser's format is refused, not waited for", () => {
  expect(() => frameReader()(Buffer.from("GET / HTTP/1.1\r\n"))).toThrow("not a message");
  const head = Buffer.alloc(4);
  head.writeUInt32LE(MOST_IN);
  expect(frameReader()(head)).toEqual([]);
  head.writeUInt32LE(MOST_IN + 1);
  expect(() => frameReader()(head)).toThrow();
});
