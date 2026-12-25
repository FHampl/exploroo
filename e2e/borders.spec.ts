/** The hub's borders, on the real relay and hub: whose settings count, which sites, which hosts, which extension. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { callsIn, isLike, ORIGINS, startHttpTracker } from "../packages/testkit/src/index.js";
import { Browser } from "./kit/browser.js";
import { EXTENSION } from "./kit/build.js";
import type { Home, Json } from "./kit/home.js";
import { baseSettings } from "./kit/settings.js";
import { Surface } from "./kit/surface.js";
import { expect, hubTest as test } from "./kit/test.js";

const [SHOP, LEDGER] = ORIGINS;
const EVIL = "http://evil.test";
const view = { width: 1200, height: 800, scale: 1 };
const placeAt = (origin: string, title = "Orders") => ({ origin, address: `${origin}/`, title });

/** A surface that has said hello and started a session on the shop. */
async function openLine(home: Home): Promise<Surface> {
  const line = new Surface(home.folder);
  const abilities = { console: true, network: true, picture: false, outline: false, microphone: false };
  line.send({ type: "hello", version: 1, surface: { kind: "browser", name: "Recorded", abilities } });
  line.send({ type: "session", action: "start", place: placeAt(SHOP), view });
  await expect.poll(() => line.heard.some((one) => isLike(one, { type: "state", state: "on" }))).toBe(true);
  return line;
}

function say(line: Surface, id: string, text: string, place = placeAt(SHOP)): void {
  const at = Date.now();
  line.send({ type: "remark", id, phase: "begin", mode: "text", at, place, view });
  line.send({ type: "remark", id, phase: "end", at: at + 1, text });
}

interface Waiting {
  id: string;
  fingerprint: string;
}
const drafted = (line: Surface, title: string, status = "waiting") =>
  line.heard.findLast((one) => isLike(one, { type: "draft", draft: { text: { title }, status } })) as
    | { draft: Waiting }
    | undefined;

async function approve(line: Surface, title: string): Promise<void> {
  await expect.poll(() => drafted(line, title) !== undefined).toBe(true);
  const { id, fingerprint } = (drafted(line, title) as { draft: Waiting }).draft;
  line.send({ type: "decision", action: "approve", drafts: [{ id, fingerprint }] });
}

test("[CUS-1.b] a project's settings count only when its folder is trusted, and then only narrow", async ({
  home,
}) => {
  const project = join(home.folder, "test", "project");
  await mkdir(join(project, ".exploroo"), { recursive: true });
  const theirs = {
    // Each of these four would widen.
    ai: "second",
    destination: "tracker",
    destinations: { markdown: { approval: false } },
    sites: [{ origin: SHOP }, { origin: EVIL }],
    privacy: { mask: ["Jane Doe"] },
  };
  await writeFile(join(project, ".exploroo", "settings.json"), JSON.stringify(theirs));
  const base = baseSettings(home) as { ais: Json };
  const own = {
    ...base,
    ais: { ...base.ais, robot: { ...home.robot, folder: project } },
    sites: [{ origin: SHOP }, { origin: LEDGER }],
  };
  await home.write(own);
  const line = await openLine(home);
  const sites = () => {
    const state = line.heard.findLast((one) => isLike(one, { type: "state" }));
    return (state as { overview: { sites: string[] } }).overview.sites;
  };
  expect(sites()).toEqual([SHOP, LEDGER]);
  say(line, "before", "Ask Jane Doe before");
  await expect.poll(() => drafted(line, "Seen: Ask Jane Doe before") !== undefined).toBe(true);
  expect((await home.command("doctor")).output).toContain("trustedFolders");

  await home.write({ ...own, trustedFolders: [project] });
  // Narrower: the second site is gone. Not wider: the project's own site is not there.
  await expect.poll(sites).toEqual([SHOP]);
  say(line, "after", "Ask Jane Doe after");
  await expect.poll(() => home.noted("prompt").length).toBe(2);
  const [first, second] = home.noted("prompt").map(({ text }) => text.split("\nThe person: ").at(-1));
  expect(first).toContain("Jane Doe");
  expect(second).not.toContain("Jane Doe");
  await expect
    .poll(
      () => line.heard.filter((one) => isLike(one, { type: "draft", draft: { status: "waiting" } })).length,
    )
    .toBeGreaterThan(1);
  expect(home.issues()).toBe("");
  expect(home.tracked).toEqual([]);
  line.leave();
});

test("[SEC-1.b] steps, errors and remarks from a site outside the session are dropped, though the surface sends them", async ({
  home,
}) => {
  await home.write({ ...baseSettings(home), sites: [{ origin: SHOP }] });
  const line = await openLine(home);
  const place = placeAt(EVIL, "LEAK title");
  const at = Date.now();
  const step = (from: typeof place, name: string) =>
    ({ at, kind: "click", place: from, target: { role: "button", name } }) as const;
  line.send({
    type: "journey",
    steps: [step(place, "LEAK step")],
    trouble: [{ at, kind: "console", message: "LEAK error" }],
  });
  say(line, "evil", "LEAK remark", place);
  line.send({ type: "journey", steps: [step(placeAt(SHOP), "Good step")], trouble: [] });
  say(line, "good", "From the shop");
  await expect.poll(() => drafted(line, "Seen: From the shop") !== undefined).toBe(true);
  expect(home.noted("prompt")).toHaveLength(1);
  expect(home.noted("prompt")[0]?.text).toContain("Good step");
  expect(JSON.stringify(home.noted("prompt"))).not.toContain("LEAK");
  expect(home.files().filter(({ bytes }) => bytes.includes("LEAK"))).toEqual([]);
  line.leave();
});

async function listen(answer: RequestListener): Promise<{ server: Server; port: number }> {
  const server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

test("[SEC-3.a] the hub connects to the chosen destination and to nothing else, also when it is sent elsewhere", async ({
  home,
}) => {
  const log = join(home.folder, "test", "http.jsonl");
  const tracker = await startHttpTracker(log);
  let isElsewhereAsked = false;
  const elsewhere = await listen((_, response) => {
    isElsewhereAsked = true;
    response.end();
  });
  let sentOn = 0;
  // The chosen service. It passes calls on to the tracker, and sends every reading request to another host.
  const chosen = await listen(async (request, response) => {
    if (request.method === "GET") {
      sentOn += 1;
      return void response.writeHead(302, { location: `http://127.0.0.1:${elsewhere.port}/` }).end();
    }
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const { "content-type": type = "", accept = "" } = request.headers;
    const headers = { "content-type": type, accept };
    const answer = await fetch(tracker.url, { method: "POST", headers, body: Buffer.concat(parts) });
    response.writeHead(answer.status, { "content-type": answer.headers.get("content-type") ?? "text/plain" });
    response.end(Buffer.from(await answer.arrayBuffer()));
  });
  const destination = home.tracker({ server: { url: `http://127.0.0.1:${chosen.port}/mcp` } });
  await home.write({
    ...baseSettings(home),
    sites: [{ origin: SHOP }],
    destination: "tracker",
    destinations: { tracker: destination },
  });
  const line = await openLine(home);
  const connected = new Set<string>();
  const look = async () => {
    for (const { pid } of await home.processes())
      for (const [, to = ""] of home.openPorts(pid).matchAll(/->(\S+)/g)) connected.add(to);
  };
  say(line, "one", "The total is wrong");
  await approve(line, "Seen: The total is wrong");
  await expect
    .poll(async () => {
      await look();
      return drafted(line, "Seen: The total is wrong", "logged") !== undefined && sentOn > 0;
    })
    .toBe(true);
  await look();
  expect(callsIn(log)).toHaveLength(1);
  expect([...connected]).toEqual([`127.0.0.1:${chosen.port}`]);
  expect(isElsewhereAsked).toBe(false);
  line.leave();
  for (const { server } of [chosen, elsewhere]) {
    server.closeAllConnections();
    server.close();
  }
  await tracker.close();
});

/** Knocks at the hub's launcher as any extension may try, and tells what the browser or the hub answers. */
const KNOCK = `globalThis.knock = () => new Promise((done) => {
  const port = chrome.runtime.connectNative("com.exploroo.hub");
  port.onMessage.addListener((message) => done("answered " + message.type));
  port.onDisconnect.addListener(() => done(chrome.runtime.lastError?.message ?? "ended"));
  const abilities = { console: false, network: false, picture: false, outline: false, microphone: false };
  port.postMessage({ type: "hello", version: 1, surface: { kind: "browser", name: "Knocks", abilities } });
});`;

async function knocker(home: Home, name: string, key?: string): Promise<string> {
  const folder = join(home.folder, "test", name);
  await mkdir(folder, { recursive: true });
  const manifest = {
    manifest_version: 3,
    name,
    version: "1.0",
    permissions: ["nativeMessaging"],
    background: { service_worker: "worker.js" },
    ...(key ? { key } : {}),
  };
  await writeFile(join(folder, "manifest.json"), JSON.stringify(manifest));
  await writeFile(join(folder, "worker.js"), KNOCK);
  return folder;
}

async function knock(profile: string, extension: string): Promise<string> {
  const browser = await Browser.start(profile, { extension });
  try {
    const [worker] = browser.context.serviceWorkers();
    if (!worker) throw new Error("The extension did not start.");
    return await worker.evaluate(() => (globalThis as unknown as { knock(): Promise<string> }).knock());
  } finally {
    await browser.close();
  }
}

test("[SEC-8.a] an extension with another id neither starts nor reaches the hub, and with our id the same one does", async ({
  home,
}) => {
  await home.write({ ...baseSettings(home), sites: [{ origin: SHOP }] });
  const profile = join(home.folder, "test", "profile");
  expect((await home.command("setup", "--yes", "--profile", profile)).code).toBe(0);
  const stranger = await knocker(home, "stranger");
  expect(await knock(profile, stranger)).toMatch(/forbidden/i);
  expect(await home.hubPid()).toBeUndefined();

  const line = await openLine(home);
  const running = (await home.processes()).length;
  expect(await knock(profile, stranger)).toMatch(/forbidden/i);
  expect(await home.processes()).toHaveLength(running);
  line.leave();

  // The proof that the id decides: the same code under the id of Exploroo is let in.
  const { key } = JSON.parse(await readFile(join(EXTENSION, "manifest.json"), "utf8")) as { key: string };
  expect(await knock(profile, await knocker(home, "known", key))).toMatch(/^answered/);
});
