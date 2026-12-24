/** The speech process. It loads one model, listens on its input, and ends when the hub closes that input. */
import { lineReader } from "../../platform/lines.js";
import { type FromEar, MOST_BYTES, ToEar } from "../messages.js";
import { Model } from "../pack-list.js";
import { Listener } from "./listener.js";
import { loadRecognizer } from "./recognizer.js";

/** Nothing about a failure is written anywhere, because it could quote what was said. The hub sees the end. */
const fail = () => process.exit(1);
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);
process.stdout.on("error", fail);

const [model, folder = ""] = process.argv.slice(2);
const say = (message: FromEar) => void process.stdout.write(`${JSON.stringify(message)}\n`);
const listener = new Listener(say);
const read = lineReader(
  () => MOST_BYTES,
  (value) => void listener.take(ToEar.parse(value)),
);
process.stdin.on("data", read);
process.stdin.on("end", () => process.exit(0));
await listener.start(await loadRecognizer(Model.parse(model), folder));
