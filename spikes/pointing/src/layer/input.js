const SWALLOW = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchend', 'dragstart', 'selectstart'];
const DRAG = 8;

/**
 * Listens on window in the capture phase. A script at document_start is registered before any page script,
 * so the page can neither see nor stop these events. Script-made events are ignored.
 */
export function listen(on) {
  let down = null;
  let points = null;

  const handle = {
    pointermove(e) {
      if (down) {
        const far = Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG;
        if (!points && far) points = [[down.x, down.y]];
        if (points) {
          points.push([e.clientX, e.clientY]);
          on.stroke(points);
          return;
        }
      }
      on.move(e.clientX, e.clientY, e.timeStamp);
    },
    pointerdown(e) {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY };
    },
    pointerup(e) {
      if (!down) return;
      if (points) on.region(points);
      else on.pick(e.clientX, e.clientY);
      down = points = null;
    },
    keydown(e) {
      if (e.key === 'Escape') on.escape();
    },
  };

  function onEvent(e) {
    if (!e.isTrusted || on.mode() === 'off') return;
    const marking = on.mode() === 'mark';
    if (e.type === 'pointermove' || e.type === 'keydown' || marking) handle[e.type]?.(e);
    if (marking && SWALLOW.includes(e.type)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  const types = [...new Set([...SWALLOW, 'pointermove', 'keydown'])];
  // Adding the same listener twice does nothing, so this also repairs what document.open() removed.
  return () => types.forEach((t) => addEventListener(t, onEvent, { capture: true, passive: false }));
}
