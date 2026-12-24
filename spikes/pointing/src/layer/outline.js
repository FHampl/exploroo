import { rectOf } from '../dom.js';
import { shortLabel } from '../describe/index.js';

const GAP = 5;

/** The blue outline under the pointer, with the element's name on a label. */
export function createOutline(stage) {
  const box = document.createElement('div');
  const label = document.createElement('div');
  box.id = 'outline';
  label.id = 'label';
  let current = null;
  let labelSize = { w: 0, h: 21 };

  function place() {
    const r = rectOf(current);
    const snap = (n) => Math.round(n * devicePixelRatio) / devicePixelRatio;
    const x = Math.max(1, snap(r.x - GAP));
    const y = Math.max(1, snap(r.y - GAP));
    const right = Math.min(innerWidth - 1, snap(r.x + r.w + GAP));
    const bottom = Math.min(innerHeight - 1, snap(r.y + r.h + GAP));
    box.style.transform = `translate(${x}px,${y}px)`;
    box.style.width = `${Math.max(0, right - x)}px`;
    box.style.height = `${Math.max(0, bottom - y)}px`;
    const below = bottom + 3 + labelSize.h < innerHeight;
    const above = y - 3 - labelSize.h > 0;
    const ly = below ? bottom + 3 : above ? y - 3 - labelSize.h : bottom - labelSize.h - 3;
    label.style.transform = `translate(${Math.max(2, Math.min(x, innerWidth - labelSize.w - 2))}px,${ly}px)`;
  }

  return {
    mount: () => stage.append(box, label),
    box,
    get element() {
      return current;
    },
    show(el) {
      if (el === current) return;
      current = el;
      box.hidden = label.hidden = !el;
      if (!el) return;
      label.textContent = shortLabel(el);
      labelSize = { w: label.offsetWidth, h: label.offsetHeight };
      place();
    },
    refresh() {
      if (current?.isConnected) place();
      else this.show(null);
    },
  };
}
