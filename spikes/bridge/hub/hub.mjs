// Stand-in for the hub: native messaging framing on stdio, one JSON log line per life-cycle event.
import { appendFileSync } from 'node:fs';
const LOG = process.env.BRIDGE_LOG;
const log = (event, extra = {}) => LOG && appendFileSync(LOG, `${JSON.stringify({ t: Date.now(), pid: process.pid, event, ...extra })}\n`);
export function write(message) {
  const body = Buffer.from(JSON.stringify(message));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length); // native byte order: little-endian on every supported CPU
  process.stdout.write(Buffer.concat([head, body]));
}
log('start', { ppid: process.ppid, argv: process.argv.slice(2), path: process.env.PATH, cwd: process.cwd(), node: process.execPath });
process.stdout.on('error', (e) => log('stdout-error', { code: e.code }));
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { log(s); process.exit(0); });
process.on('exit', (code) => log('exit', { code }));

function handle(m, bytes) {
  if (m.kind === 'hello') { log('hello', m); return write({ kind: 'hello', pid: process.pid }); }
  if (m.kind === 'ping') return write({ kind: 'pong', n: m.n, pid: process.pid });
  if (m.kind === 'blob') return write({ kind: 'blob-ok', bytes });
  if (m.kind === 'send-big') return write({ kind: 'big', data: 'x'.repeat(m.size) });
  if (m.kind === 'beat-every') { setInterval(() => write({ kind: 'beat' }), m.ms); return write({ kind: 'ok' }); }
  if (m.kind === 'crash') process.exit(7);
  if (m.kind === 'stubborn') { stubborn = true; return write({ kind: 'ok' }); }
}
let stubborn = false;
let buffer = Buffer.alloc(0);
process.stdin.on('data', (d) => {
  buffer = Buffer.concat([buffer, d]);
  while (buffer.length >= 4) {
    const size = buffer.readUInt32LE(0);
    if (buffer.length < 4 + size) return;
    const body = buffer.subarray(4, 4 + size);
    buffer = buffer.subarray(4 + size);
    handle(JSON.parse(body), size);
  }
});
process.stdin.on('end', () => {
  log('stdin-end');
  if (!stubborn) return process.exit(0);
  setInterval(() => log('alive-after-eof'), 250); // how long does the browser let it linger?
});
