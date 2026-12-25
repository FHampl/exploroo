/** A spoken remark: which page it is about, and what is sent when it never really began. */
import { expect, test } from "vitest";
import type { MarkKeeper } from "./marks.js";
import type { Microphone, Opened } from "./microphone.js";
import { Talk } from "./talk.js";
import { deskWith } from "./testing/desk.js";
import type { Voice } from "./voice.js";

async function rig(opened: Opened = "opened") {
  const parts = await deskWith();
  const talk = new Talk({
    ...parts.desk,
    marks: { retire: async () => {}, settled: async () => {}, drop: () => {} } as unknown as MarkKeeper,
    microphone: { open: async () => opened, close: async () => {} } as unknown as Microphone,
    voice: { hush: () => {} } as unknown as Voice,
    askForMicrophone: async () => false,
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
  expect(pictured).toEqual([1]);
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
