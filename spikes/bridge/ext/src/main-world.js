// MAIN world, document_start: sees what the page's own code logs. The page can see and forge all of this, so it is data only.
(() => {
  const say = (kind, text) => document.dispatchEvent(new CustomEvent('exploroo-spike', { detail: JSON.stringify({ via: 'main', kind, text: String(text).slice(0, 200) }) }));
  for (const level of ['error', 'warn']) {
    const original = console[level];
    console[level] = function (...args) { say(`console.${level}`, args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : a)).join(' ')); return Reflect.apply(original, this, args); };
  }
  addEventListener('error', (e) => say(e.message ? 'error' : 'resource', e.message ? `${e.message} @${e.lineno}:${e.colno} stack:${!!e.error?.stack}` : e.target.src ?? e.target.href), true);
  addEventListener('unhandledrejection', (e) => say('rejection', e.reason?.message ?? e.reason));
})();
