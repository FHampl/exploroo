/** Speaks MCP with a child process that Exploroo starts itself, so it gets the clean environment and ends with the hub. */
import { ReadBuffer, serializeMessage } from "@modelcontextprotocol/sdk/shared/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { type ProcessRequest, type RunningProcess, startProcess } from "./processes.js";
import { Refusal } from "./refusal.js";

const MAX_MESSAGE = 10_000_000;

export class StdioTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;
  readonly #request: ProcessRequest;
  readonly #incoming = new ReadBuffer({ maxBufferSize: MAX_MESSAGE });
  #child: RunningProcess | undefined;

  constructor(request: ProcessRequest) {
    this.#request = request;
  }

  async start(): Promise<void> {
    const child = await startProcess(this.#request);
    this.#child = child;
    child.output.on("data", (part: Buffer) => this.#read(part));
    void child.ended.then(() => {
      this.#child = undefined;
      this.onclose?.();
    });
  }

  #read(part: Buffer): void {
    try {
      this.#incoming.append(part);
    } catch {
      this.onerror?.(new Refusal("The connector sent a message that is too large."));
      void this.close();
      return;
    }
    for (let more = true; more; ) more = this.#readOne();
  }

  /** A line that is not MCP, such as a greeting, is skipped. */
  #readOne(): boolean {
    try {
      const message = this.#incoming.readMessage();
      if (message) this.onmessage?.(message);
      return message !== null;
    } catch {
      this.onerror?.(new Refusal("The connector sent something that is not a message."));
      return true;
    }
  }

  async send(message: JSONRPCMessage): Promise<void> {
    const input = this.#child?.input;
    if (!input?.writable) throw new Refusal("The connector has ended.");
    await new Promise<void>((resolve, reject) => {
      input.write(serializeMessage(message), (error) =>
        error ? reject(new Refusal("The connector has ended.")) : resolve(),
      );
    });
  }

  async close(): Promise<void> {
    await this.#child?.stop();
  }
}
