import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

/** The signed-in CLI, without anything from the session this may run in. */
function cleanEnv() {
  const drop = (k) => k === 'CLAUDECODE' || k.startsWith('CLAUDE_CODE_') || k === 'ANTHROPIC_BASE_URL' || k === 'CLAUDE_EFFORT';
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !drop(k)));
}

/** One question to Claude with no tools, no settings, no saved session. Content may hold pictures. */
export async function ask({ model, system, content }) {
  const cwd = await mkdtemp(`${tmpdir()}/exploroo-eval-`);
  const args = ['-p', '--model', model, '--tools', '', '--system-prompt', system, '--setting-sources', '', '--strict-mcp-config',
    '--disable-slash-commands', '--no-session-persistence', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
  const started = performance.now();
  try {
    const text = await new Promise((resolve, reject) => {
      const child = spawn('claude', args, { cwd, env: cleanEnv() });
      let out = '';
      let err = '';
      const timer = setTimeout(() => child.kill(), 240000);
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (err += d));
      child.on('error', reject);
      child.on('close', (code) => (clearTimeout(timer), code === 0 ? resolve(out) : reject(new Error(`claude ${code}: ${err || out.slice(-600)}`))));
      child.stdin.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`);
    });
    const events = text.trim().split('\n').map((l) => JSON.parse(l));
    const result = events.find((e) => e.type === 'result');
    if (result.is_error) throw new Error(result.result);
    const u = result.usage;
    return {
      text: result.result,
      model: Object.keys(result.modelUsage ?? {}).join(),
      input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      output: u.output_tokens,
      ms: Math.round(performance.now() - started),
    };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export function parseArray(text) {
  return JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
}
