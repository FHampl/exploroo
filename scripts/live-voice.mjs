/** Speaks to the panel from a recording, for `pnpm live <ai> --voice`, and judges what a spoken remark needs beyond a typed one. */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

/** The pause is where the second thing is clicked, as a person does it while going on. */
const TWO = "This total is wrong. [[slnc 2500]] And also this label is cut off.";

/** What is played for a fault: a clip of the speech tests, or a recording made now, into a file and without a sound. */
export function recordingFor(id, folder) {
  if (id !== "two-in-one") return "total-american";
  const file = join(folder, "two.wav");
  const format = ["--file-format=WAVE", "--data-format=LEI16@16000"];
  execFileSync("/usr/bin/say", ["-v", "Samantha", ...format, "-o", file, TWO]);
  return file;
}

const heard = (tester, words) => tester.panel.getByText(words).first().waitFor({ timeout: 30_000 });

/** Holds the button, and clicks each thing while the recording speaks of it. */
export async function speak(tester, id) {
  await tester.button("Start listening").hover();
  await tester.panel.mouse.down();
  await heard(tester, /go ahead|hears you|not heard/i);
  await tester.app.locator("#total").click();
  if (id === "two-in-one") {
    await heard(tester, /wrong/i);
    await tester.app.locator("#instructions-label").click();
    await heard(tester, /cut off/i);
  } else await heard(tester, /the quote/i);
  await tester.panel.mouse.up();
}

/** The marks of every draft that waits, as the hub keeps them. */
export function marksOf(home) {
  const [journal] = home.files("data/pending").filter(({ path }) => path.endsWith("journal.jsonl"));
  const drafts = new Map();
  for (const line of (journal?.bytes.toString("utf8") ?? "").split("\n").filter(Boolean)) {
    const { id, value } = JSON.parse(line);
    if (value) drafts.set(id, value.draft);
    else drafts.delete(id);
  }
  return [...drafts.values()].map(({ text, words }) => ({
    title: text.title,
    marks: words.flatMap(({ marks }) => marks.map(({ target }) => target.selector ?? target.name)),
  }));
}

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

/** TLK-2.d and TLK-5.a: a short reply, said aloud, and two problems in one breath kept apart. */
export function judgeVoice({ said = "", isAloud, marked }, count = 1) {
  const problems = [];
  const long = [...sentences.segment(said.trim())].length;
  if (!isAloud) problems.push("the reply was not said aloud");
  if (long > 2) problems.push(`the reply has ${long} sentences`);
  if (count > 1 && marked.some(({ marks }) => marks.length !== 1)) problems.push("a draft has not one mark");
  if (new Set(marked.flatMap(({ marks }) => marks)).size !== count)
    problems.push("the drafts do not have a mark each");
  console.log(`\n   reply: ${long} sentence(s), ${isAloud ? "said aloud" : "silent"}`);
  for (const { title, marks } of marked) console.log(`   marks of "${title}": ${marks.join(", ") || "none"}`);
  return problems;
}
