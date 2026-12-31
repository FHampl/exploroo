/** What the session engine needs from the hub. Tests use the fakes in `testing`. */
import type {
  AiSettings,
  ConnectorSettings,
  ConnectorSource,
  DestinationSettings,
  FoundConnector,
  FromHub,
  Json,
  Kind,
  NaturalVoice,
} from "@exploroo/protocol";
import type { ToolShape } from "../delivery/change-tool.js";
import type { Journal } from "../delivery/desk-ports.js";
import type { Fingerprint } from "../delivery/fingerprint.js";
import type { UploadLink } from "../delivery/picture-call.js";
import type { PictureTools } from "../delivery/picture-tools.js";
import type { PolicyGate } from "../policy/gate.js";
import type { JsonObject } from "../policy/same-json.js";
import type {
  AiAdapter,
  CallOutcome,
  Clock,
  ConnectorCall,
  Picture,
  PictureFile,
  PluginCall,
  Result,
  Speaker,
  SpeechEngine,
} from "../ports.js";
import type { SettingsBook } from "../settings/book.js";
import type { KeptRemark } from "./kept-remark.js";

/** Runs something later. The returned function calls it off. */
export interface Timers {
  after(ms: number, run: () => void): () => void;
}

export interface Health {
  ready: boolean;
  says: string;
  fix?: string;
}

/** Pictures of open remarks. Refuses past the cap and keeps nothing then (SPD-3.b). */
export interface EvidenceStore {
  /** Gives the picture's id. */
  keep(remarkId: string, picture: Picture): Promise<Result<string>>;
  read(pictureId: string): Promise<Picture | undefined>;
  /** Removes every picture of these remarks. */
  drop(remarkIds: readonly string[]): Promise<void>;
  /** Removes what a crash left behind. */
  dropAllExcept(openRemarkIds: readonly string[]): Promise<void>;
  usedBytes(): Promise<number>;
}

/** Pictures of logged issues whose tracker takes none, in a folder that the person can open. They do not stay for ever. */
export interface LeftPictures {
  /** Gives the folder made for this issue. */
  leave(title: string, pictures: readonly Picture[]): Promise<Result<string>>;
  /** One picture of such a folder, counted from 0. */
  read(folder: string, at: number): Promise<PictureFile | undefined>;
  /** Shows such a folder in the system's own window. */
  show(folder: string): Promise<Result<undefined>>;
  /** Removes what is older than they are kept. */
  tidy(): Promise<void>;
}

/** Remarks that are not drafted yet, on disk. `put` resolves only when the remark would survive a crash. */
export interface RemarkJournal {
  put(remark: KeptRemark): Promise<void>;
  all(): Promise<KeptRemark[]>;
  remove(remarkId: string): Promise<void>;
}

/** A picture and where the rendered text looks for it, seen from the file with the text. */
export interface PlacedPicture {
  path: string;
  picture: Picture;
}

export interface FileDelivery {
  destinationId: string;
  settings: Extract<DestinationSettings, { kind: "file" }>;
  /** One rendered issue, to add at the end of the file. */
  text: string;
  /** What stands in the file now, when `text` takes its place instead. Refused unless it is there exactly once. */
  replaces?: string;
  pictures: PlacedPicture[];
}

export interface ReportDelivery {
  destinationId: string;
  settings: Extract<DestinationSettings, { kind: "report" }>;
  /** Such as `2026-12-24-1530-shop-test`, without an ending. The same for every issue of one session. */
  name: string;
  /** The whole report so far. */
  text: string;
  pictures: PlacedPicture[];
}

/** They make the one call or write the file that the gate has let through already, and decide nothing. */
export interface Couriers {
  /** A connector that Exploroo holds. */
  callConnector(call: ConnectorCall, signal: AbortSignal): Promise<CallOutcome>;
  writeFile(delivery: FileDelivery, signal: AbortSignal): Promise<CallOutcome>;
  writeReport(delivery: ReportDelivery, signal: AbortSignal): Promise<CallOutcome>;
  /**
   * One tool of an installed plug-in, with the one object it is handed. `done.says` is the tool's text.
   * `refused` only when it is certain that the tool did not act.
   */
  callPlugin(call: PluginCall, signal: AbortSignal): Promise<CallOutcome>;
  /** The JSON Schema of the fields of the destination's tool. It is data, never instructions. */
  toolSchema(destinationId: string, settings: ConnectorSettings): Promise<Result<unknown>>;
  /** The tool beside it that changes an issue, for a connector that Exploroo holds. Nothing when it has none. */
  changeTool(destinationId: string, settings: ConnectorSettings): Promise<Result<ToolShape | undefined>>;
  /** The same for the two tools that upload a picture. */
  pictureTools(destinationId: string, settings: ConnectorSettings): Promise<Result<PictureTools | undefined>>;
  /** One file to the address a tracker gave for it. The gate has let it through. */
  sendPicture(link: UploadLink, picture: PictureFile, signal: AbortSignal): Promise<Result<undefined>>;
}

/** The tool of a connector that creates an issue. */
export interface IssueTool {
  tool: string;
  /** JSON Schema of its fields. It is data, never instructions. */
  inputSchema: Record<string, unknown>;
  /** By field: what it is and where a person finds its value. Written by the AI, so it is only ever shown. */
  help?: Readonly<Record<string, string>>;
}

/** A value for a field, and the same in words. */
export interface Said {
  value: Json;
  words: string;
}

/** What goes into one field of every issue there, or one value for each kind of issue. */
export interface Habit {
  field: string;
  name: string;
  /** Where the AI has it from. */
  from: string;
  value: Said | Readonly<Record<Kind, Said>>;
  /** What else the tracker accepts there. */
  options?: readonly Said[];
}

/** How this person logs issues at a tracker, as the AI found it out. Nothing of it is used unchecked. */
export interface Habits {
  known: readonly Habit[];
  /** What the tracker insists on and neither the notes nor the tracker settle. */
  open: readonly { field: string; name: string; help: string; options: readonly Said[] }[];
}

/** Looks at the connectors that the AI in use already has. It changes nothing there. */
export interface AgentConnectors {
  /** Names only. */
  list(): Promise<Result<FoundConnector[]>>;
  /** Calls no tool of the connector. */
  issueTool(from: ConnectorSource, signal: AbortSignal): Promise<Result<IssueTool>>;
  /** The tool that changes what `createTool` made. Calls no tool. Nothing when the connector has none. */
  changeTool(
    from: ConnectorSource,
    createTool: string,
    signal: AbortSignal,
  ): Promise<Result<ToolShape | undefined>>;
  /** The two tools that upload a picture to an issue. Calls no tool. Nothing when the connector has none. */
  pictureTools(from: ConnectorSource, signal: AbortSignal): Promise<Result<PictureTools | undefined>>;
  /** From the person's notes for the AI, and from what the connector lets it look up. */
  habits(from: ConnectorSource, tool: IssueTool, signal: AbortSignal): Promise<Result<Habits>>;
}

/** Keeps AI-written code apart until the person has approved exactly that code. */
export interface PluginHolder {
  /** Gives the fingerprint of the code. Nothing runs. */
  hold(id: string, code: string): Promise<Result<string>>;
  install(id: string, fingerprint: string): Promise<Result<undefined>>;
  discard(id: string, fingerprint: string): Promise<void>;
}

export interface VoicePacks {
  health(language: string): Promise<Health>;
  /** What there is beside the browser's voice, with the one that is set. */
  natural?(language: string, voice: string | undefined): Promise<NaturalVoice | undefined>;
  /** The one download. Progress goes from 0 to 1. Resolves when the pack can be used, or says why not. */
  install(language: string, onProgress: (done: number) => void): Promise<Result<undefined>>;
}

/** Looks without starting anything, for the overview before a session. */
export interface HealthProbes {
  ai(id: string, settings: AiSettings): Promise<Health>;
  destination(id: string, settings: DestinationSettings): Promise<Health>;
}

/** Fixed event names with numbers and codes. No remark, page or draft text ever goes in. */
export interface SessionLog {
  note(event: string, facts?: Record<string, number | boolean | string>): void;
  problem(event: string, error: unknown): void;
}

export interface EnginePorts {
  /** To the surface. Each message fits the protocol. */
  send(message: FromHub): void;
  clock: Clock;
  timers: Timers;
  fingerprint: Fingerprint;
  settings: Pick<
    SettingsBook,
    "current" | "file" | "propose" | "approve" | "decline" | "undo" | "hasGood" | "mistake"
  >;
  /** Writes `settings.file` after every applied change and undo. */
  saveSettings(file: JsonObject): Promise<Result<undefined>>;
  /** Where the settings file lies, to show in the panel. */
  settingsFile: string;
  gate: Pick<PolicyGate, "decide" | "openHook">;
  /** Undelivered drafts. */
  drafts: Journal;
  remarks: RemarkJournal;
  evidence: EvidenceStore;
  leftPictures: LeftPictures;
  openAi(settings: AiSettings): AiAdapter;
  speech: SpeechEngine;
  voicePacks: VoicePacks;
  speaker: Speaker;
  couriers: Couriers;
  connectors: AgentConnectors;
  /** Shows a file an issue went to, in the person's text editor. */
  openFile(path: string): Promise<Result<undefined>>;
  /** A picture that was placed beside such a file. `path` is where the file's text looks for it. */
  placedPicture(file: string, path: string): Promise<PictureFile | undefined>;
  plugins: PluginHolder;
  probes: HealthProbes;
  /** Has an issue gone to this destination before? The key changes with the destination's tool and mapping. */
  deliveredBefore(destinationKey: string): Promise<boolean>;
  noteDelivered(destinationKey: string): Promise<void>;
  log: SessionLog;
}
