/** What the core needs from the outside. The hub implements these; tests use the fakes in the testkit. */
import type {
  ConnectorSettings,
  Draft,
  EvidenceMessage,
  NeedMessage,
  PluginSettings,
  Step,
  ToolName,
  Trouble,
} from "@exploroo/protocol";

export type Result<T> = { ok: true; value: T } | { ok: false; problem: string; fix?: string };

/** An AI's answer to a tool call. Pictures travel beside the text, never inside it. */
export interface ToolAnswer {
  ok: boolean;
  text: string;
  picture?: Picture;
}

export interface Picture {
  format: "image/png" | "image/jpeg";
  /** Base64, at the screen's own resolution. */
  data: string;
  width: number;
  height: number;
  /** The copy for an AI, when `data` is larger than it may get (CTX-3.c). */
  forAi?: { data: string; width: number; height: number } | undefined;
}

/** The bytes of a stored picture, as a file has them. */
export type PictureFile = Pick<Picture, "format" | "data">;

/** The nine tools, as an adapter calls them. Input is checked here, not in the adapter. */
export interface ToolHost {
  call(name: ToolName, input: unknown): Promise<ToolAnswer>;
}

export interface AiPrompt {
  remarkId: string;
  /** The context card. Already masked. */
  card: string;
  picture?: Picture;
}

export type AiEvent = { type: "text"; text: string } | { type: "failed"; problem: string; fix?: string };

/** What a tracker calls an issue, as it said when it made it: `id`, `key`, `number` and the like. */
export type IssueNames = Readonly<Record<string, string | number>>;

/** The one call a delivery makes, with every field filled from the approved draft. */
export interface ConnectorCall {
  destinationId: string;
  settings: ConnectorSettings;
  tool: string;
  fields: Record<string, unknown>;
  /** Set when the call changes an issue that is there already. */
  isChange?: boolean;
  /** Set for a call that uploads a picture. Its outcome then holds what the tool answered, whole. */
  step?: "picture";
}

/** A picture as a plug-in gets it. `data` is base64. The preview shows the picture without it. */
export interface PluginPicture {
  name: string;
  type: Picture["format"];
  width: number;
  height: number;
  data?: string;
}

/** With a remark: the person's words and the place. With an issue: its text too, and the link once it is logged. */
export type PluginDraft = Pick<Draft, "remarkIds" | "words" | "place"> &
  Partial<Pick<Draft, "id" | "text" | "link">>;

/** The one object a plug-in's tool is handed. Only what the plug-in was granted is ever in it (CUS-3.b). */
export interface PluginMaterial {
  draft?: PluginDraft;
  journey?: Step[];
  trouble?: Trouble[];
  pictures?: PluginPicture[];
}

/** One call of one tool of an installed plug-in. The hub runs only code with the fingerprint in `settings`. */
export interface PluginCall {
  pluginId: string;
  settings: PluginSettings;
  tool: string;
  material: PluginMaterial;
}

/** `unknown` means the call left and no answer came back. It is never repeated on its own. */
export type CallOutcome =
  /** `issue` holds every name that was found, also in the link. `said` holds only those of the answer itself. */
  | { status: "done"; link?: string; says: string; issue?: IssueNames; said?: IssueNames; data?: unknown }
  /** `answer` is there when the destination itself refused: its own words, at full length. */
  | { status: "refused"; problem: string; answer?: string }
  | { status: "unknown"; problem: string };

export interface AiHealth {
  ready: boolean;
  says: string;
  fix?: string;
  /** Does this AI ask before each tool call? Without that, approval is not enforced for its own connectors. */
  asksBeforeTools: boolean;
}

/** One way to reach an AI. It never approves a tool call and never changes a setting. */
export interface AiAdapter {
  start(session: { instructions: string; tools: ToolHost }): Promise<AiHealth>;
  /** Ends when the AI has finished with this remark. Aborting stops the AI's work on it. */
  send(prompt: AiPrompt, signal: AbortSignal): AsyncIterable<AiEvent>;
  /** Only for connectors held by the agent. Lets through this one call and nothing else. */
  callConnector?(call: ConnectorCall, signal: AbortSignal): Promise<CallOutcome>;
  stop(): Promise<void>;
}

/** Turns sound into text on this device. */
export interface SpeechEngine {
  listen(onWords: (heard: Heard) => void): SpeechStream;
  /**
   * A session started on a surface with a microphone. The engine may load its model now, so the first spoken
   * remark does not wait for it. Nothing is loaded before this: not at the hub's start, not when health is asked.
   */
  prepare?(): Promise<void>;
}

export interface SpeechStream {
  /** 16 kHz mono signed 16-bit samples. */
  hear(samples: Int16Array): void;
  finish(): Promise<Heard>;
  cancel(): void;
}

export interface Heard {
  text: string;
  /** Milliseconds since the remark began. */
  words: { text: string; start: number; end: number }[];
  final: boolean;
}

/** Says a reply aloud. Resolves when it ends or is interrupted. */
export interface Speaker {
  say(text: string): Promise<void>;
  hush(): void;
}

/** Asks the surface for something only it can see. */
export interface SurfaceEye {
  need(message: DistributiveOmit<NeedMessage, "type" | "id">): Promise<EvidenceMessage>;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export interface Clock {
  now(): number;
  id(prefix: string): string;
}
