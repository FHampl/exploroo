/** Spoken orders on their way to the panel: a page with sound cannot give one, and nobody else gets it. */
import type { Decision, OrderMessage } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { SpokenOrders } from "./spoken-orders.js";

function rig(tabs: { muted: boolean }[] = [], isShown = true) {
  const shown: string[] = [];
  const sent: Decision[] = [];
  const orders = new SpokenOrders({
    tabs: { query: async () => tabs.map((mutedInfo) => ({ mutedInfo })) } as unknown as typeof chrome.tabs,
    show: ({ order }) => {
      if (isShown) shown.push(order);
      return isShown;
    },
    send: (decision) => void sent.push(decision),
  });
  const say = (order: OrderMessage["order"]) => orders.take({ type: "order", order, saidId: "said-1" });
  return { orders, shown, sent, say };
}

test("[SEC-7.b] while a page plays sound, or just did, nothing it could have said is obeyed", async () => {
  const loud = rig([{ muted: false }]);
  await loud.say("approve");
  await loud.say("dismiss");
  await loud.say("next");
  expect(loud.shown).toEqual(["next"]);
  expect(loud.sent).toMatchObject([{ why: "page-sound" }, { why: "page-sound" }]);
  const past = rig();
  past.orders.silent();
  await past.say("approve-all");
  expect(past.sent).toMatchObject([{ why: "page-sound" }]);
  const muted = rig([{ muted: true }]);
  await muted.say("approve");
  expect(muted.shown).toEqual(["approve"]);
});

test("[TLK-8.d] without a panel beside the session the order is given back", async () => {
  const { say, sent } = rig([], false);
  await say("approve");
  expect(sent).toEqual([{ type: "decision", action: "pass", why: "not-shown" }]);
});
