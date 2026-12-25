/** The microphone while Exploroo speaks: its own voice is silence, a person who talks over it is heard from the first word. */
import { expect, test } from "vitest";
import { OwnVoice } from "./own-voice.js";

const PIECE = 160;
const sound = (strength: number) => new Float32Array(PIECE).fill(strength);
const strengths = (pieces: Float32Array[]) => pieces.map(([first = 0]) => Number(first.toFixed(3)));

/** Everything that went on for these pieces, and where the person was noticed. */
function hear(own: OwnVoice, ...given: number[]) {
  const passed: number[] = [];
  const noticed: number[] = [];
  given.forEach((strength, at) => {
    const { pieces, hasInterrupted } = own.take(sound(strength));
    passed.push(...strengths(pieces));
    if (hasInterrupted) noticed.push(at);
  });
  return { passed, noticed };
}

test("[TLK-7.c] its own voice from the speaker goes on as silence, and nothing is missing in time", () => {
  const own = new OwnVoice();
  own.speaking(true);
  const echo = Array.from({ length: 40 }, (_, at) => 0.03 + 0.02 * Math.sin(at));
  const { passed, noticed } = hear(own, ...echo);
  const rest = strengths(own.speaking(false));
  expect(noticed).toEqual([]);
  expect([...passed, ...rest]).toEqual(Array(40).fill(0));
  expect(hear(own, 0.05).passed).toEqual([0.05]);
});

/** One whole sentence, so that it is known how loud Exploroo is here. */
function learn(own: OwnVoice, strength: number) {
  own.speaking(true);
  hear(own, ...Array(20).fill(strength));
  own.speaking(false);
  own.speaking(true);
}

test("[TLK-7.c] it is not cut off by itself when the first sound comes late", () => {
  for (const late of [0, 3, 6, 8, 12]) {
    const own = new OwnVoice();
    for (let sentence = 0; sentence < 3; sentence++) {
      own.speaking(true);
      expect(hear(own, ...Array(late).fill(0.002), ...Array(25).fill(0.08)).noticed).toEqual([]);
      own.speaking(false);
    }
  }
});

test("[TLK-7.c] a person who talks over it interrupts, and the first word is kept", () => {
  const own = new OwnVoice();
  learn(own, 0.03);
  const { passed, noticed } = hear(own, ...Array(20).fill(0.03), 0.12, 0.13, 0.12, 0.14);
  expect(noticed).toEqual([22]);
  expect(passed.slice(-4)).toEqual([0.12, 0.13, 0.12, 0.14]);
  expect(passed).toHaveLength(24);
  expect(own.isSpeaking).toBe(false);
});

test("[TLK-7.c] with headphones a normal voice is enough, and a single knock is not", () => {
  const own = new OwnVoice();
  learn(own, 0);
  expect(hear(own, ...Array(10).fill(0), 0.3, 0, 0, 0, 0).noticed).toEqual([]);
  expect(hear(own, 0.04, 0.05, 0.04).noticed).toEqual([2]);
});

test("[TLK-7.c] a louder speaker cuts it off once at most", () => {
  const own = new OwnVoice();
  learn(own, 0.02);
  expect(hear(own, ...Array(20).fill(0.08)).noticed).toEqual([2]);
  for (let sentence = 0; sentence < 3; sentence++) {
    own.speaking(true);
    expect(hear(own, ...Array(20).fill(0.08)).noticed).toEqual([]);
    own.speaking(false);
  }
});
