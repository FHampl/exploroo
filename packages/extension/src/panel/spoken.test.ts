/** Spoken orders in the panel: each acts on what was on screen when the words began, or on nothing. */
import type { OrderMessage } from "@exploroo/protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { followOrders } from "./spoken.js";
import { aDraft, aReply, aSession } from "./testing/test-kit.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function rig(...drafts: ReturnType<typeof aDraft>[]) {
  const { panel, store } = aSession();
  followOrders(store);
  panel.say(...drafts);
  vi.advanceTimersByTime(3000);
  let said = 0;
  const words = () => {
    said += 1;
    const id = `said-${said}`;
    panel.say(aReply(id, "approve", { from: "you", final: false }));
    return id;
  };
  const order = (name: OrderMessage["order"], saidId = words()) =>
    panel.say({ type: "order", order: name, saidId });
  return { panel, store, words, order };
}

const first = aDraft("a");
const second = aDraft("b");

test("[TLK-8.c] an approval names the exact text that was open, and the next draft opens by itself", () => {
  const { panel, store, order } = rig(first, second);
  expect(store.selected.value?.id).toBe("a");
  order("approve");
  expect(panel.sent).toEqual([
    {
      type: "decision",
      action: "approve",
      drafts: [{ id: "a", fingerprint: "print-a" }],
      spoken: true,
    },
  ]);
  expect(store.selected.value?.id).toBe("b");
});

test("[TLK-8.c] [SEC-4.b] a draft that opened or changed after the first word is not approved", () => {
  const { panel, store, words, order } = rig(first);
  const before = words();
  panel.say(aDraft("a", { fingerprint: "other" }));
  order("approve", before);
  expect(panel.sent).toEqual([{ type: "decision", action: "pass", why: "changed" }]);
  const empty = rig();
  const early = empty.words();
  empty.panel.say(first);
  expect(empty.store.selected.value?.id).toBe("a");
  empty.order("approve", early);
  expect(empty.panel.sent).toEqual([{ type: "decision", action: "pass", why: "not-shown" }]);
  expect(store.drafts.value).toHaveLength(1);
});

test("[TLK-8.c] a draft that is being edited, and one behind the settings, are left alone", () => {
  const { panel, store, order } = rig(first);
  store.editingId.value = "a";
  order("approve");
  store.editingId.value = undefined;
  store.screen.value = "settings";
  order("dismiss");
  expect(panel.sent).toMatchObject([
    { action: "pass", why: "not-ready" },
    { action: "pass", why: "not-shown" },
  ]);
});

test("[TLK-8.a] dismiss, next and previous act like the buttons", () => {
  const { panel, store, order } = rig(first, second);
  order("next");
  expect(store.selected.value?.id).toBe("b");
  order("next");
  expect(store.selected.value?.id).toBe("a");
  order("previous");
  expect(store.selected.value?.id).toBe("b");
  order("dismiss");
  expect(panel.sent).toEqual([{ type: "decision", action: "dismiss", draftIds: ["b"], spoken: true }]);
});

test("[TLK-8.a] [SEC-4.a] approve all leaves out a first issue whose exact text was never shown", () => {
  const { panel, order } = rig(first, second, aDraft("c", { firstHere: true }));
  order("approve-all");
  expect(panel.sent).toMatchObject([{ action: "approve", drafts: [{ id: "a" }, { id: "b" }], spoken: true }]);
});
