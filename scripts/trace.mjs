/** `pnpm trace`: lists every acceptance criterion with no test, and every live one with no verification record. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");

function criteria() {
  const found = [];
  let requirement = null;
  for (const line of read("docs/requirements.md").split("\n")) {
    const head = /^\*\*([A-Z]{3}-\d+)\./.exec(line);
    if (head) requirement = { id: head[1], live: line.includes("`live`") };
    const item = /^- ([a-z])\. /.exec(line);
    if (requirement && item)
      found.push({ id: `${requirement.id}.${item[1]}`, live: requirement.live || line.includes("`live`") });
  }
  return found;
}

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "packages", "e2e", "scripts"],
  { encoding: "utf8" },
);
const tests = files
  .split("\n")
  .filter((path) => /\.(test|spec)\.tsx?$/.test(path))
  .map(read)
  .join("\n");
// What the record itself lists as open has not been seen, however often its id stands there.
const [verified = "", open = ""] = read("docs/verification.md").split(/^## Open$/m);
const all = criteria();
const untested = all.filter(({ id }) => !tests.includes(id) && !verified.includes(id));
const unseen = all.filter(({ id, live }) => live && (!verified.includes(id) || open.includes(id)));

console.log(
  `${all.length} criteria, ${untested.length} without proof, ${unseen.length} live ones not yet verified`,
);
if (untested.length > 0) console.log(`without proof: ${untested.map(({ id }) => id).join(" ")}`);
if (unseen.length > 0) console.log(`not seen live: ${unseen.map(({ id }) => id).join(" ")}`);
process.exit(process.argv.includes("--strict") && untested.length + unseen.length > 0 ? 1 : 0);
