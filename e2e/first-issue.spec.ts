/** From an installed extension to the first logged issue, the way a person gets there. */
import { FAULTS } from "../packages/testkit/src/index.js";
import { expect, test } from "./kit/test.js";

const total = FAULTS.find(({ id }) => id === "wrong-total");

test.describe("on the first day", () => {
  test.use({ setup: { knowsSite: false } });
  test("[SPD-5.a] a session starts on a site that Exploroo has not seen before", async ({ desk }) => {
    const tester = await desk.start();
    await expect
      .poll(async () => (await desk.home.settings()).sites)
      .toMatchObject([{ origin: desk.demo.shop }]);
    await tester.say("The table looks odd");
    await expect(tester.card("Seen: The table looks odd")).toBeVisible();
  });
});

test("[CHO-2.a][TLK-6.a][ISS-2.a][CTX-3.a] one command, a session, a remark, an approval: the issue is in a file", async ({
  desk,
}) => {
  if (!total) throw new Error("The fault is missing.");
  const { home } = desk;
  await home.play([
    {
      when: "total",
      moves: [
        { say: "They differ by 30.00, which is exactly the delivery line." },
        {
          draft: {
            title: total.title,
            happened: "The total shows 1,284.00.",
            expected: "1,254.00",
            marks: [1, 2],
          },
        },
      ],
    },
  ]);
  const tester = await desk.start(total.page);
  await tester.act(total.before);
  await tester.say(...total.say);
  await expect(tester.panel.getByText("They differ by 30.00").first()).toBeVisible();
  const card = tester.card(total.title);
  await expect(card.getByText("1 picture")).toBeVisible();
  expect(home.issues()).toBe("");
  await tester.approve(total.title);
  await tester.logged(total.title);
  const file = home.issues();
  for (const part of [total.title, "1,284.00", "/new-order.html", "exploroo-pictures/"])
    expect(file).toContain(part);
  expect(home.evidenceBytes()).toBe(0);
});
