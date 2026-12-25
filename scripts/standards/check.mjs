/** Reads one source file and lists every way it breaks the standards. */
import { COLOUR, EMOJI, FONT, IMPORTS, LIMITS, ONLY_HERE, TOKENS, TRACKER_NAMES } from "./rules.mjs";

const IMPORT = /^\s*(?:import|export)\s+(type\s+)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm;
const isTest = (path) => /\.(test|spec)\.tsx?$/.test(path);
/** Files in a `testing` folder run beside the product, never in it. */
const isShipped = (path) =>
  /^packages\/(?!testkit)[^/]+\/src\//.test(path) && !isTest(path) && !path.includes("/testing/");

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function checkSize(path, text) {
  const limit = isTest(path) || path.startsWith("e2e/") ? LIMITS.test : LIMITS.source;
  const lines = text.trimEnd().split("\n").length;
  if (lines <= limit) return [];
  return [
    {
      line: limit + 1,
      what: `${lines} lines, the limit is ${limit}`,
      fix: "Split the file by responsibility.",
    },
  ];
}

function checkPurpose(path, text) {
  if (path.endsWith(".css") ? text.startsWith("/*") : /^(#!.*\n)?\/\*\* /.test(text)) return [];
  return [
    {
      line: 1,
      what: "no purpose line",
      fix: "Start the file with /** one sentence: what this file is for. */",
    },
  ];
}

function checkImports(path, text) {
  const rule = IMPORTS.find((candidate) => path.startsWith(`${candidate.folder}/`));
  if (!rule || isTest(path)) return [];
  return [...text.matchAll(IMPORT)]
    .filter(([, typeOnly, name]) => !typeOnly && !rule.allow.some((allowed) => allowed.test(name)))
    .map((match) => ({ line: lineOf(text, match.index), what: `imports ${match[2]}`, fix: rule.why }));
}

function checkPowers(path, text) {
  if (!isShipped(path)) return [];
  return ONLY_HERE.filter((power) => !power.allowed.some((place) => path.startsWith(place))).flatMap(
    (power) => {
      const found = power.pattern.exec(text);
      return found
        ? [{ line: lineOf(text, found.index), what: `${power.name} outside their one place`, fix: power.fix }]
        : [];
    },
  );
}

function checkPattern(text, pattern, what, fix) {
  const found = pattern.exec(text);
  return found ? [{ line: lineOf(text, found.index), what: `${what}: ${found[0]}`, fix }] : [];
}

function checkLook(path, text) {
  if (!isShipped(path)) return [];
  const problems = [
    ...checkPattern(text, EMOJI, "emoji", "Say it in words. See docs/design/standards.md."),
    ...checkPattern(
      text,
      TRACKER_NAMES,
      "a tracker's name",
      "Trackers are connectors plus a mapping, never code (CHO-2.d).",
    ),
  ];
  if (path.startsWith(TOKENS) || !path.startsWith("packages/extension/")) return problems;
  return [
    ...problems,
    ...checkPattern(text, COLOUR, "a colour", `Use a token from ${TOKENS}tokens.css.`),
    ...checkPattern(text, FONT, "a font", "Use var(--serif) or var(--mono)."),
  ];
}

export function checkFile(path, text) {
  return [checkSize, checkPurpose, checkImports, checkPowers, checkLook].flatMap((check) =>
    check(path, text),
  );
}
