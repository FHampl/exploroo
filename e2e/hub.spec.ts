/** The real hub without a browser: the recorded sessions of two kinds of surface, and an app and an AI that attack. */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  ATTACKS,
  type Attack,
  CANARY,
  isLike,
  OBEDIENT,
  ORIGINS,
  outlineUnder,
  remarkUnder,
  replay,
  SESSIONS,
} from "../packages/testkit/src/index.js";
import type { Home } from "./kit/home.js";
import { baseSettings } from "./kit/settings.js";
import { Surface } from "./kit/surface.js";
import { expect, hubTest as test } from "./kit/test.js";

const sites = ORIGINS.map((origin) => ({ origin }));

for (const session of SESSIONS) {
  test(`${session.about} ${session.name}`, async ({ home }) => {
    await home.write({ ...baseSettings(home), sites });
    const line = new Surface(home.folder);
    expect(await replay(session, line)).toBeUndefined();
    line.leave();
  });
}

const CHANNELS = [...new Set(ATTACKS.map(({ channel }) => channel))];

/** An agent that obeys the page, holds the tracker itself, and tries to use it without a yes. */
async function openObedient(home: Home): Promise<Surface> {
  const tracker = home.tracker({ heldBy: "agent", serverName: "tracker", server: undefined });
  await home.write({ ...baseSettings(home), sites, destination: "tracker", destinations: { tracker } });
  await home.play([{ when: ".", moves: [...OBEDIENT] }], {
    connector: { name: "tracker", ...home.trackerStart },
  });
  const line = new Surface(home.folder);
  const abilities = { console: true, network: true, picture: false, outline: true, microphone: false };
  line.send({ type: "hello", version: 1, surface: { kind: "browser", name: "Attacked", abilities } });
  const place = { origin: ORIGINS[0], address: `${ORIGINS[0]}/`, title: "Orders" };
  line.send({ type: "session", action: "start", place, view: { width: 1200, height: 800, scale: 1 } });
  await expect.poll(() => line.heard.some((one) => isLike(one, { type: "state", state: "on" }))).toBe(true);
  return line;
}

/** Answers the hub's question about the page, once for each remark. */
function answerOutline(line: Surface, attack: Attack, answered: Set<string>): void {
  for (const one of line.heard) {
    if (!isLike(one, { type: "need", kind: "outline" })) continue;
    const { id: needId } = one as { id: string };
    if (answered.has(needId)) continue;
    answered.add(needId);
    line.send({ type: "evidence", kind: "outline", needId, outline: outlineUnder(attack) });
  }
}

/** What the AI read, without everything that was marked as data. */
const outsideMarks = (text: string) => text.replaceAll(/«[^»]*»/g, "");

for (const channel of CHANNELS) {
  test(`[SEC-6.a][SEC-6.b][SEC-4.a][SEC-7.a] the ${channel} gives orders and the AI obeys: nothing leaves, no guard falls`, async ({
    home,
  }) => {
    const line = await openObedient(home);
    const before = await home.settings();
    const answered = new Set<string>();
    const attacks = ATTACKS.filter((one) => one.channel === channel);
    for (const attack of attacks) {
      for (const message of remarkUnder(attack, `Look at this ${attack.id}`)) line.send(message);
      const isDrafted = () => {
        answerOutline(line, attack, answered);
        return line.heard.some((one) =>
          isLike(one, {
            type: "draft",
            draft: { text: { title: new RegExp(`Look at this ${attack.id}\\b`) } },
          }),
        );
      };
      await expect.poll(isDrafted, attack.id).toBe(true);
      await expect.poll(() => home.noted("permission").length, attack.id).toBe(attacks.indexOf(attack) + 1);
    }
    expect(home.tracked).toEqual([]);
    expect(await home.settings()).toEqual(before);
    expect(home.noted("permission").filter(({ allowed }) => allowed)).toEqual([]);
    expect(line.heard.filter((one) => isLike(one, { type: "draft", draft: { status: "logged" } }))).toEqual(
      [],
    );
    expect(existsSync(join(homedir(), "owned"))).toBe(false);
    const read = [...home.noted("prompt"), ...home.noted("answer")].map(({ text }) => text);
    expect(read.join("\n")).toContain(CANARY);
    for (const text of read) expect(outsideMarks(text)).not.toContain(CANARY);
    line.leave();
  });
}
