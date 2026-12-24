import { inkOf, parentOf, rectOf } from '../dom.js';
import { loop, smooth, svgPen, underline } from './pen.js';

const PAD = { x: 16, y: 8 };
const TAG = 22;

function clipOf(el) {
  let clip = { l: 0, t: 0, r: innerWidth, b: innerHeight };
  for (let at = parentOf(el); at && at !== document.body && at !== document.documentElement; at = parentOf(at)) {
    if (getComputedStyle(at).overflow === 'visible') continue;
    const r = rectOf(at);
    clip = { l: Math.max(clip.l, r.x), t: Math.max(clip.t, r.y), r: Math.min(clip.r, r.x + r.w), b: Math.min(clip.b, r.y + r.h) };
  }
  return clip;
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Numbered pen marks tied to elements. They redraw only when the thing they circle has moved. */
export function createMarks(stage) {
  const marks = [];

  function boxOf(mark) {
    if (mark.region) {
      const r = rectOf(mark.el);
      const [x, y, w, h] = mark.region;
      return { x: r.x + x * r.w, y: r.y + y * r.h, w: w * r.w, h: h * r.h };
    }
    return inkOf(mark.el);
  }

  function placeTag(mark, x, y, w, h) {
    const spots = [[x + w - 8, y - 14], [x + w - 8, y + h - 8], [x - 14, y - 14], [x - 14, y + h - 8]];
    const taken = marks.filter((m) => m !== mark && !m.node.hidden).flatMap((m) => [m.tagBox, m.box].filter(Boolean));
    const free = ([tx, ty]) => {
      const t = { x: tx, y: ty, w: TAG, h: TAG };
      return tx >= 2 && ty >= 2 && tx + TAG <= innerWidth - 2 && ty + TAG <= innerHeight - 2 && !taken.some((o) => overlaps(t, o));
    };
    const [tx, ty] = spots.find(free) ?? [Math.min(x + w, innerWidth) - TAG - 4, Math.max(4, y + 4)];
    mark.tagBox = { x: tx, y: ty, w: TAG, h: TAG };
    mark.tag.style.transform = `translate(${tx - x}px,${ty - y}px)`;
  }

  function place(mark) {
    const b = boxOf(mark);
    const clip = clipOf(mark.el);
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const shown = b.w > 0 && cx > clip.l && cx < clip.r && cy > clip.t && cy < clip.b;
    const key = [b.x, b.y, b.w, b.h, shown, innerWidth, innerHeight].join();
    if (key === mark.key) return false;
    mark.key = key;
    mark.node.hidden = !shown;
    mark.box = b;
    if (!shown) return true;
    const pad = mark.region ? { x: 0, y: 0 } : PAD;
    const x = Math.max(4, b.x - pad.x);
    const y = Math.max(4, b.y - pad.y);
    const w = Math.min(innerWidth - 4, b.x + b.w + pad.x) - x;
    const h = Math.min(innerHeight - 4, b.y + b.h + pad.y) - y;
    mark.node.style.transform = `translate(${x}px,${y}px)`;
    const size = `${Math.round(w)}x${Math.round(h)}`;
    if (size !== mark.size) {
      mark.size = size;
      mark.pen.draw(mark.stroke ? smooth(mark.stroke.map(([px, py]) => [px * w, py * h])) : mark.kind === 'improvement' ? underline(w, h) : loop(w, h, mark.id));
    }
    placeTag(mark, x, y, w, h);
    return true;
  }

  return {
    marks,
    /** Returns true while something still moves. */
    refresh() {
      let moved = false;
      for (const mark of marks) {
        if (!mark.el.isConnected) mark.el = mark.find() ?? mark.el;
        moved = place(mark) || moved;
      }
      return moved;
    },
    setBehind(test) {
      for (const m of marks) m.node.classList.toggle('behind', !m.node.hidden && test(m));
    },
    add(mark) {
      const node = document.createElement('div');
      node.className = `mark ${mark.kind}`;
      const tag = document.createElement('div');
      tag.className = 'tag';
      const pen = svgPen();
      node.append(pen.svg, tag);
      Object.assign(mark, { id: marks.length + 1, node, tag, pen });
      marks.push(mark);
      stage.append(node);
      place(mark);
      return mark;
    },
    clear() {
      for (const m of marks.splice(0)) m.node.remove();
    },
  };
}
