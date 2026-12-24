/** The visible text of a part of the page, in reading order, with secrets already hidden. */
import { childrenOf, isBoxless, isRendered, parentOf } from "../dom/tree.js";
import { isButtonInput, isControl } from "../redact/fields.js";
import { clean, cut, HIDDEN, saysSecret, scrub } from "../redact/scrub.js";

const SKIPPED = "script,style,noscript,template,head,title,iframe,object,canvas,video,audio";

export interface Piece {
  node: Node;
  text: string;
  isHidden: boolean;
}

function textBesideBefore(element: Element): string {
  for (let beside = element.previousSibling; beside; beside = beside.previousSibling) {
    if (beside instanceof Element && (beside.matches(SKIPPED) || isControl(beside))) continue;
    const text = clean(beside.textContent ?? "");
    if (text) return text.slice(-60);
  }
  return "";
}

/** The text just before, so that a number next to the words "Recovery code" is known to be one. */
function textBefore(element: Element): string {
  let at: Element | null = element;
  for (let up = 0; at && up < 3; up += 1, at = parentOf(at)) {
    const text = textBesideBefore(at);
    if (text) return text;
  }
  return "";
}

const isSecretBeside = (before: string, text: string) =>
  before.length < 50 && text.length >= 3 && /\d/.test(text) && saysSecret(before);

/** Text nodes and buttons in reading order. Never enters a field, so nothing a person typed can come out. */
function* visibleNodes(node: Node): Generator<Text | HTMLInputElement> {
  if (node instanceof Text) yield node;
  if (!(node instanceof Element)) return;
  if (isButtonInput(node)) yield node;
  if (isControl(node)) return;
  for (const child of childrenOf(node)) if (isEntered(child)) yield* visibleNodes(child);
}

const isEntered = (child: Node) =>
  !(child instanceof Element) || (!child.matches(SKIPPED) && (isRendered(child) || isBoxless(child)));

export function* piecesOf(root: Element, most = 400): Generator<Piece> {
  let left = most;
  let before = textBefore(root);
  for (const node of visibleNodes(root)) {
    if (left <= 0) return;
    const raw = clean(node instanceof Text ? node.data : node.value);
    if (!raw) continue;
    const text = isSecretBeside(before, raw) ? HIDDEN : scrub(raw);
    left -= 1;
    before = raw;
    yield { node, text, isHidden: text !== raw };
  }
}

export function visibleText(root: Element, most: number): string {
  const parts: string[] = [];
  let size = 0;
  for (const { text } of piecesOf(root)) {
    parts.push(text);
    size += text.length + 1;
    if (size > most * 2) break;
  }
  return cut(scrub(clean(parts.join(" "))), most);
}
