/** `pnpm check`: every gate that must be green before a commit, run side by side. */
import { spawn } from "node:child_process";

const GATES = {
  lint: ["biome", "check", "."],
  types: ["tsc", "-b"],
  standards: ["node", "scripts/standards.mjs"],
  tests: ["vitest", "run"],
};

function run(name, [command, ...args]) {
  return new Promise((resolve) => {
    const child = spawn("pnpm", ["exec", command, ...args], { shell: process.platform === "win32" });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ name, code, output }));
  });
}

const results = await Promise.all(Object.entries(GATES).map(([name, command]) => run(name, command)));
for (const { name, code, output } of results) {
  console.log(`${code === 0 ? "ok    " : "FAILED"} ${name}`);
  if (code !== 0) console.log(output);
}
process.exit(results.some(({ code }) => code !== 0) ? 1 : 0);
