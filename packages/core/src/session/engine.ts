/** The session engine: takes what a surface sends and answers with what the hub says. */
import { FromSurface } from "@exploroo/protocol";
import type { Hook } from "../policy/requests.js";
import type { ConnectorCall, Result } from "../ports.js";
import { assemble, type Parts } from "./assemble.js";
import { Decisions } from "./decisions.js";
import { late } from "./late.js";
import { joinLateTrouble } from "./late-trouble.js";
import { Lifecycle } from "./lifecycle.js";
import type { EnginePorts } from "./ports.js";

export interface Engine {
  /** Anything a surface sent, as it came off the wire. What does not fit the protocol is refused without harm. */
  receive(message: unknown): void;
  /** For the hub, after the settings were read again from disk. */
  settingsChanged(): void;
  /** A plain written word from the hub to the person, such as a mistake in the settings file. */
  tell(text: string): void;
  /** For an agent's adapter: opens the gate for the one connector call an approved delivery waits to make. */
  openHook(call: ConnectorCall): Result<Hook>;
  /** Is a session on? */
  readonly isOn: boolean;
  /** Is anything on its way whose answer is not here yet? */
  readonly isSending: boolean;
  /** Over when the drafts and remarks of an earlier run are back. Messages are taken before that. */
  readonly ready: Promise<void>;
  /** Stops the session and the AI. What is not sent or drafted stays on disk. */
  close(): Promise<void>;
}

function journeyCame(message: Extract<FromSurface, { type: "journey" }>, parts: Parts): void {
  if (!parts.journey.take(message)) return;
  if (message.steps.some(({ kind }) => kind === "navigate" || kind === "open")) parts.intake.moved();
  joinLateTrouble(parts.threads, parts.journey, (thread) => parts.remarks.note(thread));
  parts.shared.touch();
}

function route(message: FromSurface, parts: Parts, life: Lifecycle, decisions: Decisions): void {
  if (message.type === "hello") life.hello(message);
  else if (message.type === "session" && message.action === "start") life.start(message);
  else if (message.type === "session") life.stop();
  else if (message.type === "remark") parts.intake.take(message);
  else if (message.type === "decision") decisions.take(message);
  // SEC-1.b: steps from a site the session does not cover are dropped there.
  else if (message.type === "journey") journeyCame(message, parts);
  // Evidence nobody asked for is not kept.
  else if (!parts.needs.take(message)) parts.shared.log.note("evidence.unasked");
}

export function createEngine(ports: EnginePorts): Engine {
  const whole = late<Lifecycle>("lifecycle");
  const parts = assemble(ports, {
    settingsChanged: () => whole.get().settingsChanged(),
    rest: () => whole.get().rest(),
  });
  const life = new Lifecycle(parts);
  whole.set(life);
  const decisions = new Decisions(parts);
  const { shared, journey, courier } = parts;
  let isClosed = false;
  // Until the journals of the run before are read, only "hello" is answered. Everything else waits in order,
  // so an approval that comes early finds its draft, and a session does not start on half a memory (SPD-3.c).
  let isRead = false;
  let markRead: () => void = () => undefined;
  const read = new Promise<void>((resolve) => {
    markRead = () => {
      isRead = true;
      resolve();
    };
  });
  const restored = life
    .restore(markRead)
    .catch((error: unknown) => shared.log.problem("engine.restore", error));
  const ready = restored.finally(markRead);
  return {
    ready,
    get isOn() {
      return journey.on;
    },
    get isSending() {
      return life.isSending;
    },
    receive(raw) {
      if (isClosed) return;
      const message = FromSurface.safeParse(raw);
      if (!message.success) return shared.log.note("surface.refused");
      const act = () =>
        void shared.guard.attempt("surface.message", () => route(message.data, parts, life, decisions));
      if (isRead || message.data.type === "hello") act();
      else void read.then(() => isClosed || act());
    },
    settingsChanged: () => void shared.guard.attempt("settings.changed", () => life.settingsChanged()),
    tell: (text) => shared.talk.exploroo({ id: ports.clock.id("reply"), text }),
    openHook: (call) => courier.openHook(call),
    async close() {
      if (isClosed) return;
      isClosed = true;
      await ready;
      await life.close();
    },
  };
}
