// ISOLATED world: the in-page layer's own listeners, for comparison with main-world.js.
(() => {
  const send = (layer) => chrome.runtime.sendMessage({ layer });
  const say = (kind, text, extra) => send({ via: 'isolated', kind, text: String(text).slice(0, 200), ...extra });
  say('injected', document.readyState);
  document.addEventListener('exploroo-spike', (e) => { try { send(JSON.parse(e.detail)); } catch {} });
  addEventListener('error', (e) => say(e.message ? 'error' : 'resource', e.message ? `${e.message} @${e.lineno}:${e.colno} stack:${!!e.error?.stack}` : e.target.src ?? e.target.href), true);
  addEventListener('unhandledrejection', (e) => say('rejection', e.reason?.message ?? e.reason));
  new PerformanceObserver((list) => { for (const r of list.getEntries()) say('timing', r.name, { status: r.responseStatus, type: r.initiatorType }); }).observe({ type: 'resource', buffered: true });
})();
