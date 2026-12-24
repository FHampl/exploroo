/** A page full of fresh secrets: none of them may leave it, and every one of them is painted over. */
// biome-ignore-all lint/suspicious/noConsole: the page's console is what is tested

import { randomBytes, randomInt } from "node:crypto";
import { expect, middleOf, POINTING, RUNNING, SITE, type Tab, test } from "./open.js";

const letters = (length: number) =>
  `${randomBytes(length * 2)
    .toString("base64url")
    .replace(/[-_]/g, "")
    .slice(0, length - 2)}a7`;
const digits = (length: number) => Array.from({ length }, () => randomInt(1, 10)).join("");

/** Sixteen digits with a right check digit, in groups of four. */
function card(): string {
  const body = `4${digits(14)}`;
  const sum = Array.from(body, Number)
    .reverse()
    .reduce((total, digit, index) => {
      const value = index % 2 === 0 ? digit * 2 : digit;
      return total + (value > 9 ? value - 9 : value);
    }, 0);
  return `${body}${(10 - (sum % 10)) % 10}`.replace(/(.{4})(?=.)/g, "$1 ");
}

const makeSecrets = () => ({
  password: letters(14),
  shown: letters(14),
  card: card(),
  cvc: digits(3),
  otp: digits(6),
  apiKey: letters(24),
  plain: `Nick${letters(8)}`,
  area: `area${letters(9)}`,
  edit: `edit${letters(9)}`,
  jwt: `eyJ${letters(20)}.${letters(30)}.${letters(30)}`,
  live: `sk_live_${letters(24)}`,
  cardText: card(),
  labelled: letters(10),
  split: digits(6),
  attr: letters(32),
  idToken: letters(28),
  query: letters(16),
  closed: digits(4),
  bearer: letters(30),
  own: `ACME-${letters(5)}`,
});
type Secrets = ReturnType<typeof makeSecrets>;

const give = (secrets: Secrets) => ({
  before: (page: Tab["page"]) =>
    page.addInitScript((given) => Object.assign(window, { secrets: given }), secrets),
});

const EVERYTHING = "main :is(h1,label,input,textarea,p,span,b,button,a,s-box)";

function leaked(secrets: Secrets, said: unknown): string[] {
  const text = JSON.stringify(said).replace(/\s/g, "");
  // Three digits can stand anywhere in a time or a position, so they are looked for as a whole word.
  return Object.entries(secrets)
    .filter(([, secret]) => {
      const bare = secret.replace(/\s/g, "");
      return bare.length > 4
        ? text.includes(bare)
        : new RegExp(`(?<![\\d.])${bare}(?![\\d.])(?!,"|})`).test(text);
    })
    .map(([name]) => name);
}

test("[SEC-5.a] [CTX-2.d] no secret is in anything the page layer says", async ({ open }) => {
  const secrets = makeSecrets();
  const state = { ...POINTING, mask: ["ACME-*"] };
  const tab = await open("secrets.html", { state, ...give(secrets) });
  await tab.page.evaluate(() => (window as unknown as { showPassword(): void }).showPassword());
  const labels: unknown[] = [];
  let marked = 0;
  for (const target of await tab.page.locator(EVERYTHING).all()) {
    const { x, y } = await middleOf(target);
    await tab.page.mouse.move(x, y);
    labels.push((await tab.look())?.label);
    await tab.page.mouse.click(x, y);
    marked += 1;
    if (marked % 20 === 0) labels.push(await details(tab));
  }
  labels.push(await details(tab));
  await tab.change({ pointing: false, talking: true });
  await tab.at("jwt").hover();
  for (const name of ["pw", "plain"] as const) {
    await tab.at(name).focus();
    await tab.page.keyboard.type(`${secrets.password}${secrets.plain}`);
  }
  await tab.at("live").click();
  await tab.page.evaluate((given) => console.error("sign-in failed", given), `token=${secrets.apiKey}`);
  await expect.poll(async () => (await tab.steps()).length).toBeGreaterThanOrEqual(4);
  const outline = await tab.ask({ type: "outline" });
  expect(marked).toBeGreaterThan(28);
  expect(outline).toContainEqual(expect.stringContaining("Reset link"));
  expect(leaked(secrets, [await tab.heard(), labels, outline])).toEqual([]);
});

/** Asks for everything about each mark, then makes room for more. */
async function details(tab: Tab): Promise<unknown[]> {
  const count = (await tab.marks()).length;
  const all: unknown[] = [];
  for (let number = 1; number <= count; number += 1) all.push(await tab.ask({ type: "element", number }));
  return all;
}

const FIELDS = ["pw", "shown", "card", "cvc", "otp", "key"];
const TEXTS = ["jwt", "live", "cardtext", "labelled", "splitvalue", "own"];

test("[SEC-5.b] secret fields and secret texts are all among the areas to paint", async ({ open }) => {
  const state = { ...RUNNING, mask: ["acme-*"] };
  const tab = await open("secrets.html", { state, ...give(makeSecrets()) });
  await expect.poll(() => tab.look()).toBeTruthy();
  await tab.page.evaluate(() => (window as unknown as { showPassword(): void }).showPassword());
  const areas = (await tab.areas())?.secrets ?? [];
  for (const name of [...FIELDS, ...TEXTS]) {
    const { x, y } = await middleOf(tab.at(name));
    const box = await tab.at(name).boundingBox();
    // A line of text is as wide as the page, so its first words stand for it.
    const at = FIELDS.includes(name) ? { x, y } : { x: (box?.x ?? 0) + 20, y };
    const isCovered = areas.some(
      (area) => at.x > area.x && at.x < area.x + area.width && at.y > area.y && at.y < area.y + area.height,
    );
    expect(isCovered, name).toBe(true);
  }
  // Two more lie in a closed shadow root.
  expect(areas.length).toBeGreaterThanOrEqual(FIELDS.length + TEXTS.length + 2);
  const { x, y } = await middleOf(tab.at("plain"));
  expect(
    areas.some((area) => x > area.x && x < area.x + area.width && y > area.y && y < area.y + area.height),
  ).toBe(false);
});

test("[SEC-5.a] values are read only where that is switched on, and secret fields never", async ({
  open,
}) => {
  const secrets = makeSecrets();
  const tab = await open("secrets.html", {
    state: { ...POINTING, readValues: [SITE] },
    ...give({ ...secrets, plain: "Ada" }),
  });
  for (const name of ["plain", "pw", "card", "shown", "otp"]) await tab.clickOn(name);
  await expect.poll(async () => (await tab.said("mark")).length).toBe(5);
  const [plain, ...others] = await tab.said("mark");
  expect(plain?.target.state).toContain("value Ada");
  for (const { target } of others) expect(target.state).toContain("secret field, not read");
  expect(leaked(secrets, others)).toEqual([]);
});

test("[SEC-5.b] the page is measured twice, and a change in between shows", async ({ open }) => {
  const tab = await open("secrets.html", { state: RUNNING, ...give(makeSecrets()) });
  await expect.poll(() => tab.look()).toBeTruthy();
  const first = await tab.measure();
  expect((await tab.measure())?.secrets).toEqual(first?.secrets);
  await tab.page.evaluate(() => document.querySelector("h1")?.remove());
  expect((await tab.measure())?.secrets).not.toEqual(first?.secrets);
});
