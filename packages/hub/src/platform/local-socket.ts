/** A private line between the hub and a small process an agent starts. No port, and a token that works once. */
import { createHash, randomBytes } from "node:crypto";
import { chmod, mkdtemp } from "node:fs/promises";
import { createConnection, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { listFolder, makePrivateFolder, remove } from "./files.js";
import { lineReader, writeLine } from "./lines.js";
import { SYSTEM } from "./paths.js";
import { Refusal } from "./refusal.js";

const MAX_MESSAGE = 30_000_000;
const MAX_GREETING = 1000;
const GREETING_MS = 3000;
/** The shortest limit of the systems, on macOS, is 104 bytes with the closing zero. */
const MAX_ADDRESS = 103;
const Greeting = z.strictObject({ token: z.string().max(200) });
const Welcome = z.strictObject({ welcome: z.literal(true) });

export interface LocalLine {
  send(message: unknown): Promise<void>;
  /** One listener. What it gets is unchecked: parse it with its schema. */
  onMessage(listener: (message: unknown) => void): void;
  readonly closed: Promise<void>;
  close(): void;
}

export interface LocalSocket {
  readonly address: string;
  /** Lets in one connection, once. `onLine` gets it. `cancel` takes the token back. */
  invite(onLine: (line: LocalLine) => void): { address: string; token: string; cancel(): void };
  close(): Promise<void>;
}

const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

/** Messages wait until someone listens, so none is lost between the greeting and the first listener. */
function lineOver(socket: Socket) {
  const waiting: unknown[] = [];
  let listener: ((message: unknown) => void) | undefined;
  const closed = new Promise<void>((resolve) => socket.once("close", () => resolve()));
  const line: LocalLine = {
    send: (message) => writeLine(socket, message, MAX_MESSAGE),
    onMessage(next) {
      listener = next;
      for (const message of waiting.splice(0)) next(message);
    },
    closed,
    close: () => void socket.end(),
  };
  const deliver = (message: unknown) => (listener ? listener(message) : void waiting.push(message));
  return { line, deliver };
}

/** Reads the first message with `greet`, then hands every later one to the line. */
function converse(socket: Socket, greet: (first: unknown, line: LocalLine) => boolean): void {
  const { line, deliver } = lineOver(socket);
  let known = false;
  const late = setTimeout(() => socket.destroy(), GREETING_MS);
  const read = lineReader(
    () => (known ? MAX_MESSAGE : MAX_GREETING),
    (value) => {
      if (known) return deliver(value);
      known = greet(value, line);
      if (!known) throw new Refusal("The connection was refused.");
      clearTimeout(late);
    },
  );
  socket.on("data", (part: Buffer) => {
    try {
      if (!socket.destroyed) read(part);
    } catch {
      socket.destroy();
    }
  });
  socket.on("error", () => socket.destroy());
  socket.once("close", () => clearTimeout(late));
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function newAddress(folder: string): Promise<string> {
  const name = `hub-${process.pid}-${randomBytes(4).toString("hex")}.sock`;
  if (SYSTEM === "windows") return `\\\\.\\pipe\\exploroo-${randomBytes(16).toString("hex")}`;
  await makePrivateFolder(folder);
  for (const entry of await listFolder(folder)) {
    const owner = /^hub-(\d+)-/.exec(entry.name)?.[1];
    if (owner && !isAlive(Number(owner))) await remove(join(folder, entry.name));
  }
  const address = join(folder, name);
  if (Buffer.byteLength(address) <= MAX_ADDRESS) return address;
  return join(await mkdtemp(join(tmpdir(), "exploroo-")), "hub.sock");
}

export async function openLocalSocket(folder: string): Promise<LocalSocket> {
  const address = await newAddress(folder);
  const invited = new Map<string, (line: LocalLine) => void>();
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    converse(socket, (first, line) => {
      const greeting = Greeting.safeParse(first);
      const key = greeting.success ? fingerprint(greeting.data.token) : "";
      const onLine = invited.get(key);
      if (!onLine) return false;
      invited.delete(key);
      void line.send({ welcome: true }).catch(() => socket.destroy());
      onLine(line);
      return true;
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", () => reject(new Refusal("The local connection for the AI could not be opened.")));
    server.listen(address, resolve);
  });
  if (SYSTEM !== "windows") await chmod(address, 0o600);
  return {
    address,
    invite(onLine) {
      const token = randomBytes(32).toString("base64url");
      invited.set(fingerprint(token), onLine);
      return { address, token, cancel: () => void invited.delete(fingerprint(token)) };
    },
    async close() {
      invited.clear();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (SYSTEM !== "windows") await remove(address.endsWith("/hub.sock") ? join(address, "..") : address);
    },
  };
}

/** For the small process on the other end. Refused when the token is wrong or was used before. */
export async function joinLocalSocket(address: string, token: string): Promise<LocalLine> {
  const socket = createConnection(address);
  return new Promise((resolve, reject) => {
    const refused = () => reject(new Refusal("Exploroo refused the connection.", "Start the session again."));
    socket.once("close", refused);
    converse(socket, (first, line) => {
      if (!Welcome.safeParse(first).success) return false;
      resolve(line);
      return true;
    });
    socket.once("connect", () => writeLine(socket, { token }, MAX_GREETING).catch(refused));
  });
}
