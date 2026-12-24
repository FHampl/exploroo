/** Proves that a reply goes to the surface as a message, with the voice that is set. */
import { FromHub } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { createSpeaker } from "./speaker.js";

test("[TLK-2.a] [TLK-2.c] a reply and the silence after it are messages the surface understands", async () => {
  const sent: FromHub[] = [];
  let voice: string | undefined;
  const send = (message: FromHub) => void sent.push(FromHub.parse(message));
  const speaker = createSpeaker(() => ({ language: "en", ...(voice ? { voice } : {}) }), send);
  await speaker.say("Drafted.");
  voice = "Samantha";
  await speaker.say("x".repeat(3000));
  speaker.hush();
  expect(sent).toEqual([
    { type: "say", text: "Drafted.", language: "en" },
    { type: "say", text: "x".repeat(2000), language: "en", voice: "Samantha" },
    { type: "hush" },
  ]);
});
