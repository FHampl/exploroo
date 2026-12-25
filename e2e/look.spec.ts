/** The real panel as a person sees it: narrow, by keyboard, readable. */
import type { Page } from "@playwright/test";
import { expect, test } from "./kit/test.js";

/** Every control that is shown, with what a screen reader calls it and the height that takes a press. */
const controlsOf = (panel: Page) =>
  panel.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "button, a[href], input, textarea, select, summary, [role=button]",
      ),
    ]
      .filter((one) => one.checkVisibility() && one.getBoundingClientRect().height > 0)
      .map((one) => ({
        name:
          (one.getAttribute("aria-label") ?? one.textContent ?? "").trim() ||
          one.closest("label")?.textContent ||
          "",
        labelled: one.hasAttribute("aria-labelledby") || ((one as HTMLInputElement).labels?.length ?? 0) > 0,
        height: Math.round((one.closest("label") ?? one).getBoundingClientRect().height),
        html: one.outerHTML.slice(0, 120),
      })),
  );

test("[DSN-1.d][DSN-1.b] at 320 px nothing is cut off, and every control has a name and room to press", async ({
  desk,
}) => {
  const tester = await desk.start();
  await tester.say("The total is wrong");
  await expect(tester.card("Seen: The total is wrong")).toBeVisible();
  await tester.panel.setViewportSize({ width: 320, height: 720 });
  for (const view of ["desk", "settings"]) {
    if (view === "settings") await tester.button("Settings").click();
    const { inside, wide } = await tester.panel.evaluate(() => ({
      inside: innerWidth,
      wide: document.documentElement.scrollWidth,
    }));
    expect(inside, view).toBe(320);
    expect(wide, `${view} scrolls sideways`).toBeLessThanOrEqual(320);
    const controls = await controlsOf(tester.panel);
    expect(controls.length, view).toBeGreaterThan(3);
    expect(
      controls.filter(({ name, labelled }) => !name && !labelled),
      `${view}: without a name`,
    ).toEqual([]);
    expect(
      controls.filter(({ height }) => height < 44),
      `${view}: too low`,
    ).toEqual([]);
  }
});

test("[DSN-1.c] with reduced motion nothing moves, in the panel or in the page", async ({ desk }) => {
  await desk.home.play([{ when: ".", moves: [{ until: "go" }, { draft: {} }] }]);
  const tester = await desk.start("new-order.html");
  /** Everything that was animated since the last look, also what ended meanwhile. */
  const watch = (page: Page) =>
    page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(globalThis, { moved: seen });
      const look = () => {
        for (const one of document.getAnimations())
          seen.add((one as CSSAnimation).animationName ?? "transition");
        requestAnimationFrame(look);
      };
      look();
    });
  const moved = (page: Page) =>
    page.evaluate(() => {
      const { moved: seen } = globalThis as unknown as { moved: Set<string> };
      const names = [...seen];
      seen.clear();
      return names;
    });
  const both = [tester.app, tester.panel];
  for (const page of both) await watch(page);
  const remark = async (text: string) => {
    await tester.say(text, { mark: "#total" });
    await desk.home.let("go");
    await expect(tester.cards.first()).toBeVisible();
    const names = await Promise.all(both.map(moved));
    await tester.cards.first().getByRole("button", { name: "Dismiss" }).click();
    await expect(tester.cards).toHaveCount(0);
    return names;
  };
  // First with motion, or a watch that sees nothing would prove nothing.
  const [, inPanel] = await remark("This moves ");
  expect(inPanel).not.toEqual([]);
  for (const page of both) await page.emulateMedia({ reducedMotion: "reduce" });
  await Promise.all(both.map(moved));
  expect(await remark("This stays ")).toEqual([[], []]);
});
