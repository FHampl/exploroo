// Writes the launcher and the host manifest into a throwaway profile. Never touches a real profile.
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../lib/env.mjs';
export const HOST = 'dev.exploroo.hub';
export function installHost(profile, extensionIds, { launcher = 'absolute' } = {}) {
  const dir = join(profile, 'NativeMessagingHosts');
  mkdirSync(dir, { recursive: true });
  const log = join(profile, 'hub.jsonl');
  const run = join(profile, 'exploroo-hub');
  const hub = join(ROOT, launcher === 'relay' ? 'hub/relay.mjs' : 'hub/hub.mjs');
  writeFileSync(run, launcher !== 'env'
    ? `#!/bin/sh\nexport BRIDGE_LOG='${log}' BRIDGE_SOCKET='${join(profile, 'h.sock')}'\nexec '${process.execPath}' '${hub}' "$@"\n`
    : `#!/usr/bin/env node\nimport('${hub}')\n`);
  chmodSync(run, 0o755);
  writeFileSync(join(dir, `${HOST}.json`), JSON.stringify({ name: HOST, description: 'Exploroo hub (spike)', path: run, type: 'stdio',
    allowed_origins: extensionIds.map((id) => `chrome-extension://${id}/`) }, null, 2));
  return log;
}
