const JOIN = [[/\btool tip/g, 'tooltip'], [/\bcheck box/g, 'checkbox'], [/\bside bar/g, 'sidebar'], [/\btime zone/g, 'timezone'], [/\bpick up time/g, 'pickup time'], [/\bcan not\b/g, 'cannot'], [/\b(a ?)?500\b/g, 'a five hundred'], [/\bre size\b/g, 'resize']];
export const norm = (s) => { s = s.toLowerCase().replace(/[-–]/g, ' ').replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim(); for (const [a, b] of JOIN) s = s.replace(a, b); return s ? s.split(' ') : []; };
// Levenshtein alignment: errors, and for each reference word the hypothesis index (or -1) and whether it is equal.
export function align(ref, hyp) {
  const n = ref.length, m = hyp.length, d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j - 1] + (ref[i - 1] !== hyp[j - 1]), d[i - 1][j] + 1, d[i][j - 1] + 1);
  const map = Array(n).fill(-1), same = Array(n).fill(false); let i = n, j = m;
  while (i && j) { if (d[i][j] === d[i - 1][j - 1] + (ref[i - 1] !== hyp[j - 1])) { map[--i] = --j; same[i] = ref[i] === hyp[j]; } else if (d[i][j] === d[i - 1][j] + 1) i--; else j--; }
  return { errors: d[n][m], map, same };
}
export const quantile = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
