/** What the product promises about its own code: no tracker by name, one door to the network, no host in the manifest. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");
const inProduct = (path: string) =>
  /^packages\/(protocol|core|hub|extension)\/(src\/.*\.(ts|tsx|css|html)|[^/]*\.(json|html))$/.test(path) &&
  !/\.test\.tsx?$|\/testing\//.test(path);
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const product = git("ls-files", "--cached", "--others", "--exclude-standard", "packages")
  .filter((path) => inProduct(path) && existsSync(join(ROOT, path)))
  .map((path) => ({ path, text: readFileSync(join(ROOT, path), "utf8") }));

/** Each file and line that matches, to read in a failure. */
const linesWith = (pattern: RegExp) =>
  product.flatMap(({ path, text }) =>
    text.split("\n").flatMap((line) => (pattern.test(line) ? [`${path}: ${line.trim().slice(0, 120)}`] : [])),
  );
const filesWith = (pattern: RegExp) =>
  product.filter(({ text }) => pattern.test(text)).map(({ path }) => path);

test("[CHO-2.d] no code in the product names a tracker", () => {
  expect(product.length).toBeGreaterThan(100);
  const names =
    /\b(jira|atlassian|gitlab|asana|trello|youtrack|clickup|bugzilla|redmine|linear\.app|azure devops|github issues?)\b/i;
  expect(linesWith(names)).toEqual([]);
});

test("[SEC-3.b] the manifest lists no remote host, and one file opens connections", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "packages/extension/manifest.json"), "utf8"));
  expect(manifest.host_permissions).toBeUndefined();
  expect(manifest.externally_connectable).toBeUndefined();
  // Which sites may be tested is asked at run time. No site is named.
  expect(manifest.optional_host_permissions).toEqual(["http://*/*", "https://*/*"]);
  expect(manifest.content_security_policy.extension_pages).toContain("connect-src 'self'");
  const connects =
    /\bfetch\(|XMLHttpRequest|new WebSocket|new EventSource|sendBeacon|from "((node:)?(https|http2|tls|dgram)|undici)"/;
  expect(filesWith(connects)).toEqual(["packages/hub/src/platform/outbound.ts"]);
});
