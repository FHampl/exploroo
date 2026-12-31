/** Sends one picture to the address that a tracker gave for it. The gate has let that address through already. */
import type { PictureFile, Result, UploadLink } from "@exploroo/core";
import { putFile, Refusal } from "../platform/index.js";

const WITHIN_MS = 60_000;

/** Nothing that names the address: whoever reads it could write over the picture. */
export async function sendPicture(
  { address, headers }: UploadLink,
  { data }: PictureFile,
  stopped: AbortSignal,
): Promise<Result<undefined>> {
  const signal = AbortSignal.any([stopped, AbortSignal.timeout(WITHIN_MS)]);
  try {
    const status = await putFile({ address, headers, bytes: Buffer.from(data, "base64"), signal });
    if (status >= 200 && status < 300) return { ok: true, value: undefined };
    return { ok: false, problem: `The storage of the tracker did not take the picture (${status}).` };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, problem: error.message };
    return { ok: false, problem: "The storage of the tracker could not be reached." };
  }
}
