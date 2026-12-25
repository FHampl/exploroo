/** Asking for a change of a draft that waits: the draft changes, and no second one appears (ISS-5.a). */
import { expect, test } from "vitest";
import type { Script } from "./testing/fake-ai.js";
import { Rig } from "./testing/rig.js";

/** Hands in the draft again with one field changed, as an AI does that follows what the first answer says. */
const changes = (replaces: string, field: Record<string, unknown>): Script =>
  async function* change({ prompt, tools }) {
    const { remarkId } = prompt;
    const whole = { remarkId, replaces, kind: "bug", title: "As I remember it", happened: "From memory." };
    const first = await tools.call("submit_issue_draft", { ...whole, ...field });
    const read = /«(\{.*\})»/.exec(first.text)?.[1];
    if (!first.ok && read)
      await tools.call("submit_issue_draft", { ...JSON.parse(read), remarkId, replaces, ...field });
    yield { type: "text", text: "It is urgent now." };
  };

test("[ISS-5.a] a spoken wish to change a waiting draft changes that draft, also when no draft was chosen", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the total is wrong");
  await rig.type("the button is cut off");
  const [first, second] = rig.desk;
  if (!first || !second) throw new Error("no drafts");
  rig.ai.next = [changes(first.id, { priority: "urgent" })];
  await rig.type("make the first one P1");
  expect(rig.desk).toHaveLength(2);
  expect(rig.desk.find(({ id }) => id === first.id)?.text.priority).toBe("urgent");
  expect(rig.desk.find(({ id }) => id === second.id)?.text).toEqual(second.text);
});

test("[ISS-5.a] what the person edited by hand is not lost when the AI changes the draft later", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  const text = { ...draft.text, title: "The total leaves out the delivery", happened: "My own words." };
  await rig.decide({ action: "edit", draftId: draft.id, text });
  rig.ai.next = [changes(draft.id, { priority: "urgent" })];
  await rig.type("make it P1");
  expect(rig.desk).toHaveLength(1);
  expect(rig.desk[0]?.text).toEqual({ ...text, priority: "urgent" });
});
