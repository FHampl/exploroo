// Alternative shape: the process the browser starts is only a relay. The hub itself is detached, holds the session,
// and ends on its own GRACE ms after the last relay left. Relay and hub meet at a socket only this user can open.
import { spawn } from 'node:child_process';
import { appendFileSync, chmodSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
const { BRIDGE_LOG: LOG, BRIDGE_SOCKET: SOCKET } = process.env;
const GRACE = 4000;
const log = (event) => appendFileSync(LOG, `${JSON.stringify({ t: Date.now(), pid: process.pid, event })}\n`);

if (process.argv[2] === 'hub') {
  let relays = 0; let remarks = 0; let timer;
  const leaveLater = () => { timer = setTimeout(() => { log('hub-exit'); rmSync(SOCKET, { force: true }); process.exit(0); }, GRACE); };
  createServer((socket) => {
    relays++; clearTimeout(timer);
    let buffer = Buffer.alloc(0);
    socket.on('data', (d) => {
      buffer = Buffer.concat([buffer, d]);
      while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE(0)) {
        buffer = buffer.subarray(4 + buffer.readUInt32LE(0));
        const body = Buffer.from(JSON.stringify({ kind: 'pong', pid: process.pid, remarks: ++remarks }));
        const head = Buffer.alloc(4); head.writeUInt32LE(body.length);
        socket.write(Buffer.concat([head, body]));
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => { if (--relays === 0) leaveLater(); });
  }).listen(SOCKET, () => { chmodSync(SOCKET, 0o600); log('hub-start'); });
} else {
  log('relay-start');
  let started = false;
  const attach = () => {
    const socket = connect(SOCKET);
    socket.on('connect', () => { process.stdin.pipe(socket); socket.pipe(process.stdout); });
    socket.on('error', () => {
      if (!started) { started = true; spawn(process.execPath, [fileURLToPath(import.meta.url), 'hub'], { detached: true, stdio: 'ignore', env: process.env }).unref(); }
      setTimeout(attach, 50);
    });
    socket.on('close', (failed) => failed || process.exit(0));
  };
  process.stdin.on('end', () => { log('relay-exit'); process.exit(0); });
  attach();
}
