/** Speaks the messages of the speech process without a model. The folder it is given says how it behaves. */
import { createInterface } from "node:readline";

const how = process.argv.at(-1);
const heard = new Map();
const say = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

/** Its words are its process number and how many samples of the remark arrived. */
const tell = (id, final) => {
  const text = `${process.pid} ${heard.get(id)}`;
  say({ type: "heard", id, text, words: [{ text, start: 0, end: 100 }], final });
};

function take({ type, id, samples, text }) {
  if (type === "speak") {
    if (how === "crash") process.exit(7);
    say({ type: "sound", id, samples: Buffer.from(text).toString("base64") });
    if (how !== "hang") say({ type: "sound", id, samples: "", end: "done" });
  }
  if (type === "begin") heard.set(id, 0);
  if (type === "audio") {
    heard.set(id, heard.get(id) + Buffer.from(samples, "base64").length / 2);
    tell(id, false);
  }
  if (type !== "end" || how === "hang") return;
  if (how === "crash") process.exit(7);
  tell(id, true);
}

if (how === "never-ready") process.exit(1);
setTimeout(
  () => {
    say({ type: "ready" });
    createInterface({ input: process.stdin }).on("line", (line) => take(JSON.parse(line)));
  },
  how === "slow" ? 400 : 0,
);
process.stdin.on("end", () => process.exit(0));
