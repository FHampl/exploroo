/** Builds the parts of one engine and ties them to each other. Nothing here decides anything. */
import type { Abilities, Draft, FromHub } from "@exploroo/protocol";
import { Approvals } from "../delivery/approvals.js";
import { DeliveryDesk } from "../delivery/desk.js";
import { entry } from "../policy/same-json.js";
import type { ToolHost } from "../ports.js";
import { AiRunner } from "./ai-runner.js";
import { Asks } from "./asks.js";
import { cardFor } from "./cards.js";
import { Conversation } from "./conversation.js";
import { SessionCourier } from "./courier.js";
import { Drafts } from "./drafts.js";
import { Dresser } from "./dresser.js";
import { fitForSurface } from "./fit.js";
import { createGuard, quietLog } from "./guard.js";
import { HealthWatch } from "./health.js";
import { Journey } from "./journey.js";
import { knownRemark } from "./known-remark.js";
import { type Late, late } from "./late.js";
import { leavePictures } from "./left-pictures.js";
import { Needs } from "./needs.js";
import { Pictures } from "./pictures.js";
import { PluginCalls } from "./plugin-calls.js";
import { PluginProposals } from "./plugin-proposals.js";
import type { EnginePorts } from "./ports.js";
import { PromptQueue } from "./prompt-queue.js";
import { ReadingTools } from "./reading-tools.js";
import { Refusals } from "./refusals.js";
import { RemarkIntake } from "./remark-intake.js";
import { Remarks } from "./remarks.js";
import { SentIssues } from "./sent-issues.js";
import { Changes } from "./settings-changes.js";
import type { Shared } from "./shared.js";
import { Voice } from "./speak.js";
import { SpokenOrders } from "./spoken-orders.js";
import { StateTeller } from "./state.js";
import { factsOf } from "./state-facts.js";
import { Threads } from "./threads.js";
import { SessionTools } from "./tool-host.js";
import { Trackers } from "./trackers.js";
import { Turns } from "./turns.js";
import { Uploads } from "./uploads.js";

const NO_ABILITIES: Abilities = {
  console: false,
  network: false,
  picture: false,
  outline: false,
  microphone: false,
};

/** What the parts need from the whole, which exists only after them. */
export interface Whole {
  settingsChanged(): void;
  /** Nothing needs the AI any more. */
  rest(): void;
}

interface Lates {
  changes: Late<Changes>;
  state: Late<StateTeller>;
  tools: Late<ToolHost>;
  remarks: Late<Remarks>;
}

type Basics = ReturnType<typeof basics>;
type DeskSide = ReturnType<typeof deskSide>;
type AiSide = ReturnType<typeof aiSide>;
export type Parts = Basics & DeskSide & AiSide & { state: StateTeller };

function basics(ports: EnginePorts, lates: Lates) {
  const log = quietLog(ports.log);
  const guard = createGuard(ports.timers, log);
  const send = (message: FromHub) => {
    const fitting = fitForSurface(message);
    if (fitting) guard.attempt("surface.send", () => ports.send(fitting));
    else log.note("surface.too-large", { type: message.type });
  };
  const talk = new Conversation(send);
  const touch = () => lates.state.get().publish();
  const shared: Shared = { ports, guard, talk, send, log, settings: () => ports.settings.current, touch };
  return {
    shared,
    surface: { abilities: NO_ABILITIES },
    threads: new Threads(),
    journey: new Journey(ports.gate, () => shared.settings().privacy.mask),
    needs: new Needs({ send, clock: ports.clock, timers: ports.timers }),
    voice: new Voice(ports.speaker, guard, () => ports.clock.now()),
    asks: new Asks(send, touch),
    health: new HealthWatch(shared),
    dresser: new Dresser(shared),
    trackers: new Trackers(shared),
  };
}

/** The AI may rest once a change of a logged issue has ended. */
function tellAmended(draft: Draft, shared: Shared, whole: Whole): void {
  shared.send({ type: "draft", draft });
  if (draft.change?.status !== "sending" && draft.upload?.status !== "sending") whole.rest();
}

/** A draft that left for good takes its pictures along. The first one to arrive somewhere is remembered. */
function deskSide(base: Basics, lates: Lates, whole: Whole) {
  const { shared, threads, dresser, surface, asks } = base;
  const { ports, guard } = shared;
  const ai = new AiRunner(shared, { tools: () => lates.tools.get(), abilities: () => surface.abilities });
  const calls = new PluginCalls(shared);
  const courier = new SessionCourier(shared, ai, calls);
  const changed = (draft: Draft) => {
    shared.send({ type: "draft", draft });
    if (draft.status === "dismissed" || draft.status === "logged") drafts.left(draft);
    if (draft.status === "dismissed") pictures.release(draft.remarkIds);
    if (draft.status === "logged") {
      guard.run("delivered.note", () =>
        dresser.noteDelivered(draft.destination.id).then(() => drafts.refresh()),
      );
      guard.run("pictures.upload", () => uploads.logged(draft));
    }
    if (draft.status !== "sending") whole.rest();
    shared.touch();
  };
  const refusals = new Refusals(shared, {
    dresser,
    drafts: () => drafts,
    changes: () => lates.changes.get(),
  });
  const approvals = new Approvals({ fingerprint: ports.fingerprint, clock: ports.clock });
  const desk = new DeliveryDesk({
    explain: (draft, refused) => refusals.explain(draft, refused),
    journal: ports.drafts,
    courier,
    approvals,
    fingerprint: ports.fingerprint,
    prepare: (draft) => dresser.prepare(draft),
    needsApproval: (id) => entry(shared.settings().destinations, id)?.approval !== false,
    changed: (draft) => void guard.attempt("draft.changed", () => changed(draft)),
    amended: (draft) => void guard.attempt("draft.amended", () => tellAmended(draft, shared, whole)),
    beforeCall: (draft) => lates.remarks.get().notes.leave(draft.remarkIds),
    beforeLogged: async (draft) => {
      // Before the pictures go: a plug-in that was granted them reads them now.
      await calls.logged(draft);
      const left = await leavePictures(shared, draft);
      // A remark the AI still works on may give another draft, and one more draft may hold the same picture.
      const others = desk.drafts.filter((other) => other.id !== draft.id && other.status !== "logged");
      const isHeld = (id: string) =>
        threads.isOpen(id) || others.some((other) => other.remarkIds.includes(id));
      await pictures.drop(draft.remarkIds.filter((id) => !isHeld(id)));
      return { ...left, changing: sent.changing(draft) };
    },
  });
  const changes = () => lates.changes.get();
  const sent: SentIssues = new SentIssues(shared, { desk, dresser, courier, approvals, asks, changes });
  const uploads = new Uploads(shared, { desk, courier, approvals, asks, changes });
  const drafts = new Drafts(shared, {
    desk,
    dresser,
    thread: (id) => threads.get(id),
    release: (ids) => pictures.release(ids),
  });
  const holdsOpen = (id: string) =>
    desk.drafts.some((d) => d.status !== "logged" && d.remarkIds.includes(id));
  const pictures = new Pictures(shared, {
    isNeeded: (id) => threads.isOpen(id) || holdsOpen(id),
    stored: async (thread, picture) => {
      lates.remarks.get().note(thread);
      await drafts.attach(thread.id, picture);
    },
  });
  return { ai, courier, desk, drafts, pictures, calls, refusals, sent, uploads };
}

function aiSide(base: Basics, desks: DeskSide, lates: Lates, whole: Whole) {
  const { shared, threads, journey, needs, voice, asks, surface } = base;
  const { ai, desk, drafts, pictures, calls } = desks;
  const thread = (id: string) => threads.get(id);
  const abilities = () => surface.abilities;
  const onDesk = () => ({ drafts: desk.drafts, left: drafts.takeDeparted() });
  const queue = new PromptQueue(
    (job) => turns.run(job),
    () => {
      shared.touch();
      whole.rest();
    },
  );
  const held = { threads, journey, asks, queue, needs, pictures, desk, calls };
  const remarks = new Remarks(shared, { ...held, abilities });
  const turns = new Turns(shared, {
    ai,
    voice,
    thread,
    cardFor: (one, isKnown) =>
      cardFor(one, { isKnown, abilities: abilities(), settings: shared.settings(), ...onDesk() }),
    readPicture: (id) => pictures.read(id),
    waitsAgain: (id) => queue.isWaiting(id),
    hasQuestion: (id) => asks.question?.remarkId === id,
    settled: (one) => remarks.settled(one),
  });
  const changes = new Changes(shared, {
    asks,
    changed: () => whole.settingsChanged(),
    same: () => lates.state.get().resend(),
  });
  const plugins = new PluginProposals(shared, asks, changes);
  const reading = new ReadingTools(shared, { journey, eye: needs, abilities, thread });
  const turn = () => turns.live;
  const tools = new SessionTools(shared, { reading, drafts, asks, changes, plugins, voice, turn, thread });
  const orders = new SpokenOrders(shared, voice, desk);
  const intake = new RemarkIntake(shared, {
    voice,
    ordered: (order, id) => orders.take(order, id),
    refusal: (begin) => remarks.refusal(begin),
    rootOf: (begin) => remarks.rootOf(begin),
    finished: (remark, root, endedAt, lost) => remarks.finished(remark, root, endedAt, lost),
    known: (id) => knownRemark(threads, desk, id),
    asked: () => {
      const id = asks.question?.remarkId;
      return id !== undefined && threads.isOpen(id) ? id : undefined;
    },
  });
  lates.changes.set(changes);
  lates.tools.set(tools);
  lates.remarks.set(remarks);
  return { queue, remarks, turns, changes, plugins, intake, orders };
}

export function assemble(ports: EnginePorts, whole: Whole): Parts {
  const lates: Lates = {
    state: late("state"),
    changes: late("changes"),
    tools: late("tools"),
    remarks: late("remarks"),
  };
  const base = basics(ports, lates);
  const desks = deskSide(base, lates, whole);
  const parts = { ...base, ...desks, ...aiSide(base, desks, lates, whole) };
  const state = new StateTeller(base.shared.send, ports.timers, () => factsOf(parts));
  lates.state.set(state);
  return { ...parts, state };
}
