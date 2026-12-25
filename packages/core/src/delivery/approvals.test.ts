/** Proves that an approval fits one text of one draft, once. */
import { expect, test } from "vitest";
import { Approvals } from "./approvals.js";
import { fingerprintDraft, sealDraft } from "./fingerprint.js";
import { countingClock, plainFingerprint, sampleDraft } from "./testing/sample-draft.js";

const setup = () => new Approvals({ fingerprint: plainFingerprint, clock: countingClock() });
const seal = (draft = sampleDraft()) => sealDraft(draft, plainFingerprint);

test("[SEC-4.b] the fingerprint ignores key order and notices every change a person could see", () => {
  const draft = sampleDraft();
  const print = (changed: typeof draft) => fingerprintDraft(changed, plainFingerprint);
  const reordered = {
    ...draft,
    text: Object.fromEntries(Object.entries(draft.text).reverse()) as typeof draft.text,
  };
  expect(print(reordered)).toBe(print(draft));
  const changes = [
    sampleDraft({}, { title: "Total ignores the delivery fee." }),
    sampleDraft({}, { labels: ["money", "checkout"] }),
    sampleDraft({ words: [{ text: "other", spoken: true, marks: [] }] }),
    sampleDraft({ pictures: [] }),
    sampleDraft({ destination: { id: "other", label: "Tracker" } }),
    sampleDraft({ trouble: [] }),
    sampleDraft({ preview: "x" }),
    sampleDraft({ problem: "x" }),
  ];
  expect(new Set([draft, ...changes].map(print)).size).toBe(changes.length + 1);
});

test("[SEC-4.b] a draft whose text changed after approval is refused, also with its old fingerprint", () => {
  const approvals = setup();
  const draft = seal();
  approvals.grant(draft.id, draft.fingerprint);
  const changed = { ...draft, text: { ...draft.text, title: "Something else" } };
  expect(approvals.take(changed)).toMatchObject({ ok: false });
  expect(approvals.take(draft)).toMatchObject({ ok: false });
});

test("[ISS-5.d] an approval is good for one use, and two clicks make one approval", () => {
  const approvals = setup();
  const draft = seal();
  approvals.grant(draft.id, draft.fingerprint);
  approvals.grant(draft.id, draft.fingerprint);
  expect(approvals.take(draft)).toMatchObject({
    ok: true,
    value: { draftId: "d1", destinationId: "tracker" },
  });
  expect(approvals.take(draft).ok).toBe(false);
});

test("[SEC-4.b] an approval does not fit another draft with the same text", () => {
  const approvals = setup();
  const draft = seal();
  approvals.grant(draft.id, draft.fingerprint);
  expect(approvals.take({ ...draft, id: "d2" }).ok).toBe(false);
});
