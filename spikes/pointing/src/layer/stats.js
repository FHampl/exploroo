/** Timing of the highlight. Only for this experiment and the budget check. */
export function createStats() {
  const work = [];
  const paint = [];
  return {
    record(started, stamp) {
      work.push(performance.now() - started);
      requestAnimationFrame(() => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => paint.push(performance.now() - stamp);
        channel.port2.postMessage(0);
      });
    },
    read(reset) {
      const sum = (list) => {
        const s = [...list].sort((a, b) => a - b);
        const at = (p) => Number((s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(2));
        return { n: s.length, p50: at(0.5), p95: at(0.95), max: at(1) };
      };
      const out = { work: sum(work), paint: sum(paint) };
      if (reset) work.length = paint.length = 0;
      return out;
    },
  };
}
