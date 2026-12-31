/** The life of a session: a surface says hello, a session starts and stops, the settings change, the hub closes. */
import type { FromSurface, ReplyMessage } from "@exploroo/protocol";
import type { Parts } from "./assemble.js";
import { SAYS } from "./words.js";

type Hello = Extract<FromSurface, { type: "hello" }>;
type Start = Extract<FromSurface, { type: "session"; action: "start" }>;

const RESTORE_WITHIN_MS = 15_000;
const FAILED = Symbol("failed");

export class Lifecycle {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  /** A surface connected, for the first time or again: it is told everything it needs to go on. */
  hello({ surface }: Hello): void {
    const { shared, state, desk, asks, needs } = this.#parts;
    this.#parts.surface.abilities = surface.abilities;
    state.resend();
    for (const draft of desk.drafts) shared.send({ type: "draft", draft });
    shared.talk.replay();
    asks.replay();
    needs.replay();
  }

  /** Only on a site the person allowed (SEC-1). The AI starts now, so the first remark does not wait for it. */
  start({ place }: Start): void {
    const { shared, journey, courier, health, ai, remarks, state, surface } = this.#parts;
    const { clock } = shared.ports;
    if (!shared.ports.settings.hasGood) {
      // The built-in settings would be in force as if they were the person's: no masks, no sites.
      shared.talk.exploroo({
        id: clock.id("reply"),
        text: SAYS.session.noSettings(shared.ports.settings.mistake),
      });
    } else if (!journey.allows(place.origin)) {
      shared.talk.exploroo({ id: clock.id("reply"), text: SAYS.session.notAllowed(place.origin) });
    } else if (journey.on) {
      journey.moveTo(place.origin);
    } else {
      journey.start(place.origin, clock.now());
      courier.sessionStarted(place.origin, clock.now());
      shared.log.note("session.started");
      health.check();
      // Nothing of the voice is loaded before a session. Now it may get ready, so the first remark does not wait.
      if (surface.abilities?.microphone)
        shared.guard.run("speech.prepare", async () => shared.ports.speech.prepare?.());
      void ai.ensure(true);
      remarks.retryKept();
    }
    state.resend();
  }

  /** Throws away what is half said, keeps what is not drafted yet, and empties the memory of the session. */
  stop(): void {
    const { shared, journey, intake, turns, queue, needs, voice, courier, threads, remarks, state, drafts } =
      this.#parts;
    if (!journey.on) {
      state.resend();
      return;
    }
    intake.cancelAll();
    const { live } = turns;
    turns.stop("stopped");
    queue.clear();
    needs.closeAll();
    voice.hush();
    this.#closeAsks();
    courier.sessionEnded(shared.ports.clock.now());
    journey.stop();
    const drafted = live && live.handed > 0 ? live.remarkId : undefined;
    const open = new Set(threads.open.map(({ id }) => id).filter((id) => id !== drafted));
    const isKept = ({ remarkId, from, problem }: ReplyMessage) =>
      remarkId !== undefined && open.has(remarkId) && (from === "you" || problem);
    shared.talk.forget(isKept);
    // The panel empties its conversation when it hears "off". What is kept is told again after that.
    state.resend();
    shared.talk.replay();
    remarks.keepOpen(drafted);
    threads.forgetDone();
    drafts.forgetLeft();
    shared.log.note("session.stopped");
    this.rest();
  }

  /** The settings in force are others now: the site, the AI and the destination are looked at again. */
  settingsChanged(): void {
    const { shared, journey, ai, turns, drafts, health } = this.#parts;
    const site = journey.origin;
    if (journey.on && site !== undefined && !journey.allows(site)) {
      this.stop();
      shared.talk.exploroo({ id: shared.ports.clock.id("reply"), text: SAYS.session.siteRemoved });
    }
    // CHO-1.c: the remark the old AI was working on goes to the new one. Drafts stay where they are.
    if (ai.isStale) turns.stop("switched");
    if (journey.on) void ai.ensure();
    else this.rest();
    shared.guard.run("drafts.refresh", () => drafts.refresh());
    this.#parts.sent.refresh();
    this.#parts.uploads.settle();
    health.check();
    shared.touch();
  }

  /** An issue, a change of one or its pictures are on their way. */
  get isSending(): boolean {
    return this.#parts.desk.drafts.some(({ status, change, upload }) =>
      [status, change?.status, upload?.status].includes("sending"),
    );
  }

  /** Stops the AI when no session is on and nothing is on its way to it. */
  rest(): void {
    const { journey, queue, ai } = this.#parts;
    if (!journey.on && queue.size === 0 && !this.isSending) void ai.stop();
  }

  /**
   * What an earlier run left: drafts that were not sent, and remarks that were not drafted (SPD-3.c).
   * `read` is called when both lists are known. What the person decides waits for that, and for nothing after it.
   */
  async restore(read: () => void): Promise<void> {
    const { shared, desk, remarks, threads, pictures, drafts, health } = this.#parts;
    const { guard, ports } = shared;
    const restored = await guard.within("drafts.restore", RESTORE_WITHIN_MS, () => desk.restore(), FAILED);
    const kept = await guard.within("remarks.restore", RESTORE_WITHIN_MS, () => ports.remarks.all(), FAILED);
    if (kept !== FAILED) remarks.restore(kept);
    read();
    if (restored !== FAILED && kept !== FAILED) {
      // Only when both lists are whole is it certain which pictures nothing needs.
      const needed = [
        ...threads.open.map(({ id }) => id),
        ...desk.drafts.flatMap((draft) => draft.remarkIds),
      ];
      await pictures.tidy(needed);
    }
    await guard.within("drafts.refresh", RESTORE_WITHIN_MS, () => drafts.refresh(), undefined);
    health.check();
    shared.touch();
  }

  /** Returns when nothing is on its way to the disk any more, so the process may end. */
  async close(): Promise<void> {
    const { ai, remarks, desk, shared } = this.#parts;
    this.stop();
    await ai.stop();
    const written = () => Promise.all([remarks.notes.idle(), desk.idle()]);
    await shared.guard.within("journals.idle", RESTORE_WITHIN_MS, written, undefined);
  }

  /** Nobody is there to answer. A change that waited is not made, and held code is thrown away. */
  #closeAsks(): void {
    const { shared, asks } = this.#parts;
    const { guard, ports } = shared;
    for (const ask of asks.closeAll()) {
      if (ask.kind === "change") ports.settings.decline(ask.message.id);
      if (ask.kind !== "plugin") continue;
      const { pluginId, fingerprint } = ask;
      guard.run("plugin.discard", () => ports.plugins.discard(pluginId, fingerprint));
    }
    this.#parts.uploads.settle();
  }
}
