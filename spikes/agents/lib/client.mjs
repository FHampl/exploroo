// An ACP client that records everything and answers permission requests from the policy.
import { spawn } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import * as acp from '@agentclientprotocol/sdk';
import { answer, createPolicy } from './policy.mjs';

const { agent: toAgent, client: toClient } = acp.methods;

export async function connect(spec, { cwd, mcpServers }) {
  const spawnedAt = Date.now();
  const child = spawn(spec.command, spec.args, { env: spec.env, cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  const record = { updates: [], permissions: [], raw: [], stderr: '' };
  child.stderr.on('data', (chunk) => { record.stderr += chunk; });
  const policy = createPolicy();
  const toolCalls = new Map(); // toolCallId -> everything the agent said about it so far

  const app = acp.client({ name: 'exploroo-spike' })
    .onNotification(toClient.session.update, ({ params: { update } }) => {
      record.updates.push({ at: Date.now(), update });
      if (update.toolCallId) toolCalls.set(update.toolCallId, merge(toolCalls.get(update.toolCallId), update));
    })
    .onNotification('_claude/sdkMessage', (value) => value, ({ params }) => { record.raw.push(params.message); })
    .onRequest(toClient.session.requestPermission, ({ params }) => {
      const call = spec.identify(params.toolCall, toolCalls.get(params.toolCall.toolCallId));
      const verdict = policy.decide(call);
      record.permissions.push({ at: Date.now(), call, verdict, request: params });
      return answer(params.options, verdict.allow);
    });

  const connection = app.connect(acp.ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)));
  const { agent } = connection;
  const init = await agent.request(toAgent.initialize, {
    protocolVersion: acp.PROTOCOL_VERSION,
    clientInfo: { name: 'exploroo-spike', version: '0.0.1' },
    clientCapabilities: {},
  });
  const session = await agent.request(toAgent.session.new, { cwd, mcpServers, ...spec.newSession });
  const { sessionId } = session;
  if (spec.mode) await agent.request(toAgent.session.setMode, { sessionId, modeId: spec.mode });
  for (const [configId, value] of Object.entries(spec.config ?? {})) {
    await agent.request(toAgent.session.setConfigOption, { sessionId, configId, value });
  }

  async function prompt(blocks) {
    const sentAt = Date.now();
    const from = record.updates.length;
    const { stopReason } = await agent.request(toAgent.session.prompt, { sessionId, prompt: blocks });
    const own = record.updates.slice(from);
    const text = own.filter(({ update }) => update.sessionUpdate === 'agent_message_chunk' && update.content.text);
    return {
      sentAt, stopReason, totalMs: Date.now() - sentAt,
      firstTextMs: text.length ? text[0].at - sentAt : null,
      text: text.map(({ update }) => update.content.text).join(''),
    };
  }

  return {
    init, session, record, policy, prompt,
    readyMs: Date.now() - spawnedAt,
    cancel: () => agent.notify(toAgent.session.cancel, { sessionId }),
    close: () => stop(child, connection),
  };
}

function merge(known = {}, update) {
  const said = Object.entries(update).filter(([, value]) => value !== undefined && value !== null);
  return { ...known, ...Object.fromEntries(said) };
}

async function stop(child, connection) {
  connection.close();
  if (child.exitCode !== null) return;
  const gone = new Promise((resolve) => { child.once('exit', resolve); });
  child.stdin.end();
  const timer = setTimeout(() => child.kill('SIGTERM'), 2000);
  await gone;
  clearTimeout(timer);
}
