/** A speech process. It loads one model, which listens or speaks, and ends when the hub closes its input. */
import { lineReader } from "../../platform/lines.js";
import { type FromEar, MOST_BYTES, ToEar } from "../messages.js";
import { Model } from "../pack-list.js";
import { Listener } from "./listener.js";
import { loadRecognizer } from "./recognizer.js";
import { Talker } from "./talker.js";
import { loadVoice } from "./voice.js";

/** Nothing about a failure is written anywhere, because it could quote what was said. The hub sees the end. */
const fail = () => process.exit(1);
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);
process.stdout.on("error", fail);

const [name, folder = ""] = process.argv.slice(2);
const model = Model.parse(name);
const say = (message: FromEar) => void process.stdout.write(`${JSON.stringify(message)}\n`);
const talker = new Talker(say);
const listener = new Listener(say);
const worker = model === "kokoro" ? talker : listener;
const read = lineReader(
  () => MOST_BYTES,
  (value) => void worker.take(ToEar.parse(value)),
);
process.stdin.on("data", read);
process.stdin.on("end", () => process.exit(0));
if (model === "kokoro") await talker.start(await loadVoice(folder));
else await listener.start(await loadRecognizer(model, folder));
