/** What this computer can do for speech: whether the engine exists for it, and how much memory it has. */
import { createRequire } from "node:module";
import { totalmem } from "node:os";
import { SYSTEM } from "../platform/index.js";

export interface Machine {
  canListen: boolean;
  /** Bytes. */
  memory: number;
}

const NAMES = { mac: "darwin", windows: "win", linux: "linux" };

/** The native part is a package of its own for each system, and npm leaves it out where there is none. */
function hasEngine(): boolean {
  try {
    const engine = createRequire(import.meta.url).resolve("sherpa-onnx-node");
    createRequire(engine).resolve(`sherpa-onnx-${NAMES[SYSTEM]}-${process.arch}/package.json`);
    return true;
  } catch {
    return false;
  }
}

export const thisMachine = (): Machine => ({ canListen: hasEngine(), memory: totalmem() });
