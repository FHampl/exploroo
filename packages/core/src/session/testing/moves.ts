/** The things a person does to a session, each as one move a random run can pick. */
import type { Decision } from "@exploroo/protocol";
import type { CallOutcome } from "../../ports.js";
import { pictureFor, SHOP } from "./rig.js";
import { needsPerson, type World } from "./world.js";

type Move = (world: World) => Promise<void>;
type Plain = Decision extends infer D ? (D extends Decision ? Omit<D, "type"> : never) : never;

const decide = (world: World, decision: Plain) => world.rig.decide(decision);

function outcome(world: World): CallOutcome | "hang" {
  const roll = world.isCalm ? 0 : world.roll();
  if (roll < 0.7) return { status: "done", link: "https://tracker.test/issue/1", says: "Created." };
  if (roll < 0.85) return { status: "refused", problem: "The tracker refused it." };
  if (roll < 0.95) return { status: "unknown", problem: "No answer came back." };
  return "hang";
}

const remark: Move = async (world) => {
  const { rig } = world;
  const question = rig.asks.find((ask) => ask.kind === "question");
  const corrected = world.pick(rig.desk.filter(needsPerson));
  const answers = question && world.chance(0.6) ? { about: { kind: "ask" as const, id: question.id } } : {};
  const corrects =
    corrected && world.chance(0.1) ? { about: { kind: "draft" as const, id: corrected.id } } : {};
  const said = { ...corrects, ...answers };
  const words = `remark ${world.title("said")} about the total`;
  if (world.chance(0.35)) await rig.speak(words, said);
  else await rig.type(words, said);
};

const cancel: Move = async ({ rig }) => {
  const id = await rig.begin("voice");
  rig.speech.understand("never mind");
  await rig.receive({ type: "remark", id, phase: "cancel" });
};

const elsewhere: Move = async ({ rig }) => {
  await rig.type("the balance is wrong", { origin: "https://bank.test" });
};

const walk: Move = async (world) => {
  const place = { origin: SHOP, address: `${SHOP}/orders`, title: "Orders" };
  const step = {
    at: world.rig.time.now(),
    kind: "click" as const,
    place,
    target: { role: "button", name: "Save" },
  };
  const trouble = {
    at: world.rig.time.now(),
    kind: "console" as const,
    message: "TypeError: total is undefined",
  };
  await world.rig.receive({ type: "journey", steps: [step], trouble: world.chance(0.3) ? [trouble] : [] });
};

/** The person approves what they see. Each click is noted with the title it was given for. */
const approve: Move = async (world) => {
  const shown = world.rig.desk.filter(needsPerson);
  const drafts = world.chance(0.2) ? shown : [world.pick(shown)].flatMap((draft) => draft ?? []);
  for (const draft of drafts) {
    world.approved.push(draft.text.title);
    world.rig.couriers.outcomes.push(outcome(world));
  }
  if (drafts.length > 0) await world.rig.approve(...drafts);
};

const approveStale: Move = async (world) => {
  const draft = world.pick(world.rig.desk);
  if (draft)
    await decide(world, { action: "approve", drafts: [{ id: draft.id, fingerprint: "an older text" }] });
};

const dismiss: Move = async (world) => {
  const draft = world.pick(world.rig.desk);
  if (draft) await decide(world, { action: "dismiss", draftIds: [draft.id] });
};

const merge: Move = async (world) => {
  const [first, second] = world.rig.desk.filter(needsPerson);
  if (first && second) await decide(world, { action: "merge", draftIds: [first.id, second.id] });
};

const edit: Move = async (world) => {
  const draft = world.pick(world.rig.desk);
  if (!draft) return;
  await decide(world, {
    action: "edit",
    draftId: draft.id,
    text: { ...draft.text, title: world.title("Edited") },
  });
};

const answer: Move = async (world) => {
  const ask = world.pick(world.rig.asks);
  if (ask) await decide(world, { action: "answer", askId: ask.id, allow: world.chance(0.5) });
};

/** Every remark that offers a retry now. */
export function offers(world: World): string[] {
  const offered = world.rig
    .replies("exploroo")
    .filter((reply) => reply.problem && reply.remarkId !== undefined);
  return offered.flatMap((reply) => reply.remarkId ?? []);
}

const retry: Move = async (world) => {
  const remarkId = world.pick(offers(world));
  if (remarkId !== undefined) await decide(world, { action: "retry", remarkId });
};

/** The person gives up on a remark that could not be drafted. */
const forget: Move = async (world) => {
  const remarkId = world.pick(offers(world));
  if (remarkId === undefined) return;
  const wasKept = world.disk.remarks.disk.has(remarkId);
  await decide(world, { action: "forget", remarkId });
  if (wasKept && !world.disk.remarks.disk.has(remarkId)) world.forgotten.add(remarkId);
};

const stop: Move = ({ rig }) => rig.receive({ type: "session", action: "stop" });
const start: Move = ({ rig }) => rig.start();
const hello: Move = (world) => world.hello();
const wait: Move = (world) => world.rig.time.advance(100 + Math.floor(world.roll() * 2000));
const waitLong: Move = (world) => world.rig.time.advance(130_000);

const change = (path: string, values: [string, string]): Move => {
  return (world) => {
    const value = world.chance(0.5) ? values[0] : values[1];
    return decide(world, { action: "change", changes: [{ path: [path], value }] });
  };
};

/** A picture that comes long after it was asked for, or that nobody asked for. */
const latePicture: Move = async (world) => {
  const need = world.pick(world.rig.of("need").filter(({ kind }) => kind === "picture"));
  await world.rig.receive(pictureFor(need && world.chance(0.8) ? need : { id: "never-asked" }));
};

/** The hub dies as it is, and another one starts on what the disk holds. */
const crash: Move = async (world) => {
  world.rig.kill();
  world.boot();
  await world.hello();
  if (world.chance(0.7)) await world.rig.start();
};

const MOVES: readonly [weight: number, name: string, move: Move][] = [
  [22, "remark", remark],
  [3, "cancel", cancel],
  [2, "elsewhere", elsewhere],
  [8, "walk", walk],
  [14, "approve", approve],
  [3, "approve-stale", approveStale],
  [5, "dismiss", dismiss],
  [4, "merge", merge],
  [5, "edit", edit],
  [6, "answer", answer],
  [6, "retry", retry],
  [2, "forget", forget],
  [2, "stop", stop],
  [5, "start", start],
  [2, "hello", hello],
  [12, "wait", wait],
  [2, "wait-long", waitLong],
  [2, "switch-ai", change("ai", ["robot", "second"])],
  [2, "switch-destination", change("destination", ["tracker", "notes"])],
  [3, "late-picture", latePicture],
  [1, "crash", crash],
];

const WHOLE = MOVES.reduce((sum, [weight]) => sum + weight, 0);

/** Makes one random move and lets the engine do everything that needs no time. */
export async function move(world: World): Promise<void> {
  let roll = world.roll() * WHOLE;
  const [, name, make] = MOVES.find(([weight]) => {
    roll -= weight;
    return roll < 0;
  }) ?? [0, "wait", wait];
  world.trail.push(name);
  await make(world);
}

/** Brings every remark and every draft to an end, as a person would who tidies up before going home. */
export async function finish(world: World): Promise<void> {
  world.isCalm = true;
  const { rig } = world;
  await rig.time.advance(400_000);
  await rig.start();
  for (let round = 0; round < 4; round++) {
    for (const ask of rig.asks) await decide(world, { action: "answer", askId: ask.id, allow: false });
    for (const remarkId of offers(world)) await decide(world, { action: "retry", remarkId });
    await rig.time.advance(400_000);
  }
  const open = rig.desk.filter(({ status }) => status !== "logged");
  for (const draft of open) await decide(world, { action: "dismiss", draftIds: [draft.id] });
  await rig.receive({ type: "session", action: "stop" });
  await rig.time.advance(20_000);
}
