/** Proves that issues land in the person's files, whole, in the right folder and never over something else. */
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { findLink } from "./find-link.js";
import { createReport, deliverToFile, placedPicture } from "./index.js";

const posix = process.platform !== "win32";
let folder: string;
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-dest-")));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const picture = (name: string, text = name) => ({
  path: `pictures/${name}`,
  picture: { format: "image/png" as const, data: Buffer.from(text).toString("base64"), width: 1, height: 1 },
});

test("[CHO-2.a] an issue is added to the file, its pictures go beside it, and what was there stays", async () => {
  await writeFile(join(folder, "issues.md"), "# Mine\n");
  const path = "issues.md";
  const outcome = await deliverToFile({ path, folder, text: "## One\n", pictures: [picture("one.png")] });
  await deliverToFile({ path, folder, text: "## Two" });
  expect(outcome).toMatchObject({ status: "done", link: join(folder, "issues.md") });
  expect(await readFile(join(folder, "issues.md"), "utf8")).toBe("# Mine\n\n## One\n\n## Two\n");
  expect(await readFile(join(folder, "pictures", "one.png"), "utf8")).toBe("one.png");
});

test("a refused write says so and leaves nothing behind", async () => {
  await mkdir(join(folder, "taken.md"));
  const pictures = [picture("one.png")];
  expect(await deliverToFile({ path: "taken.md", folder, text: "x", pictures })).toMatchObject({
    status: "refused",
  });
  expect(await readdir(join(folder, "pictures"))).toEqual([]);
  expect(await deliverToFile({ path: "../out.md", folder, text: "x" })).toMatchObject({ status: "refused" });
  const bad = [picture("../../one.png")];
  expect(await deliverToFile({ path: "a.md", folder, text: "x", pictures: bad })).toMatchObject({
    status: "refused",
  });
  expect(await readdir(folder)).not.toContain("a.md");
});

test("a picture is never written over another one, and one left by a cut-off attempt is fine", async () => {
  const deliver = (text: string) =>
    deliverToFile({ path: "a.md", folder, text, pictures: [picture("one.png", text)] });
  expect((await deliver("first")).status).toBe("done");
  expect((await deliver("second")).status).toBe("refused");
  expect((await deliver("first")).status).toBe("done");
  expect(await readFile(join(folder, "pictures", "one.png"), "utf8")).toBe("first");
});

test.runIf(posix)("a link in the project cannot send the issue somewhere else", async () => {
  await mkdir(join(folder, "repo"));
  await writeFile(join(folder, "profile"), "keep");
  await symlink(join(folder, "profile"), join(folder, "repo", "issues.md"));
  await symlink(folder, join(folder, "repo", "docs"));
  for (const path of ["issues.md", "docs/profile", join(folder, "repo", "issues.md")]) {
    const outcome = await deliverToFile({ path, folder: join(folder, "repo"), text: "x" });
    expect(outcome.status).toBe("refused");
  }
  expect(await readFile(join(folder, "profile"), "utf8")).toBe("keep");
});

test("[CHO-2.a] a session keeps one complete report, and an older one is not replaced", async () => {
  const request = { into: "reports", folder, name: "2026-12-24" };
  const first = createReport(request);
  await first.write("one", [picture("a.png")]);
  await first.write("one\ntwo", [picture("a.png"), picture("b.png")]);
  expect(await createReport(request).write("other")).toMatchObject({
    link: join(folder, "reports", "2026-12-24-2.md"),
  });
  expect(await readFile(join(folder, "reports", "2026-12-24.md"), "utf8")).toBe("one\ntwo\n");
  expect(await readdir(join(folder, "reports", "pictures"))).toEqual(["a.png", "b.png"]);
  expect(await createReport({ ...request, name: "../x" }).write("x")).toMatchObject({ status: "refused" });
});

test.each([
  [{ url: "https://t.example/1" }, [], "https://t.example/1"],
  [
    undefined,
    ['{"data":{"html_url":"https://t.example/2","avatar":"https://t.example/me"}}'],
    "https://t.example/2",
  ],
  [undefined, ["Logged (https://t.example/3)."], "https://t.example/3"],
  [undefined, ["Page http://localhost/a, issue https://t.example/4"], "https://t.example/4"],
  [{ url: "javascript:alert(1)" }, ["ABC-5"], undefined],
  [{ url: "https://user:pass@t.example/" }, [], undefined],
])("the link in %j %j is %s", (structured, texts, link) => {
  expect(findLink(structured, texts, { body: "seen on http://localhost/a" })).toBe(link);
});

test("[CTX-3.e] a picture beside the file is read back, and no path leads out of its folder", async () => {
  await deliverToFile({ path: "issues.md", folder, text: "## One", pictures: [picture("one.png")] });
  const file = join(folder, "issues.md");
  const data = Buffer.from("one.png").toString("base64");
  expect(await placedPicture(file, "pictures/one.png")).toEqual({ format: "image/png", data });
  expect(await placedPicture(file, "pictures/two.png")).toBeUndefined();
  await expect(placedPicture(file, "../outside.png")).rejects.toThrow();
});

test("[ISS-7.b] a changed issue takes the place of its old text, and everything around it stays", async () => {
  const path = "issues.md";
  const add = (text: string) => deliverToFile({ path, folder, text });
  await writeFile(join(folder, path), "# Mine\n");
  await add("## One\n\nold\n");
  await add("## Two\n");
  const change = (replaces: string, text: string) => deliverToFile({ path, folder, text, replaces });
  // A `$` in the text is only a dollar sign.
  expect(await change("## One\n\nold\n", "## One\n\ncosts $& now\n")).toMatchObject({ status: "done" });
  expect(await readFile(join(folder, path), "utf8")).toBe("# Mine\n\n## One\n\ncosts $& now\n\n## Two\n");
});

test("[ISS-7.e] an issue that somebody changed, doubled or took out of the file is left alone", async () => {
  const path = "issues.md";
  const change = () => deliverToFile({ path, folder, text: "## New", replaces: "## One\n" });
  for (const text of ["## Another\n", "## One\n\n## One\n"]) {
    await writeFile(join(folder, path), text);
    expect(await change()).toMatchObject({
      status: "refused",
      problem: expect.stringContaining("nothing was written"),
    });
    expect(await readFile(join(folder, path), "utf8")).toBe(text);
  }
  await rm(join(folder, path));
  expect(await change()).toMatchObject({ status: "refused" });
  expect(await readdir(folder)).toEqual([]);
});
