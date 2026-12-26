/** A page of an allowed site that was opened by itself, as a public link from a message is. */
import { expect, test } from "./kit/test.js";

test("[SEC-1.d] one press allows it, and a remark about it becomes a draft", async ({ desk }) => {
  const tester = await desk.start("orders.html");
  await tester.say("One");
  await expect(tester.card("Seen: One")).toBeVisible();
  for (const text of ["Two", "Three"]) await tester.newRemark(text);
  const link = await tester.app.context().newPage();
  await link.goto(`${desk.demo.shop}/new-order.html`);
  await link.bringToFront();
  const allow = tester.button("Allow this page");
  await expect(allow).toBeInViewport({ ratio: 1 });
  await expect(tester.button("Point")).toBeDisabled();
  await allow.click();
  await expect(allow).toBeHidden();
  await expect(tester.button("Point")).toBeEnabled();
  await tester.newRemark("The offer page has no price");
  const card = desk.home.noted("prompt").at(-1)?.text.split("\nRemark ").at(-1);
  expect(card).toContain("new-order.html");
});
