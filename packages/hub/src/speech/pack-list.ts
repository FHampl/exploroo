/** The voice packs Exploroo can use, each pinned to one commit, with the size and checksum of every file. */
import { z } from "zod";

export const Model = z.enum(["parakeet", "moonshine", "kokoro"]);
export type Model = z.infer<typeof Model>;

export interface PackFile {
  name: string;
  address: string;
  bytes: number;
  sha256: string;
}

export interface Pack {
  /** Also the name of its folder. */
  id: string;
  model: Model;
  commit: string;
  languages: readonly string[];
  /** Memory a computer should have, in bytes. */
  memory: number;
  /** One line for the person, shown before the download and wherever the pack is named. */
  credit: string;
  /** Kept beside the files, as the licence asks. */
  notice: string;
  files: readonly PackFile[];
}

const files = (base: string, list: [name: string, bytes: number, sha256: string][]): PackFile[] =>
  list.map(([name, bytes, sha256]) => ({ name, address: `${base}/${name}`, bytes, sha256 }));

const SOURCE = "https://huggingface.co";
const PARAKEET = "1b9656b62082e659d631466eedad15e7fa75b2e0";
const MOONSHINE = "8f4d6c58c03d40bcea40043bb7120a878f2bbef6";
const KOKORO = "f7b96bb6bef5c5da4d3aa4f4e0498fbbf62dc78b";
const EUROPEAN = "bg cs da de el en es et fi fr hr hu it lt lv mt nl pl pt ro ru sk sl sv uk".split(" ");

/** For listening, the best first. The first one that fits the language and the computer is offered. */
export const PACKS: readonly Pack[] = [
  {
    id: "parakeet-v3",
    model: "parakeet",
    commit: PARAKEET,
    languages: EUROPEAN,
    memory: 12e9,
    credit: "Parakeet TDT 0.6B v3 by NVIDIA, licensed under CC BY 4.0.",
    notice: `Parakeet TDT 0.6B v3 by NVIDIA
https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3

Licensed under the Creative Commons Attribution 4.0 International licence (CC BY 4.0).
https://creativecommons.org/licenses/by/4.0/

Changed: converted to ONNX and reduced to 8-bit numbers by the sherpa-onnx project.
https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8

The model comes without any warranty. NVIDIA does not endorse Exploroo.
`,
    files: files(`${SOURCE}/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/${PARAKEET}`, [
      ["tokens.txt", 93_939, "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"],
      ["joiner.int8.onnx", 6_355_277, "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98"],
      ["decoder.int8.onnx", 11_845_274, "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5"],
      ["encoder.int8.onnx", 653_312_901, "75746d7d8c3c386eb12e4a853f97bc821c577f2635aba078777ed3466c5dfd2f"],
    ]),
  },
  {
    id: "moonshine-base-en",
    model: "moonshine",
    commit: MOONSHINE,
    languages: ["en"],
    memory: 0,
    credit: "Moonshine Base English by Moonshine AI, licensed under the MIT License.",
    notice: `Moonshine Base English by Moonshine AI
https://github.com/moonshine-ai/moonshine

The English models are released under the MIT License. Its text is in LICENSE, section 1.

Converted for the sherpa-onnx project:
https://huggingface.co/csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27
`,
    files: files(
      `${SOURCE}/csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27/resolve/${MOONSHINE}`,
      [
        ["LICENSE", 13_344, "6148d7574a6554b7379b633cfd4c4fe5840c3f548d13bc83e00b52dc6fa00abd"],
        ["tokens.txt", 549_350, "2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049"],
        ["encoder_model.ort", 31_326_816, "7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf"],
        [
          "decoder_model_merged.ort",
          109_424_400,
          "d9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d",
        ],
      ],
    ),
  },
];

/** For speaking. Its list of words is the pack's own, so nothing of espeak-ng, which is GPL, is needed. */
export const SPEAKING: readonly Pack[] = [
  {
    id: "kokoro-v1",
    model: "kokoro",
    commit: KOKORO,
    languages: ["en"],
    memory: 12e9,
    credit: "Kokoro 82M by hexgrad, licensed under the Apache License 2.0.",
    notice: `Kokoro 82M v1.0 by hexgrad
https://huggingface.co/hexgrad/Kokoro-82M

Licensed under the Apache License, Version 2.0. Its text is in LICENSE.

Changed: converted to ONNX by the sherpa-onnx project.
https://huggingface.co/csukuangfj/kokoro-multi-lang-v1_0
`,
    files: files(`${SOURCE}/csukuangfj/kokoro-multi-lang-v1_0/resolve/${KOKORO}`, [
      ["LICENSE", 11_358, "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"],
      ["tokens.txt", 687, "6ebb6bb288f20f3ae8d004d3c2ca27697da27c037d75e81a60e2a6a663f95425"],
      ["lexicon-us-en.txt", 5_956_885, "7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14"],
      ["voices.bin", 28_200_960, "1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29"],
      ["model.onnx", 325_560_556, "b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11"],
    ]),
  },
];

export const bytesOf = (pack: Pack) => pack.files.reduce((sum, { bytes }) => sum + bytes, 0);
