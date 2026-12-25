/** Proves the commands a person types, run as real programs in a throwaway home. */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NATIVE_HOST } from "@exploroo/protocol";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type Box, buildPrograms, openBox } from "../runtime/testing/hub-box.js";
import { VERSION } from "./version.js";

let programs: Awaited<ReturnType<typeof buildPrograms>>;
let box: Box;
beforeAll(async () => {
  programs = await buildPrograms();
}, 60_000);
afterAll(() => programs.remove());
beforeEach(async () => {
  box = await openBox(programs.folder);
});
afterEach(() => box.remove());

const profile = () => join(box.home, "profile");
const notes = () => join(profile(), "NativeMessagingHosts");
const everything = async () => (await readdir(box.home, { recursive: true })).sort();

test.skipIf(process.platform === "win32")(
  "SPD-5.a: setup asks first, writes what it showed, and remove takes all of it back",
  async () => {
    await mkdir(profile());
    await writeFile(join(box.home, "settings.json"), '{"ai":"claude"}');
    const asked = await box.command("setup", "--profile", profile());
    expect(asked).toMatchObject({ code: 1, output: expect.stringContaining("Nothing was written.") });
    expect(await everything()).toEqual(["profile", "settings.json"]);
    const done = await box.command("setup", "--yes", "--profile", profile());
    expect(done.code).toBe(0);
    const manifest = await readFile(join(notes(), `${NATIVE_HOST}.json`), "utf8");
    const { path } = JSON.parse(manifest);
    for (const line of [...manifest.trim().split("\n"), path]) expect(done.output).toContain(line);
    expect(await readFile(path, "utf8")).toContain(process.execPath);
    await writeFile(join(notes(), "other.json"), "{}");
    expect((await box.command("setup", "--remove", "--yes", "--profile", profile())).code).toBe(0);
    expect(await readdir(notes())).toEqual(["other.json"]);
    expect((await box.command("setup", "--remove", "--yes")).output).toContain("Your settings stay");
    expect(await readdir(join(box.home, "data"))).toEqual([]);
    expect((await box.command("setup", "--remove")).output).toContain("nothing to remove");
  },
  30_000,
);

test.skipIf(process.platform === "win32")(
  "SPD-5.b: doctor starts the hub through the launcher, and says what to do when Node or the AI is gone",
  async () => {
    await mkdir(profile());
    const ai = { via: "agent", label: "Helper", command: process.execPath };
    await box.settings({ ai: "helper", ais: { helper: ai } });
    await box.command("setup", "--yes", "--profile", profile());
    const good = await box.command("doctor", "--profile", profile());
    expect(good.output).toContain("Exploroo is ready.");
    expect(good.code).toBe(0);
    const launcher = join(box.home, "data", "bin", "exploroo-relay");
    const text = await readFile(launcher, "utf8");
    await writeFile(launcher, text.replace(process.execPath, "/gone/node"));
    await box.settings({ ai: "helper", ais: { helper: { ...ai, command: "/gone/helper" } } });
    const bad = await box.command("doctor", "--profile", profile());
    expect(bad.code).toBe(1);
    expect(bad.output).toMatch(/FIX +Start .*\/gone\/node.*\n +Run exploroo setup again/);
    expect(bad.output).toMatch(/FIX +AI .*Helper is not installed/);
    expect(bad.output).toContain("2 things to fix.");
  },
  40_000,
);

test.skipIf(process.platform === "win32")(
  "SEC-8.a SPD-5.b: doctor reports another extension that may start Exploroo, and setup takes it off",
  async () => {
    await mkdir(profile());
    await box.command("setup", "--yes", "--profile", profile());
    const file = join(notes(), `${NATIVE_HOST}.json`);
    const right = await readFile(file, "utf8");
    const manifest = JSON.parse(right);
    const other = `chrome-extension://${"a".repeat(32)}/`;
    const wrong = { ...manifest, allowed_origins: [...manifest.allowed_origins, other] };
    await writeFile(file, JSON.stringify(wrong));
    const bad = await box.command("doctor", "--profile", profile());
    expect(bad.code).toBe(1);
    expect(bad.output).toMatch(/FIX +.*other extensions.*\n +Run exploroo setup/);
    await box.command("setup", "--yes", "--profile", profile());
    expect(await readFile(file, "utf8")).toBe(right);
    expect((await box.command("doctor", "--profile", profile())).output).not.toContain("other extensions");
  },
  40_000,
);

test("CUS-1.a: settings names the line and the reason, never the value", async () => {
  expect((await box.command("settings")).output).toContain("not there yet");
  await box.settings('{\n  "ai": "codex",\n  "storage": { "capMegabytes": "SECRET" }\n}');
  const wrong = await box.command("settings");
  expect(wrong.code).toBe(1);
  expect(wrong.output).toContain("Line 3. ");
  expect(wrong.output).toContain("storage.capMegabytes");
  expect(wrong.output).not.toContain("SECRET");
  await box.settings('{\n  "ai": "codex"\n  "destination": "report"\n}');
  expect((await box.command("settings")).output).toContain("Line 3. ");
  await box.settings('{\n  "version": 1,\n\n  "ai": "cody"\n}');
  expect((await box.command("settings")).output).toMatch(/Line 4\. .*no AI called cody/);
  await box.settings({ ai: "codex" });
  expect(await box.command("settings")).toMatchObject({ code: 0, output: expect.stringContaining("valid") });
}, 20_000);

test("SPD-5.b: a wrong command or name says what there is", async () => {
  expect((await box.command("version")).output.trim()).toBe(VERSION);
  const { version } = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8"));
  expect(VERSION).toBe(version);
  expect((await box.command("conect")).output).toContain("--help");
  const unknown = await box.command("connect", "nothing");
  expect(unknown).toMatchObject({ code: 1, output: expect.stringContaining("claude, gpt, grok-api") });
  expect((await box.command("voice", "remove")).output).toContain("no voice pack on this disk");
  expect((await box.command("voice")).output).toContain("exploroo voice install");
  await rm(join(box.home, "data"), { recursive: true, force: true });
}, 20_000);
