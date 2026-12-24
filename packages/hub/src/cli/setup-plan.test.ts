/** Proves what setup writes on each system, without writing it. */
import { NATIVE_HOST } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { explorooPaths, type Here } from "../platform/index.js";
import { launcherText, readLauncher } from "./launcher.js";
import { isTemporary, lastingNode } from "./programs.js";
import { planRegistryRemoval, planSetup } from "./setup-plan.js";

const LAUNCH = { node: "/opt/node/bin/node", relay: "/opt/it's here/relay.js" };

function plan(where: Here, installed: string[], profile?: string) {
  const exists = (path: string) => installed.includes(path);
  return planSetup({ where, paths: explorooPaths(where), launch: LAUNCH, exists, profile });
}

test("SPD-5.a: on macOS every installed browser gets the note in its own folder", () => {
  const support = "/Users/t/Library/Application Support";
  const where: Here = { system: "mac", home: "/Users/t", env: {} };
  const { launcher, manifests, registry } = plan(where, [
    `${support}/Google/ChromeForTesting`,
    `${support}/Chromium`,
    "/Applications/Google Chrome.app",
    `${support}/Microsoft Edge`,
  ]);
  expect(launcher.path).toBe(`${support}/Exploroo/bin/exploroo-relay`);
  expect(launcher.text).toBe(`#!/bin/sh\nexec '/opt/node/bin/node' '/opt/it'\\''s here/relay.js' "$@"\n`);
  const folders = ["Google/Chrome", "Microsoft Edge", "Chromium", "Google/ChromeForTesting"];
  expect(manifests.map(({ path }) => path)).toEqual(
    folders.map((folder) => `${support}/${folder}/NativeMessagingHosts/${NATIVE_HOST}.json`),
  );
  expect(registry).toEqual([]);
});

test("SEC-8.a: the note lets only our own extension in", () => {
  const where: Here = { system: "linux", home: "/home/t", env: {} };
  const { launcher, manifests } = plan(where, ["/home/t/.config/chromium"]);
  expect(manifests.map(({ path }) => path)).toEqual([
    `/home/t/.config/chromium/NativeMessagingHosts/${NATIVE_HOST}.json`,
  ]);
  const manifest = JSON.parse(manifests[0]!.text);
  expect(manifest).toMatchObject({ name: NATIVE_HOST, type: "stdio", path: launcher.path });
  for (const origin of manifest.allowed_origins) expect(origin).toMatch(/^chrome-extension:\/\/[a-p]{32}\/$/);
});

test("SPD-5.a: on Windows the registry leads each browser to one file, and remove takes the same keys", () => {
  const env = { LOCALAPPDATA: "C:\\Users\\t\\AppData\\Local", SYSTEMROOT: "C:\\Windows" };
  const where: Here = { system: "windows", home: "C:\\Users\\t", env };
  const { launcher, manifests, registry, browsers } = plan(where, [
    `${env.LOCALAPPDATA}\\Google\\Chrome\\User Data`,
    `${env.LOCALAPPDATA}\\Microsoft\\Edge\\User Data`,
  ]);
  const bin = `${env.LOCALAPPDATA}\\Exploroo\\bin`;
  expect(launcher.path).toBe(`${bin}\\exploroo-relay.bat`);
  expect(manifests.map(({ path }) => path)).toEqual([`${bin}\\${NATIVE_HOST}.json`]);
  const keys = ["Google\\Chrome", "Microsoft\\Edge"].map(
    (name) => `HKCU\\Software\\${name}\\NativeMessagingHosts\\${NATIVE_HOST}`,
  );
  expect(registry).toEqual(
    keys.map((key) => ({
      command: "C:\\Windows\\System32\\reg.exe",
      args: ["add", key, "/ve", "/t", "REG_SZ", "/d", `${bin}\\${NATIVE_HOST}.json`, "/f"],
    })),
  );
  expect(planRegistryRemoval(browsers, where).map(({ args }) => args)).toEqual(
    keys.map((key) => ["delete", key, "/f"]),
  );
});

test("SPD-5.a: with EXPLOROO_HOME set, nothing points outside it", () => {
  for (const system of ["mac", "linux"] as const) {
    const where: Here = { system, home: "/home/t", env: { EXPLOROO_HOME: "/tmp/x" } };
    const { launcher, manifests } = planSetup({
      where,
      paths: explorooPaths(where),
      launch: LAUNCH,
      exists: () => true,
    });
    expect(manifests.length).toBeGreaterThan(3);
    for (const { path } of [launcher, ...manifests]) expect(path.startsWith("/tmp/x/")).toBe(true);
  }
});

test("SPD-5.b: a launcher reads back as it was written, whatever the paths hold", () => {
  for (const system of ["mac", "windows"] as const) {
    const launch = { node: "/a b/no'de", relay: "/50%/$HOME/relay.js", home: "/tmp/`x`" };
    expect(readLauncher(launcherText(launch, system), system)).toEqual(launch);
  }
  expect(readLauncher("echo hello", "mac")).toBeUndefined();
});

test("SPD-5.a: Node from Homebrew is named by the path that survives an update", () => {
  const cellar = "/opt/homebrew/Cellar/node@24/24.18.0/bin/node";
  expect(lastingNode(cellar, () => cellar)).toBe("/opt/homebrew/opt/node@24/bin/node");
  expect(lastingNode(cellar, (path) => path)).toBe(cellar);
  expect(isTemporary("/Users/t/.npm/_npx/1a2b/node_modules/exploroo/dist/relay.js")).toBe(true);
  expect(isTemporary("/opt/homebrew/lib/node_modules/exploroo/dist/relay.js")).toBe(false);
});
