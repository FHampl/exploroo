/** Finds what a person wrote down about a tracker, and nothing else: no other notes, and no file behind a link. */
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { namesOf, notesAbout } from "./notes.js";

let root = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "ex-notes-")));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function put(path: string, text: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
}
const find = (folders: string[] = []) =>
  notesAbout({
    server: "claude.ai Shipyard",
    tool: "createShipyardIssue",
    folders,
    env: { CLAUDE_CONFIG_DIR: join(root, "home") },
  });

test("[CHO-2.h] a tracker is known by the words of its connector and its tool", () => {
  expect(namesOf("claude.ai Shipyard", "createHarborIssue")).toEqual(["shipyard", "harbor"]);
  expect(namesOf("tracker", "create_issue")).toEqual([]);
});

test("[CHO-2.h] it reads the notes of every project, skills and memory included, the named folder first", async () => {
  const [orders, billing] = [join(root, "orders"), join(root, "billing")];
  await put("home/.claude.json", JSON.stringify({ projects: { [orders]: {}, [billing]: {} } }));
  await put("home/CLAUDE.md", "Be brief.");
  await put("orders/CLAUDE.md", "Shipyard issues need the field Service area.");
  await put("billing/.claude/skills/log-bug/SKILL.md", "A bug goes to Shipyard, project BIL.");
  await put(
    `home/projects/${orders.replace(/[^A-Za-z0-9]/g, "-")}/memory/a.md`,
    "Shipyard tickets: priority high.",
  );
  await put("billing/AGENTS.md", "Issues are fun. The harbor has a project.");
  const notes = await find([billing]);
  expect(notes[0]).toEqual({ from: "billing, skill log-bug", text: "A bug goes to Shipyard, project BIL." });
  expect(notes.map(({ from }) => from).sort()).toEqual([
    "billing, skill log-bug",
    "memory of orders, a.md",
    "orders, CLAUDE.md",
  ]);
});

test.runIf(process.platform !== "win32")(
  "[SEC-3.a] a note that is a link out of its folder is not read",
  async () => {
    await put("secret.txt", "Shipyard issue key: hunter2");
    await mkdir(join(root, "cloned"));
    await symlink(join(root, "secret.txt"), join(root, "cloned", "CLAUDE.md"));
    expect(await find([join(root, "cloned")])).toEqual([]);
  },
);

test("[CHO-2.h] a long file gives only its parts about the tracker, and all parts together stay small", async () => {
  const other = "Something else entirely.\n".repeat(200);
  await put(
    "orders/CLAUDE.md",
    `${other}\n\n# Issues\nShipyard project ORD.\n\n${"# More\n\n".concat(other)}`,
  );
  await put("big/CLAUDE.md", `# Shipyard issue\n${"word ".repeat(550)}\n\n`.repeat(30));
  const notes = await find([join(root, "orders")]);
  expect(notes[0]?.text).toContain("Shipyard project ORD.");
  expect(notes[0]?.text.length).toBeLessThan(3001);
  const big = await find([join(root, "big")]);
  expect(big.length).toBeGreaterThan(3);
  expect(big.reduce((sum, { text }) => sum + text.length, 0)).toBeLessThan(24_000);
});
