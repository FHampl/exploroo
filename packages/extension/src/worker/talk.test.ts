/** A spoken remark: which page it is about, and what is sent when it never really began. */
import { expect, test } from "vitest";
import type { MarkKeeper } from "./marks.js";
import type { Microphone, Opened } from "./microphone.js";
import { Talk } from "./talk.js";
import { deskWith } from "./testing/desk.js";
import type { Voice } from "./voice.js";

async function rig(opened: Opened = "opened", whileOpening: (talk: Talk) => void = () => {}) {
  const parts = await deskWith();
  const talk: Talk = new Talk({
    ...parts.desk,
    marks: { retire: async () => {}, settled: async () => {}, drop: () => {} } as unknown as MarkKeeper,
    microphone: {
      open: async () => {
        whileOpening(talk);
        return opened;
      },
      close: async () => {},
    } as unknown as Microphone,
    voice: { hush: () => {} } as unknown as Voice,
    askForMicrophone: async () => false,
    level: () => {},
  });
  return { ...parts, talk };
}

test("[CTX-1.a][CTX-3.a] place and picture are of the tab in use, from the first word to the picture", async () => {
  const { talk, memory, sent, pictured } = await rig();
  memory.changeSession({ currentTab: 1 });
  await talk.start();
  await talk.stop("send");
  expect(sent).toMatchObject([
    { phase: "begin", place: { address: "http://a.test/orders" } },
    { phase: "end" },
  ]);
  // Once ahead at the first word, once at the end, where the camera gives the same again when nothing has changed.
  expect(pictured).toEqual([1, 1]);
});

test("[TLK-1.a] thrown away or never allowed, a remark does not reach the hub as one", async () => {
  const thrown = await rig();
  await thrown.talk.start();
  await thrown.talk.stop("throw-away");
  expect(thrown.sent.map((message) => "phase" in message && message.phase)).toEqual(["begin", "cancel"]);
  const refused = await rig("ask");
  expect(await refused.talk.start()).toBe("microphone-refused");
  expect(refused.sent).toEqual([]);
  expect(refused.memory.now.capture).toBeUndefined();
});

test("[TLK-4.b] what the pointer rests on while the microphone opens is kept with its time", async () => {
  const at = Date.now() + 5;
  const target = { role: "text", name: "Total" } as never;
  const { talk, sent, memory } = await rig("opened", (one) => one.rest(at, target));
  await talk.start();
  const startedAt = memory.now.capture?.startedAt ?? 0;
  expect(sent).toMatchObject([
    { phase: "begin" },
    { phase: "rest", at: Math.max(0, at - startedAt), target: { name: "Total" } },
  ]);
  // Nothing of it is left for the next remark.
  await talk.stop("send");
  sent.length = 0;
  const { sent: refused, talk: other } = await rig("ask", (one) => one.rest(at, target));
  await other.start();
  expect(refused).toEqual([]);
});

test("[TLK-7.a] a tap keeps listening, and a cut begins the next remark on the same sound", async () => {
  const { talk, sent, memory } = await rig();
  await talk.start();
  await talk.latch();
  const first = memory.now.capture?.key ?? "";
  await talk.cut("another");
  await talk.cut(first);
  const next = memory.now.capture?.key ?? "";
  expect(next).not.toBe(first);
  talk.audio(first, 7, "AAAA");
  expect(sent).toMatchObject([
    { phase: "begin", id: first },
    { phase: "listen", id: first },
    { phase: "begin", id: next },
    { phase: "listen", id: next },
    { phase: "end", id: first },
    { phase: "audio", id: next, sequence: 7 },
  ]);
  await talk.stop("send");
  expect(sent.at(-1)).toMatchObject({ phase: "end", id: next });
});

test("[CTX-3.a] while listening each remark gets a picture taken after its words, not the one from its start", async () => {
  const { talk, memory, hows, pictured } = await rig();
  await talk.start();
  await talk.latch();
  hows.length = 0;
  await talk.cut(memory.now.capture?.key ?? "");
  expect(hows).toEqual(["now"]);
  await talk.stop("send");
  expect(hows).toEqual(["now", "now"]);
  expect(pictured).toHaveLength(3);
});
