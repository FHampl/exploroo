/** Where the fake tracker keeps files: it takes one file per link, and only the one the link was made for. */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

/** A file of an issue, as the tracker's tools name it. */
export interface Attachment {
  url: string;
  filename: string;
  contentType: string;
  size: number;
}

/** The file beside the tracker's log that says where its storage is. Without it, the tracker takes no files. */
const placeOf = (log: string) => `${log}.storage`;

export interface Storage {
  /** The files that arrived, by the address that the tracker keeps. */
  files: Map<string, { type: string; bytes: Buffer }>;
  /** Refuses every file while it is true. */
  isFull: boolean;
  /** How long it takes to answer. */
  slowMs: number;
  close(): Promise<void>;
}

export async function startStorage(log: string): Promise<Storage> {
  const storage: Storage = { files: new Map(), isFull: false, slowMs: 0, close: async () => {} };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://storage.test");
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const bytes = Buffer.concat(parts);
    const type = request.headers["content-type"] ?? "";
    await new Promise((resolve) => setTimeout(resolve, storage.slowMs));
    const isPromised =
      request.method === "PUT" &&
      url.searchParams.get("size") === String(bytes.length) &&
      url.searchParams.get("type") === type;
    if (!isPromised || storage.isFull) return void response.writeHead(403).end();
    storage.files.set(`https://files.test${url.pathname}`, { type, bytes });
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  writeFileSync(placeOf(log), `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  storage.close = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return storage;
}

export const attachedIn = (log: string): { issue_number: number; attachments: Attachment[] }[] =>
  existsSync(`${log}.attached`)
    ? readFileSync(`${log}.attached`, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

const say = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], isError });

/** Two tools, as hosted trackers have them: one gives a link for a file, the other puts the file on an issue. */
export function addUploads(server: McpServer, log: string, created: () => number): void {
  if (!existsSync(placeOf(log))) return;
  const place = readFileSync(placeOf(log), "utf8");
  const file = { filename: z.string().min(1), contentType: z.string(), size: z.number().int().positive() };
  const gives = "Gives a link to upload one file to with PUT, and what to attach it with.";
  server.registerTool("create_upload", { description: gives, inputSchema: file }, async (call) => {
    const path = `/${crypto.randomUUID()}/${encodeURIComponent(call.filename)}`;
    const query = new URLSearchParams({ size: String(call.size), type: call.contentType });
    const attachment = { url: `https://files.test${path}`, ...call };
    return say(JSON.stringify({ uploadUrl: `${place}${path}?${query}`, attachment }));
  });
  const takes = "Puts uploaded files on an issue that exists.";
  const inputSchema = {
    issue_number: z.number().int(),
    attachments: z.array(z.strictObject({ url: z.url(), ...file })).min(1),
  };
  server.registerTool("add_attachments", { description: takes, inputSchema }, async (call) => {
    if (call.issue_number > created()) return say("There is no such issue.", true);
    appendFileSync(`${log}.attached`, `${JSON.stringify(call)}\n`);
    return say(`Attached to issue ${call.issue_number}`);
  });
}
