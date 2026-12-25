/** Reads what a real AI made of a remark from the panel, as a person would, and judges it against what was expected. */
// biome-ignore-all lint/performance/useDomNodeTextContent: only innerText is what a person sees, line by line

const THINKING = "thinking";
const PATIENCE_MS = 150_000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One look at the panel, so that no two parts of it are from different moments. */
const look = (panel) =>
  panel.evaluate(() => {
    const text = (one) => one.innerText.replaceAll(/\s*\n\s*/g, "\n").trim();
    const all = (selector) => [...document.querySelectorAll(selector)].map(text);
    return {
      state: document.querySelector("header")?.innerText ?? "",
      answers: all(".answer"),
      cards: all("article"),
      waiting: all(".waiting li"),
      retry: [...document.querySelectorAll("button")].some((one) => one.innerText === "Try again"),
    };
  });

const isDraft = (card) => /\bdraft \d+ of \d+/i.test(card);

/** Waits until the AI is done with the remark. Gives the times and all that is on the desk. */
export async function outcomeOf(panel, before) {
  const from = performance.now();
  const times = {};
  const since = () => Math.round(performance.now() - from);
  while (since() < PATIENCE_MS) {
    const now = await look(panel);
    if (now.answers.length > before.answers.length || now.cards.length > 0) times.first ??= since();
    if (now.cards.some(isDraft)) times.draft ??= since();
    const isDone = now.cards.length + now.waiting.length > 0 || now.answers.length > before.answers.length;
    if (isDone && !now.state.includes(THINKING)) return { ...now, times: { ...times, end: since() } };
    await pause(40);
  }
  return { ...(await look(panel)), times: { ...times, end: since() } };
}

export const present = look;

async function press(panel, name) {
  const button = panel.getByRole("button", { name, exact: true }).first();
  if (!(await button.isVisible())) return false;
  await button.click();
  return true;
}

/** Reads every draft on the desk, one after the other, and takes each away the way `settle` says. */
export async function takeDrafts(panel, settle) {
  const drafts = [];
  for (let round = 0; round < 10; round += 1) {
    const { cards, waiting } = await look(panel);
    const card = cards.find(isDraft);
    if (card) {
      drafts.push(factsOf(card));
      await settle(panel, drafts.length);
      await panel
        .waitForFunction((old) => document.querySelector("article")?.innerText !== old, cards[0], {
          timeout: 10_000,
        })
        .catch(() => {});
      await pause(200);
    } else if (waiting.length > 0) {
      if (!((await press(panel, "Open it")) || (await press(panel, "One by one")))) break;
      await pause(100);
    } else break;
  }
  return drafts;
}

/** The card's words by their headings. */
function factsOf(card) {
  const lines = card.split("\n");
  const [kind = ""] = lines;
  const after = (name) => {
    const at = lines.findIndex((line) => line.toLowerCase() === name);
    return at < 0 ? "" : (lines[at + 1] ?? "");
  };
  const title = lines.find((line, index) => index > 0 && !/^draft \d+ of \d+$/i.test(line)) ?? "";
  return {
    kind: kind.toLowerCase(),
    title,
    happened: after("happened"),
    expected: after("expected"),
    path: after("path"),
  };
}

export const questionIn = ({ cards }) => cards.find((card) => /^one question/i.test(card))?.split("\n")[1];

const textOf = ({ title, happened, expected }) => `${title}\n${happened}\n${expected}`;

/** Gives what is missing, in words. Nothing is a good draft. */
export function judge(drafts, { kinds, holds, count = 1 }, question) {
  const all = drafts.map(textOf).join("\n");
  const problems = [];
  if (question) problems.push(`asked: ${question}`);
  if (drafts.length !== count) problems.push(`${drafts.length} drafts instead of ${count}`);
  for (const { kind } of drafts)
    if (!kinds.includes(kind)) problems.push(`${kind} instead of ${kinds.join(" or ")}`);
  for (const pattern of holds) if (!pattern.test(all)) problems.push(`does not name ${pattern}`);
  return problems;
}
