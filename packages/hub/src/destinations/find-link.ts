/** Finds the new issue's address in whatever a connector answers, without knowing any connector. */
const KEYS = [
  "permalink",
  "html_url",
  "weburl",
  "web_url",
  "issueurl",
  "issue_url",
  "browseurl",
  "url",
  "link",
  "href",
  "uri",
];
const ADDRESS = /https?:\/\/[^\s<>"'`\\]+/g;
const MAX_LINK = 2000;

/** Only a plain web address may become a link in the panel. */
function plainLink(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > MAX_LINK || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  const isWeb = url.protocol === "https:" || url.protocol === "http:";
  return isWeb && !url.username && !url.password ? value : undefined;
}

/** All objects of an answer, the outermost first. */
function objectsIn(answer: unknown): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  let level: unknown[] = [answer];
  for (let depth = 0; depth < 5 && level.length > 0 && found.length < 500; depth++) {
    const objects = level.flat().filter((one) => typeof one === "object" && one !== null);
    found.push(...(objects as Record<string, unknown>[]));
    level = objects.flatMap((one) => Object.values(one as object));
  }
  return found;
}

function linkInData(answer: unknown, sent: string): string | undefined {
  for (const object of objectsIn(answer)) {
    const byKey = new Map(Object.entries(object).map(([key, value]) => [key.toLowerCase(), value]));
    for (const key of KEYS) {
      const link = plainLink(byKey.get(key));
      if (link && !sent.includes(link)) return link;
    }
  }
  return undefined;
}

function linkInText(text: string, sent: string): string | undefined {
  return [...text.matchAll(ADDRESS)]
    .map(([address]) => address.replace(/[.,;:!?)\]}*_]+$/, ""))
    .find((address) => plainLink(address) && !sent.includes(address));
}

function asJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Looks in structured data first, then in JSON given as text, then in plain text. An address that was in the issue
 * itself, such as the tested page, is an echo and does not count.
 */
export function findLink(
  structured: unknown,
  texts: string[],
  fields: Record<string, unknown>,
): string | undefined {
  const sent = JSON.stringify(fields);
  const data = [structured, ...texts.map(asJson)].filter((one) => typeof one === "object" && one !== null);
  for (const answer of data) {
    const link = linkInData(answer, sent);
    if (link) return link;
  }
  for (const text of texts) {
    const link = linkInText(text, sent);
    if (link) return link;
  }
  return undefined;
}
