/** Tests for which keys belong to the layer and which stay with the app. */
import { beforeEach, describe, expect, test } from "vitest";
import { type KeyMode, Keys } from "./keys.js";

const OFF: KeyMode = { pointing: false, talking: false, handsFree: false };
const POINTING: KeyMode = { pointing: true, talking: false, handsFree: false };

const press = (key: string, code = key, more: Partial<KeyboardEvent> = {}) =>
  ({
    key,
    code,
    altKey: false,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false,
    repeat: false,
    ...more,
  }) as KeyboardEvent;

let did: string[];
let keys: Keys;
beforeEach(() => {
  did = [];
  keys = new Keys({
    tell: (key) => did.push(key),
    go: (way) => did.push(way),
    mark: () => did.push("mark"),
  });
});

describe("the talk key", () => {
  const talk = press("†", "KeyT", { altKey: true });

  test("[TLK-1.a] repeats are swallowed and told once", () => {
    expect(keys.down(talk, OFF)).toBe(true);
    expect(keys.down({ ...talk, repeat: true }, OFF)).toBe(true);
    expect(did).toEqual(["talk-down"]);
  });

  test("[TLK-1.a] letting Alt go first ends the talking once, and Alt stays the app's", () => {
    keys.down(talk, OFF);
    expect(keys.up(press("Alt", "AltLeft"))).toBe(false);
    expect(keys.up(press("t", "KeyT"))).toBe(true);
    expect(did).toEqual(["talk-down", "talk-up"]);
  });

  test("[TLK-1.a] the window losing focus ends it, and only when it was held", () => {
    keys.letGo();
    keys.down(talk, OFF);
    keys.letGo();
    keys.letGo();
    expect(did).toEqual(["talk-down", "talk-up"]);
  });
});

describe("pointing keys", () => {
  test("[TLK-1.d] outside of pointing every key but the talk key is the app's", () => {
    for (const key of ["Escape", "Tab", "Enter", "ArrowUp", "t"])
      expect(keys.down(press(key), OFF)).toBe(false);
    expect(did).toEqual([]);
  });

  test("[TLK-1.d] while pointing, shortcuts and letters are still the app's", () => {
    expect(keys.down(press("Tab", "Tab", { ctrlKey: true }), POINTING)).toBe(false);
    expect(keys.down(press("ArrowLeft", "ArrowLeft", { altKey: true }), POINTING)).toBe(false);
    expect(keys.down(press("a"), POINTING)).toBe(false);
  });

  test("[DSN-1.b] Tab, the arrows and Enter point and mark", () => {
    keys.down(press("Tab"), POINTING);
    keys.down(press("Tab", "Tab", { shiftKey: true }), POINTING);
    keys.down(press("ArrowUp"), POINTING);
    keys.down(press("Enter"), POINTING);
    keys.down(press("Enter", "Enter", { repeat: true }), POINTING);
    expect(did).toEqual(["next", "previous", "out", "mark"]);
  });
});

describe("listening left on", () => {
  test("[TLK-7.b] Escape stays the app's, so its dialogs still close", () => {
    expect(keys.down(press("Escape"), { pointing: false, talking: true, handsFree: true })).toBe(false);
    expect(did).toEqual([]);
  });
});
