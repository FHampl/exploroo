/** Proves that one surface at a time drives the session, and that it comes back when the other one closes. */
import { expect, test, vi } from "vitest";
import type { LocalLine } from "../platform/index.js";
import { Surfaces } from "./surfaces.js";
import { SAMPLE } from "./testing/hub-box.js";

function line() {
  let say: (message: unknown) => void = () => {};
  let leave = () => {};
  const closed = new Promise<void>((resolve) => {
    leave = resolve;
  });
  const heard: unknown[] = [];
  const end: LocalLine = {
    send: async (message) => void heard.push(message),
    onMessage: (listener) => {
      say = listener;
    },
    closed,
    close: () => leave(),
  };
  return { end, heard, say: (message: unknown) => say(message), leave: () => leave() };
}

function open() {
  const receive = vi.fn();
  const onCount = vi.fn();
  const onMakeRoom = vi.fn();
  const surfaces = new Surfaces({ listener: { receive }, onCount, onHello: () => {}, onMakeRoom });
  const [chrome, edge] = [line(), line()];
  surfaces.add(chrome.end);
  surfaces.add(edge.end);
  return { surfaces, receive, onCount, onMakeRoom, chrome, edge };
}

const STATE = { type: "need", id: "n", kind: "outline" } as const;
const STOP = { type: "session", action: "stop" };

test("SEC-1.b: before its hello a connection is not heard and hears nothing", () => {
  const { surfaces, receive, chrome } = open();
  chrome.say(STOP);
  surfaces.send(STATE);
  expect(receive).not.toHaveBeenCalled();
  expect(chrome.heard).toEqual([]);
});

test("SPD-3.c: the newest browser gets the session, the other is told, and gets it back", async () => {
  const { surfaces, receive, onCount, chrome, edge } = open();
  chrome.say(SAMPLE.hello);
  edge.say(SAMPLE.hello);
  expect(chrome.heard).toMatchObject([{ type: "reply", text: expect.stringContaining("another browser") }]);
  receive.mockClear();
  chrome.say(STOP);
  expect(receive).not.toHaveBeenCalled();
  edge.leave();
  await vi.waitFor(() => expect(onCount).toHaveBeenLastCalledWith(1));
  expect(receive).toHaveBeenCalledWith(SAMPLE.hello);
  surfaces.send(STATE);
  expect(chrome.heard).toContainEqual(STATE);
});

test("SPD-5.b: an extension of another version is told what to do", () => {
  const { receive, chrome } = open();
  chrome.say({ ...SAMPLE.hello, version: 2 });
  expect(receive).not.toHaveBeenCalled();
  expect(chrome.heard).toMatchObject([{ problem: true, text: expect.stringContaining("Update both") }]);
});

test("SPD-5.c: the relay of a newer Exploroo asks for room before any hello, and the session hears nothing of it", () => {
  const { receive, onMakeRoom, chrome } = open();
  chrome.say({ type: "make-room" });
  expect(onMakeRoom).toHaveBeenCalledTimes(1);
  expect(receive).not.toHaveBeenCalled();
});
