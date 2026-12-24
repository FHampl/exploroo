import { startSession, test } from "./browser.js";
import { SOUND } from "./sound.js";
test.use({ options: { build: "test", args: ["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",`--use-file-for-fake-audio-capture=${SOUND}`,"--disable-features=AudioServiceOutOfProcess"], headless: true, hasHub: true } });
for (const n of Array.from({ length: Number(process.env.N ?? 1) }, (_, i) => i))
test(`t${n}`, async ({ started }) => {
  const { hub, app, context } = started;
  const w = context.serviceWorkers()[0]!;
  const out: string[] = [];
  w.on("console", (m) => out.push(m.text()));
  await startSession(started);
  await app.bringToFront();
  for (let i = 0; i < 6; i++) {
    const t = Date.now();
    await app.keyboard.down("Alt"); await app.keyboard.down("KeyT");
    while (hub.kinds().filter((k) => k === "remark begin").length <= i) await new Promise((r) => setTimeout(r, 5));
    out.push(`begin at hub ${Date.now() - t}`);
    await app.waitForTimeout(500);
    await app.keyboard.up("KeyT"); await app.keyboard.up("Alt");
    await app.waitForTimeout(500);
  }
  console.log(out.join("\n"));
});
