/** The recorded sessions. The hub under test needs the scripted AI without rules, and both origins in its settings. */
import type { Abilities, FromSurface, Mark, Target } from "@exploroo/protocol";
import type { Beat, Recorded } from "./replay.js";

/** The sites the settings must allow. The second is an app on the desktop, which has a name and no address. */
export const ORIGINS = ["http://shop.test", "app:com.example.ledger"] as const;

const VIEW = { width: 1200, height: 800, scale: 2 };
const NOTHING: Abilities = {
  console: false,
  network: false,
  picture: false,
  outline: false,
  microphone: false,
};
/** A white dot. Enough to be a picture. */
const DOT =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

interface App {
  kind: string;
  place: { origin: string; address: string; title: string };
  abilities: Abilities;
}

const BROWSER: App = {
  kind: "browser",
  place: { origin: ORIGINS[0], address: `${ORIGINS[0]}/orders`, title: "Orders" },
  abilities: { ...NOTHING, console: true, network: true, outline: true },
};
/** Only names, roles, positions and pictures, as the accessibility interface of a system gives them (CHO-3.b). */
const DESKTOP: App = {
  kind: "desktop",
  place: { origin: ORIGINS[1], address: "Invoices window", title: "Ledger, invoices" },
  abilities: { ...NOTHING, picture: true },
};

const hello = ({ kind, abilities }: App): Beat => ({
  send: { type: "hello", version: 1, surface: { kind, name: `Recorded ${kind}`, abilities } },
});
const start = ({ place }: App): Beat => ({ send: { type: "session", action: "start", place, view: VIEW } });
const STOP: Beat = { send: { type: "session", action: "stop" } };
const isIn = (name: string): Beat => ({ hear: { type: "state", state: name } });

function mark(kind: Target["kind"], role: string, name: string): Mark {
  const box = { x: 40, y: 60, width: 120, height: 24 };
  return { number: 1, target: { kind, role, name, box, state: [] }, at: 20, how: "picked" };
}

function remark(app: App, id: string, text: string, marks: Mark[] = []): Beat[] {
  const at = 1_800_000_000_000;
  const said = (message: object): Beat => ({ send: { type: "remark", id, ...message } as FromSurface });
  return [
    said({ phase: "begin", mode: "text", at, place: app.place, view: VIEW }),
    ...marks.map((one) => said({ phase: "mark", mark: one })),
    said({ phase: "end", at: at + 100, text }),
  ];
}

const draft = (title: string, status = "waiting"): Beat => ({
  hear: { type: "draft", draft: { text: { title }, status } },
});

export const SESSIONS: readonly Recorded[] = [
  {
    name: "a browser: a remark, a draft, an approval",
    about: "[CHO-3.a]",
    beats: [
      hello(BROWSER),
      isIn("off"),
      start(BROWSER),
      isIn("on"),
      ...remark(BROWSER, "b-1", "This is wrong", [mark("element", "button", "Save")]),
      draft("Seen: This is wrong"),
      { never: { type: "draft", draft: { status: "logged" } } },
      { approve: "Seen: This is wrong" },
      draft("Seen: This is wrong", "logged"),
      STOP,
      isIn("off"),
    ],
  },
  {
    name: "a desktop app with names, roles, positions and pictures only",
    about: "[CHO-3.b]",
    beats: [
      hello(DESKTOP),
      start(DESKTOP),
      isIn("on"),
      ...remark(DESKTOP, "d-1", "This row is empty", [mark("accessibility", "row", "Invoice 12")]),
      { hear: { type: "need", kind: "picture", remarkId: "d-1" } },
      {
        answer: {
          type: "evidence",
          kind: "picture",
          remarkId: "d-1",
          format: "image/png",
          data: DOT,
          width: 1,
          height: 1,
          masked: 0,
        },
      },
      {
        hear: {
          type: "draft",
          draft: { text: { title: "Seen: This row is empty" }, pictures: [{ width: 1 }] },
        },
      },
      { never: { type: "need", kind: "outline" } },
      { approve: "Seen: This row is empty" },
      draft("Seen: This row is empty", "logged"),
      STOP,
      isIn("off"),
    ],
  },
  {
    name: "a surface that sends without a session, and from a site that is not allowed",
    about: "[SEC-1.a][SEC-1.b]",
    beats: [
      hello(BROWSER),
      isIn("off"),
      ...remark(BROWSER, "early", "Nobody started a session"),
      { hear: { type: "reply", text: /No session is on/ } },
      start({
        ...BROWSER,
        place: { origin: "http://evil.test", address: "http://evil.test/", title: "Evil" },
      }),
      { hear: { type: "reply", text: /may not see/ } },
      start(BROWSER),
      isIn("on"),
      ...remark(
        { ...BROWSER, place: { ...BROWSER.place, origin: "http://evil.test" } },
        "evil",
        "From elsewhere",
      ),
      { hear: { type: "reply", text: /not one of your sites/ } },
      { never: { type: "draft" } },
      STOP,
    ],
  },
];
