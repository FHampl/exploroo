/** The six messages a surface sends to the hub. */
import { z } from "zod";
import { DraftText } from "./draft.js";
import { Place, Step, Trouble, View } from "./journey.js";
import { SettingChange } from "./settings.js";
import { Mark, Target } from "./target.js";
import { ConnectorSource } from "./trackers.js";

const Id = z.string().min(1).max(100);
const Base64 = z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/);

export const Abilities = z.strictObject({
  console: z.boolean(),
  network: z.boolean(),
  picture: z.boolean(),
  outline: z.boolean(),
  microphone: z.boolean(),
});
export type Abilities = z.infer<typeof Abilities>;

export const Hello = z.strictObject({
  type: z.literal("hello"),
  version: z.literal(1),
  surface: z.strictObject({ kind: z.string().max(40), name: z.string().max(100), abilities: Abilities }),
});

export const Session = z.discriminatedUnion("action", [
  z.strictObject({ type: z.literal("session"), action: z.literal("start"), place: Place, view: View }),
  z.strictObject({ type: z.literal("session"), action: z.literal("stop") }),
]);

export const Journey = z.strictObject({
  type: z.literal("journey"),
  steps: z.array(Step).max(50),
  trouble: z.array(Trouble).max(50),
});

const remark = <P extends string, S extends z.ZodRawShape>(phase: P, shape: S) =>
  z.strictObject({ type: z.literal("remark"), id: Id, phase: z.literal(phase), ...shape });

export const Remark = z.discriminatedUnion("phase", [
  remark("begin", {
    mode: z.enum(["voice", "text"]),
    at: z.number(),
    place: Place,
    view: View,
    /** Set when this answers a question or corrects a draft. */
    about: z.strictObject({ kind: z.enum(["ask", "draft"]), id: Id }).optional(),
  }),
  // 16 kHz mono signed 16-bit samples. The only message that carries sound, and it ends at the speech engine.
  remark("audio", { sequence: z.number().int().min(0), samples: Base64.max(400_000) }),
  remark("mark", { mark: Mark }),
  // The element the pointer rests on while you talk, so "this" works without a click.
  remark("rest", { at: z.number().min(0), target: Target }),
  remark("end", { at: z.number(), text: z.string().max(8000).optional() }),
  remark("cancel", {}),
  // The microphone stays on: the hub cuts this remark at the next pause.
  remark("listen", {}),
]);

const evidence = <K extends string, S extends z.ZodRawShape>(kind: K, shape: S) =>
  z.strictObject({
    type: z.literal("evidence"),
    kind: z.literal(kind),
    needId: Id.optional(),
    remarkId: Id.optional(),
    ...shape,
  });

export const Evidence = z.discriminatedUnion("kind", [
  evidence("picture", {
    format: z.enum(["image/png", "image/jpeg"]),
    /** At the screen's own resolution. */
    data: Base64.max(20_000_000),
    width: z.number(),
    height: z.number(),
    /** The copy for an AI, in the same format. Only when `data` is longer than the need asked for (CTX-3.c). */
    forAi: z.strictObject({ data: Base64.max(8_000_000), width: z.number(), height: z.number() }).optional(),
    thumbnail: z.string().max(60_000).optional(),
    /** How many sensitive fields were painted over. */
    masked: z.number().int().min(0),
  }),
  evidence("outline", { outline: z.array(z.string().max(300)).max(400) }),
  evidence("element", { target: Target }),
  evidence("missing", { reason: z.string().max(300) }),
]);

const decision = <A extends string, S extends z.ZodRawShape>(action: A, shape: S) =>
  z.strictObject({ type: z.literal("decision"), action: z.literal(action), ...shape });

const Approved = z.strictObject({ id: Id, fingerprint: z.string() });

/** The person said it aloud, so the outcome is said too. */
const spoken = z.literal(true).optional();

/** Made in the panel by a click, a key press or a spoken order, never by the tested page or the AI. */
export const Decision = z.discriminatedUnion("action", [
  decision("approve", { drafts: z.array(Approved).min(1).max(50), spoken }),
  decision("edit", { draftId: Id, text: DraftText }),
  decision("merge", { draftIds: z.array(Id).min(2).max(10) }),
  /** A spoken order that was not carried out, and why. The person is told, and nothing has happened. */
  decision("pass", { why: z.enum(["page-sound", "not-shown", "changed", "not-ready"]) }),
  decision("dismiss", { draftIds: z.array(Id).min(1).max(50), spoken }),
  decision("answer", { askId: Id, allow: z.boolean() }),
  decision("change", { changes: z.array(SettingChange).min(1).max(20) }),
  decision("undo", { changeId: Id }),
  decision("retry", { remarkId: Id }),
  /** Throws away a remark that could not be drafted, with its evidence. */
  decision("forget", { remarkId: Id }),
  /** The one download that needs the person's click. */
  decision("install-voice", {}),
  /** The person's new text for a logged issue. Saving it is their yes, so it goes to where the issue is. */
  decision("change-issue", { draftId: Id, text: DraftText }),
  /** Their yes to the exact call, for the first change in a tracker. */
  decision("send-change", { draftId: Id, fingerprint: z.string() }),
  /** Lets go of a change that was not sent or did not arrive. */
  decision("drop-change", { draftId: Id }),
  /** Looks which tool of the tracker changes an issue. Calls nothing, and asks the person before it is used. */
  decision("learn-changes", { draftId: Id }),
  /** Shows the file a logged draft went to. The hub takes the path from its own record, never from here. */
  decision("open", { draftId: Id }),
  /** Shows the folder with the pictures of a logged draft. The hub knows which one that is. */
  decision("show-pictures", { draftId: Id }),
  /** Uploads the pictures of a logged draft to its tracker. The first time it looks how, and asks the person. */
  decision("send-pictures", { draftId: Id }),
  /** Asks for one picture of a draft, to look at it here. Answered with `picture` messages. */
  decision("see-picture", { draftId: Id, pictureId: Id }),
  /** What the person chose for fields that a tracker refused the issue over. `option` counts from 0 in its list. */
  decision("fill", {
    draftId: Id,
    values: z
      .array(
        z.strictObject({
          field: z.string().min(1).max(200),
          option: z.number().int().min(0).optional(),
          text: z.string().max(2000).optional(),
        }),
      )
      .min(1)
      .max(20),
  }),
  /** Puts a test issue for the tracker in use on the desk. It leaves like any other, with an approval. */
  decision("test-destination", {}),
  /** Which connectors does the AI in use have? Answered with `trackers`. */
  decision("find-trackers", {}),
  /** Reads which tool of this connector creates an issue. Nothing is called and nothing is saved. */
  decision("read-tracker", { from: ConnectorSource }),
]);
export type Decision = z.infer<typeof Decision>;

export const FromSurface = z.union([Hello, Session, Journey, Remark, Evidence, Decision]);
export type FromSurface = z.infer<typeof FromSurface>;
export type RemarkMessage = z.infer<typeof Remark>;
export type EvidenceMessage = z.infer<typeof Evidence>;
