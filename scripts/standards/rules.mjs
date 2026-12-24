/** The rules no off-the-shelf linter knows: what each package may touch, and where. */

export const LIMITS = { source: 250, test: 350 };

const NODE = /^node:/;
const RELATIVE = /^\.{1,2}\//;

/** What each package may import. The first folder that matches a file wins. */
export const IMPORTS = [
  { folder: "packages/protocol/src", allow: [RELATIVE, /^zod/], why: "The protocol is schemas only." },
  {
    folder: "packages/core/src",
    allow: [RELATIVE, /^@exploroo\/protocol/, /^zod/],
    why: "The core does no input or output, so it runs under test without a browser or an AI. Move I/O to packages/hub.",
  },
  {
    folder: "packages/extension/src/page",
    allow: [RELATIVE],
    why: "The in-page layer has no dependencies at all. Use `import type` for shared types.",
  },
  {
    folder: "packages/extension/src",
    allow: [RELATIVE, /^@exploroo\/protocol/, /^preact/, /^@preact\/signals/],
    why: "The extension captures and shows. Decisions belong to the hub.",
  },
  {
    folder: "packages/hub/src",
    allow: [
      RELATIVE,
      NODE,
      /^@exploroo\/(protocol|core)/,
      /^zod/,
      /^@modelcontextprotocol\/sdk/,
      /^@agentclientprotocol\//,
      /^@anthropic-ai\/sdk/,
      /^openai/,
      /^sherpa-onnx-node/,
    ],
    why: "A new hub dependency needs a decision record in docs/decisions.",
  },
];

/** Powers that live in one place. A match anywhere else in the shipped code fails. */
export const ONLY_HERE = [
  {
    name: "network calls",
    pattern: /\bfetch\(|from "node:(https?|net|tls|dgram)"|new WebSocket\(|XMLHttpRequest/,
    allowed: ["packages/hub/src/platform/outbound", "packages/hub/src/platform/local-socket"],
    fix: "Go through packages/hub/src/platform/outbound, which holds the allow-list (SEC-3).",
  },
  {
    name: "starting processes",
    pattern: /from "node:child_process"/,
    allowed: ["packages/hub/src/platform/"],
    fix: "Use packages/hub/src/platform/processes.",
  },
  {
    name: "writing to disk",
    pattern: /from "node:fs(\/promises)?"/,
    allowed: ["packages/hub/src/platform/", "packages/hub/src/cli/"],
    fix: "Use packages/hub/src/platform/files, which knows the cap and the private file modes (SEC-9).",
  },
  {
    name: "operating system checks",
    pattern: /process\.platform|os\.platform\(/,
    allowed: ["packages/hub/src/platform/", "packages/hub/src/cli/"],
    fix: "Put the difference behind packages/hub/src/platform.",
  },
  {
    name: "code from text",
    pattern: /\beval\(|new Function\(|\.innerHTML\s*=|dangerouslySetInnerHTML/,
    allowed: [],
    fix: "Build nodes, never markup from text. Page text is data (SEC-6).",
  },
];

export const TRACKER_NAMES = /\b(jira|linear\.app|asana|trello)\b/i;
export const COLOUR = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/i;
export const FONT = /font-family:\s*(?!var\(|inherit)/i;
export const EMOJI = /\p{Extended_Pictographic}/u;
export const TOKENS = "packages/extension/src/design/";
