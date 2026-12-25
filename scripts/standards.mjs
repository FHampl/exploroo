/** `pnpm standards [files]`: checks source files against docs/standards.md and prints how to fix each problem. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkFile } from "./standards/check.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = /^(packages|e2e|scripts)\/.*\.(ts|tsx|mjs|css)$/;
const IGNORED = /(^|\/)(dist|node_modules|fixtures)\//;

function sourceFiles() {
  const listed = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
  });
  return listed.split("\n");
}

const asked = process.argv.slice(2).map((path) => relative(root, resolve(path)).replaceAll("\\", "/"));
const files = (asked.length > 0 ? asked : sourceFiles()).filter(
  (path) => SOURCE.test(path) && !IGNORED.test(path) && existsSync(`${root}${path}`),
);
const problems = files.flatMap((path) =>
  checkFile(path, readFileSync(`${root}${path}`, "utf8")).map((problem) => ({ path, ...problem })),
);

for (const { path, line, what, fix } of problems) console.error(`${path}:${line} ${what}\n  Fix: ${fix}`);
console.log(`standards: ${files.length} files, ${problems.length} problems`);
process.exit(problems.length > 0 ? 1 : 0);
