/** The shortest way through the engine: a typed remark becomes a draft, an approval sends it. */
import { expect, test } from "vitest";
import { Rig } from "./testing/rig.js";

test("[SEC-4.a] a typed remark becomes a draft, and only the approval sends it", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the total is wrong");
  expect(rig.log.problems).toEqual([]);
  expect(rig.desk).toHaveLength(1);
  expect(rig.couriers.sent).toBe(0);
  await rig.approve(...rig.desk);
  expect(rig.couriers.calls).toHaveLength(1);
  expect(rig.desk[0]).toMatchObject({ status: "logged", link: "https://tracker.test/issue/1" });
  expect(rig.broken).toEqual([]);
});
