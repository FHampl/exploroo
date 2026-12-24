/** Talks with the person in the terminal: plain text, a yes or no, and a key that is not shown while it is typed. */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { Refusal } from "../platform/index.js";

export interface Terminal {
  say(text?: string): void;
  /** Only `y` or `yes` counts as a yes. Without a person at the keyboard the answer is no. */
  agrees(question: string): Promise<boolean>;
  secret(question: string): Promise<string>;
  /** Is there a person who can answer? */
  readonly isInteractive: boolean;
}

const NOWHERE = new Writable({ write: (_part, _encoding, done) => done() });

function readLine(isShown: boolean): Promise<string> {
  const { stdin, stdout } = process;
  const lines = createInterface({
    input: stdin,
    output: isShown ? stdout : NOWHERE,
    terminal: stdin.isTTY === true,
  });
  return new Promise((resolve, reject) => {
    lines.once("line", (line) => {
      resolve(line);
      lines.close();
    });
    lines.once("SIGINT", () => lines.close());
    lines.once("close", () => reject(new Refusal("Stopped. Nothing was changed.")));
  });
}

export function systemTerminal(): Terminal {
  const isInteractive = process.stdin.isTTY === true && process.stdout.isTTY === true;
  return {
    isInteractive,
    say: (text = "") => void process.stdout.write(`${text}\n`),
    async agrees(question) {
      if (!isInteractive) return false;
      process.stdout.write(`${question} [y/N] `);
      return /^y(es)?$/i.test((await readLine(true)).trim());
    },
    async secret(question) {
      process.stdout.write(`${question} `);
      const answer = await readLine(false);
      process.stdout.write("\n");
      return answer.trim();
    },
  };
}
