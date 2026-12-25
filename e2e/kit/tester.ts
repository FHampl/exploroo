/** What a tester does: starts a session, points, types, talks and decides, through the page and the panel only. */
import { expect, type Locator, type Page } from "@playwright/test";
import type { Act, Said } from "../../packages/testkit/src/index.js";

type Box = { x: number; y: number; width: number; height: number };

export class Tester {
  readonly app: Page;
  readonly panel: Page;

  constructor(app: Page, panel: Page) {
    this.app = app;
    this.panel = panel;
  }

  button(name: string | RegExp): Locator {
    return this.panel.getByRole("button", { name, exact: true });
  }

  get field(): Locator {
    return this.panel.getByRole("textbox", { name: "Type a remark" });
  }

  get cards(): Locator {
    return this.panel.getByRole("article");
  }

  card(title: string | RegExp): Locator {
    return this.cards.filter({ has: this.panel.getByRole("heading", { name: title }) });
  }

  async startSession(): Promise<void> {
    await this.button("Start session").click();
    await expect(this.button("Stop")).toBeVisible();
    // The layer is there when its host stands beside head and body.
    await this.app.waitForFunction(() => document.documentElement.childElementCount > 2);
  }

  async act(acts: readonly Act[]): Promise<void> {
    for (const act of acts) {
      if ("click" in act) await this.app.locator(act.click).click();
      else if ("choose" in act) await this.app.locator(act.choose).selectOption({ label: act.option });
      else await this.app.locator(act.see).waitFor();
    }
  }

  async setPointing(isOn: boolean): Promise<void> {
    const point = this.button("Point");
    if ((await point.getAttribute("aria-pressed")) !== String(isOn)) await point.click();
    await expect(point).toHaveAttribute("aria-pressed", String(isOn));
  }

  /** Clicks the real place on the page. While pointing, the app must not feel it. */
  async pick(selector: string, number: number): Promise<void> {
    const box = await this.app.locator(selector).boundingBox();
    if (!box) throw new Error(`${selector} is not on the page.`);
    await this.app.bringToFront();
    await this.app.mouse.click(box.x + Math.min(box.width / 2, 200), box.y + box.height / 2);
    await expect(
      this.panel.getByRole("button", { name: new RegExp(`^Remove mark ${number}`) }),
    ).toBeVisible();
  }

  /** The talk key in the app, held as a person holds it for one remark. */
  async holdTalkKey(): Promise<void> {
    await this.app.bringToFront();
    await this.app.keyboard.down("Alt");
    await this.app.keyboard.down("KeyT");
  }

  async letGoTalkKey(): Promise<void> {
    await this.app.keyboard.up("KeyT");
    await this.app.keyboard.up("Alt");
  }

  /** Draws a loop around what lies between two boxes. */
  async circle(first: Box, last: Box): Promise<void> {
    const middle = { x: (first.x + last.x + last.width) / 2, y: (first.y + last.y + last.height) / 2 };
    const reach = { x: first.width / 2 + 24, y: (last.y + last.height - first.y) / 2 + 16 };
    const at = (angle: number) =>
      [middle.x + reach.x * Math.cos(angle), middle.y + reach.y * Math.sin(angle)] as const;
    const { mouse } = this.app;
    await mouse.move(...at(-1));
    await mouse.down();
    for (let angle = -1; angle < 5.4; angle += 0.25) await mouse.move(...at(angle));
    await mouse.up();
  }

  async expectMarks(count: number): Promise<void> {
    await expect(this.panel.getByRole("button", { name: /^Remove mark/ })).toHaveCount(count);
  }

  /** Types a remark and points between the words, as a person does. */
  async compose(said: readonly Said[]): Promise<void> {
    let marks = 0;
    // The field puts a space behind each mark by itself.
    const textOf = (words: string) => (marks > 0 ? words.trimStart() : words);
    if (said.some((one) => typeof one !== "string")) await this.setPointing(true);
    for (const one of said) {
      if (typeof one === "string") await this.field.pressSequentially(textOf(one));
      else await this.pick(one.mark, ++marks);
    }
  }

  async say(...said: Said[]): Promise<void> {
    await this.compose(said);
    await this.field.press("Enter");
    await expect(this.field).toHaveValue("");
  }

  /** A remark of its own while a draft is open, which is what a typed remark is unless the person says otherwise. */
  async newRemark(text: string): Promise<void> {
    await this.field.pressSequentially(text);
    // While the panel connects again, a press does nothing and the text stays.
    await expect(this.button("Send")).toBeEnabled();
    await this.field.press("Enter");
    await expect(this.field).toHaveValue("");
    await expect(this.panel.getByRole("list").getByText(`Seen: ${text}`)).toBeVisible();
  }

  async choose(title: string): Promise<void> {
    await this.panel.getByRole("checkbox", { name: new RegExp(title) }).check();
  }

  /** Opens the one draft that waits, when it is not open already. */
  async openOnly(): Promise<void> {
    const open = this.button("Open it");
    await expect(open.or(this.cards).first()).toBeVisible();
    if (await open.isVisible()) await open.click();
  }

  /** Approves the draft that is open. The first to a place shows its exact text before. */
  async approve(title: string | RegExp): Promise<void> {
    await this.card(title).getByRole("button", { name: "Approve", exact: true }).click();
  }

  async logged(title: string): Promise<void> {
    const logged = this.panel.locator("section", {
      has: this.panel.getByRole("heading", { name: "Logged" }),
    });
    await expect(logged.getByText(title)).toBeVisible();
  }
}
