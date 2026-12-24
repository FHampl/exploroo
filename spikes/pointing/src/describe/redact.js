// What may never leave the page. Runs in the page's isolated world, before any message is sent.
export const MASK = '[masked]';

const WORDS =
  /pass(word|code|phrase)|passwd|\bpwd\b|secret|\btoken|api[\s_-]?key|access[\s_-]?key|private[\s_-]?key|card[\s_-]?(no|num|nr)|cardnumber|\bcc[\s_-]|\bcv[vc]2?\b|security[\s_-]?code|one[\s_-]?time|\botp\b|\b2fa\b|\bpin\b|\biban\b|\bssn\b|recovery[\s_-]?(code|phrase)|seed[\s_-]?phrase|card number|account number/i;
const AUTOCOMPLETE = /\b(cc-[a-z-]+|current-password|new-password|one-time-code)\b/i;
const PATTERNS = [
  /-----BEGIN [A-Z ]+-----[\s\S]*?(-----END [A-Z ]+-----|$)/g,
  /\beyJ[\w-]{6,}\.[\w-]{6,}(\.[\w-]*)?/g,
  /\b(sk|pk|rk|ghp|gho|ghs|glpat|npm|xox[abprs]|github_pat|whsec)[-_][\w-]{10,}/g,
  /\b(AKIA|ASIA|AIza)[\w-]{12,}/g,
  /\b(bearer|basic)\s+[\w.+/=-]{8,}/gi,
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g,
];
const LABELLED = new RegExp(`(${WORDS.source})([^\\n:=]{0,12}[:=]\\s*|\\s+(?=\\S*\\d))(\\S{3,})`, 'gi');

const wasPassword = new WeakSet();
export const saysSecret = (text) => WORDS.test(text);

function isCard(run) {
  const digits = run.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  [...digits].reverse().forEach((d, i) => {
    const n = i % 2 ? d * 2 : +d;
    sum += n > 9 ? n - 9 : n;
  });
  return sum % 10 === 0;
}

function looksRandom(word) {
  if (word.length < 20 || !/\d/.test(word) || !/[a-z]/i.test(word) || /^https?:/.test(word)) return false;
  const counts = {};
  for (const c of word) counts[c] = (counts[c] ?? 0) + 1;
  return Object.values(counts).reduce((e, n) => e - (n / word.length) * Math.log2(n / word.length), 0) > 3.3;
}

export function scrub(text) {
  let out = text;
  for (const p of PATTERNS) out = out.replace(p, MASK);
  out = out.replace(/\d(?:[ -]?\d){12,18}/g, (run) => (isCard(run) ? MASK : run));
  out = out.replace(LABELLED, (all, ...g) => all.slice(0, all.length - g[g.length - 3].length) + MASK);
  return out.replace(/[\w.+/=~-]{20,}/g, (w) => (looksRandom(w) ? MASK : w));
}

export const isControl = (el) =>
  el.matches('input,textarea,select') || (el instanceof HTMLElement && el.isContentEditable);

/** Buttons carry their label in `value`. Every other value belongs to the user. */
export const isButtonInput = (el) => el.matches('input[type=button],input[type=submit],input[type=reset]');

/** Remembers password fields at the moment a page turns them into text. */
export const passwordWatch = new MutationObserver((changes) => {
  for (const c of changes) if (c.oldValue === 'password') wasPassword.add(c.target);
});

export function isSensitive(el) {
  if (!isControl(el) || isButtonInput(el)) return false;
  // "Show password" flips the type to text, so a field stays sensitive once it was a password.
  if (el.type === 'password') wasPassword.add(el);
  if (wasPassword.has(el)) return true;
  if (AUTOCOMPLETE.test(el.getAttribute('autocomplete') ?? '')) return true;
  const hints = ['name', 'id', 'placeholder', 'aria-label', 'title', 'data-testid'].map((a) => el.getAttribute(a) ?? '');
  const labels = [...(el.labels ?? [])].map((l) => l.textContent);
  return [...hints, ...labels].some((t) => saysSecret(t.replace(/([a-z])([A-Z])/g, '$1 $2')));
}
