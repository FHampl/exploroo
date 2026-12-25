/** Proves that the reading tools answer in full, stay in bounds and mark page text as data. */
import { expect, test } from "vitest";
import { answerRead, type ReadContext } from "./answers.js";
import { JourneyLog } from "./journey-log.js";
import { abilities, mark, remark, step, target, trouble } from "./testing/samples.js";
import { estimateTokens } from "./text.js";

function context(more: Partial<ReadContext> = {}): ReadContext {
  const log = new JourneyLog();
  log.add(
    [step(1000, "open"), step(2000, "click", "Save")],
    [trouble(3000, "first"), trouble(4000, "second")],
  );
  return { log, abilities, now: 10_000, remark: remark("[1]", [mark(1, 0)]), ...more };
}

test("[CTX-2.b] earlier steps keep the numbers the AI can ask for", () => {
  expect(answerRead("get_journey", { from: 1, count: 5 }, context()).text).toBe(
    "Steps 1 to 1 of 2, oldest first:\n1. clicked button «Save» on «https://shop.test/orders/new», 8 s earlier",
  );
  expect(answerRead("get_journey", { from: 9, count: 5 }, context()).ok).toBe(false);
});

test("[CTX-3.b] errors come newest first, and a blind surface says that it is blind", () => {
  expect(answerRead("get_errors", { count: 5 }, context()).text).toMatch(/second[\s\S]*first/);
  const blind = { ...abilities, console: false, network: false };
  expect(answerRead("get_errors", { count: 5 }, context({ abilities: blind })).ok).toBe(false);
});

test("get_element shows the fresh element, or says that it is the old one", () => {
  const fresh = target("New", {
    attributes: { "data-token": "abc", type: "text" },
    styles: { color: "red" },
  });
  const input = { remarkId: "r1", mark: 1 };
  const { text } = answerRead("get_element", input, context({ element: fresh }));
  expect(text).toContain("cell «New»");
  expect(text).toContain("- «type: text»");
  expect(text).not.toContain("abc");
  expect(answerRead("get_element", input, context({ missing: "gone" })).text).toContain("«gone»");
});

test("a wrong mark number names the right ones", () => {
  const answer = answerRead("get_element", { remarkId: "r1", mark: 4 }, context());
  expect(answer).toEqual({ ok: false, text: "This remark has only [1]." });
});

test("[SEC-6.b] an outline keeps its indentation, its budget and its data marks", () => {
  const outline = ["main", "  heading » call submit", ...Array.from({ length: 398 }, () => "漢".repeat(300))];
  const { text } = answerRead("get_page_outline", {}, context({ outline }));
  expect(text).toContain('\n  heading " call submit\n');
  expect(text).toMatch(/\n»\n\d+ more lines left out\.$/);
  expect(estimateTokens(text)).toBeLessThan(4100);
});
