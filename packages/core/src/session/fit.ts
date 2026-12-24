/** Keeps every message under what a browser takes. A draft gives up its small pictures first, never its text. */
import { type Draft, type FromHub, LARGEST_TO_BROWSER, type PictureInfo } from "@exploroo/protocol";

const PATH_SHOWN = 20;
const encoder = new TextEncoder();

function fits(message: FromHub): boolean {
  const json = JSON.stringify(message);
  // A character takes three bytes at most, so most messages need no counting.
  if (json.length * 3 <= LARGEST_TO_BROWSER) return true;
  return json.length <= LARGEST_TO_BROWSER && encoder.encode(json).length <= LARGEST_TO_BROWSER;
}

const bare = ({ thumbnail: _thumbnail, ...rest }: PictureInfo): PictureInfo => rest;

/** Ever lighter copies. Thumbnails go one by one from the newest, and the path is shortened last. */
function lighter(draft: Draft): Draft[] {
  const { pictures } = draft;
  const copies = pictures.map((_, dropped) => {
    const keeps = pictures.length - 1 - dropped;
    return { ...draft, pictures: pictures.map((picture, at) => (at < keeps ? picture : bare(picture))) };
  });
  return [...copies, { ...draft, pictures: pictures.map(bare), path: draft.path.slice(-PATH_SHOWN) }];
}

/** The message as it can be sent, or nothing when even its lightest form is too large. */
export function fitForSurface(message: FromHub): FromHub | undefined {
  if (fits(message)) return message;
  if (message.type !== "draft") return undefined;
  for (const draft of lighter(message.draft)) {
    const light: FromHub = { type: "draft", draft };
    if (fits(light)) return light;
  }
  return undefined;
}
