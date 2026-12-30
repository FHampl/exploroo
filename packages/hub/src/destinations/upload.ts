/** Sends one picture to the address that a tracker gave for it. The gate has let that address through already. */
import type { PictureFile, Result, UploadLink } from "@exploroo/core";
import { createOutbound, hostOf, Refusal } from "../platform/index.js";

/** Nothing that names the address: whoever reads it could write over the picture. */
export async function sendPicture(
  { address, headers }: UploadLink,
  { data }: PictureFile,
  signal: AbortSignal,
): Promise<Result<undefined>> {
  try {
    const host = hostOf(address);
    const send = createOutbound(() => [host]);
    const response = await send(address, {
      method: "PUT",
      headers,
      body: Buffer.from(data, "base64"),
      signal,
    });
    void response.body?.cancel();
    if (response.ok) return { ok: true, value: undefined };
    return {
      ok: false,
      problem: `The storage of the tracker did not take the picture (${response.status}).`,
    };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, problem: error.message };
    return { ok: false, problem: "The storage of the tracker could not be reached." };
  }
}
