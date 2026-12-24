import { closest, parentOf, rectOf } from '../dom.js';
import { describe } from '../describe/index.js';
import { sensitiveAreas } from '../describe/fields.js';
import { isSensitive, passwordWatch } from '../describe/redact.js';
import { elementAt } from './hit.js';
import { createHost } from './host.js';
import { listen } from './input.js';
import { createMarks } from './marks.js';
import { createOutline } from './outline.js';
import { smooth, svgPen } from './pen.js';
import { anchorOf, boundsOf, inside, relative } from './region.js';
import { createStats } from './stats.js';
import { CSS_TEXT } from './style.js';

const POLL = 500;
let mode = 'off';
let kind = 'bug';
let last = null;
let frame = 0;
let settle = 0;
let live = null;

const stats = createStats();
const layer = createHost(CSS_TEXT, () => armInput());
const outline = createOutline(layer.stage);
const marks = createMarks(layer.stage);
outline.mount();
outline.box.hidden = outline.box.nextSibling.hidden = true;

const send = (message) => chrome.runtime.sendMessage(message).catch(() => null);

function moveTo(x, y, stamp) {
  const started = performance.now();
  const entered = !last;
  last = { x, y };
  outline.show(elementAt(x, y, layer.host));
  if (stamp) stats.record(started, stamp);
  if (entered) send({ t: 'pointer-here' });
}

function addMark(mark) {
  const added = marks.add({ kind, ...mark });
  send({ t: 'next' }).then((n) => (added.tag.textContent = String((added.n = n ?? added.id))));
  watch.start();
  return added;
}

function pick(x, y) {
  const el = elementAt(x, y, layer.host);
  if (!el) return;
  const about = describe(el, { x, y });
  addMark({ el, about, region: about.point && spotOn(rectOf(el), x, y), find: () => finder(about) });
}

/** On a chart or a picture the tester means the point, not the whole canvas. */
function spotOn(r, x, y) {
  const spot = { x: x - 36, y: y - 28, w: 72, h: 56 };
  return r.w > 160 && r.h > 100 ? relative(spot, r) : undefined;
}

function region(points) {
  live?.node.remove();
  live = null;
  const box = boundsOf(points);
  const middle = elementAt(box.x + box.w / 2, box.y + box.h / 2, layer.host) ?? document.body;
  const el = anchorOf(middle, box);
  const about = { ...describe(el), role: 'region', contains: inside(el, box), name: '', text: '', state: [] };
  about.position = { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
  const stroke = points.map(([x, y]) => [(x - box.x) / box.w, (y - box.y) / box.h]);
  addMark({ el, about, region: relative(box, rectOf(el)), stroke, find: () => finder(about) });
}

function finder(about) {
  if (about.selector.includes('>>>')) return null;
  const found = document.querySelectorAll(about.selector);
  return found.length === 1 ? found[0] : null;
}

function drawLive(points) {
  outline.show(null);
  if (!live) {
    live = { node: document.createElement('div'), pen: svgPen() };
    live.node.className = 'mark live';
    live.node.append(live.pen.svg);
    layer.stage.append(live.node);
  }
  live.pen.draw(smooth(points));
}

/** One pass per frame at most. Runs on while things still move, then goes quiet. */
function tick() {
  frame = 0;
  layer.ensure();
  const moved = marks.refresh();
  if (last && mode !== 'off' && !live) outline.show(elementAt(last.x, last.y, layer.host));
  outline.refresh();
  settle = moved ? 6 : settle - 1;
  if (settle > 0) schedule();
  else marks.setBehind(isBehind);
}
function schedule() {
  frame ||= requestAnimationFrame(tick);
}

/** Dims a mark when a sticky header or another layer now covers what it circles. */
function isBehind(mark) {
  if (mark.region) return false;
  const { x, y, w, h } = mark.box;
  const hit = elementAt(x + w / 2, y + h / 2, layer.host);
  return Boolean(hit) && !holds(hit, mark.el) && !holds(mark.el, hit);
}

function holds(outer, inner) {
  for (let at = inner; at; at = parentOf(at)) if (at === outer) return true;
  return false;
}

const watch = {
  on: false,
  observer: new MutationObserver(schedule),
  start() {
    if (this.on) return;
    this.on = true;
    layer.start();
    this.observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    for (const type of ['scroll', 'resize', 'transitionrun', 'transitionend', 'animationstart', 'load']) {
      addEventListener(type, onMayMove, { capture: true, passive: true });
    }
    this.timer = setInterval(poll, POLL);
  },
};
function onMayMove(e) {
  if (e.type === 'resize') layer.calibrate();
  settle = Math.max(settle, 4);
  schedule();
}
/** Catches what no event reports: canvas-driven layouts, late fonts, popovers opened inside shadow roots. */
function poll() {
  if (document.hidden) return;
  layer.ensure();
  layer.calibrate();
  armInput();
  const at = last ?? { x: innerWidth / 2, y: innerHeight / 2 };
  if (layer.isCovered(at.x, at.y)) layer.raise();
  if (marks.refresh()) schedule();
  else marks.setBehind(isBehind);
}

const armInput = listen({
  mode: () => mode,
  move: moveTo,
  pick,
  region,
  stroke: drawLive,
  escape: () => setMode('off'),
});
armInput();
passwordWatch.observe(document, { subtree: true, attributes: true, attributeFilter: ['type'], attributeOldValue: true });
addEventListener(
  'message',
  (e) => {
    const key = e.data?.explorooFrame;
    if (typeof key !== 'string' || !e.isTrusted) return;
    e.stopImmediatePropagation();
    if (e.source === parent) send({ t: 'frame-here', key, from: e.origin });
  },
  true,
);
addEventListener('focusin', (e) => e.target instanceof Element && isSensitive(e.target), true);

function setMode(next) {
  mode = next;
  if (mode === 'off') outline.show(null);
  else watch.start();
}

const plain = (r) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
const answers = {
  mode: (m) => (setMode(m.mode), (kind = m.kind ?? kind), true),
  leave: () => (outline.show(null), (last = null), true),
  clear: () => (marks.clear(), true),
  areas: () => sensitiveAreas(layer.host),
  stats: (m) => stats.read(m.reset),
  // The rest exists for the checks only. `truth` never enters a descriptor.
  canary: (m) => {
    const note = document.createElement('div');
    note.textContent = m.text;
    layer.stage.append(note);
    globalThis.explorooCanary = m.text;
    return true;
  },
  look: () => ({
    harbour: layer.harbour,
    mode,
    attached: layer.host.isConnected && layer.host.matches(':popover-open'),
    outline: outline.element && { truth: truthOf(outline.element), box: plain(outline.box.getBoundingClientRect()), label: outline.box.nextSibling.textContent },
    marks: marks.marks.map((m) => ({
      n: m.n, truth: truthOf(m.el), about: m.about, hidden: m.node.hidden, behind: m.node.classList.contains('behind'),
      target: m.region ? rectOf(m.el) : m.box, pen: plain(m.pen.svg.lastChild.getBoundingClientRect()), box: m.box,
    })),
  }),
};
const truthOf = (el) => closest(el, '[data-t]')?.getAttribute('data-t') ?? el.localName;

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (answers[message.t]) reply(answers[message.t](message));
});
