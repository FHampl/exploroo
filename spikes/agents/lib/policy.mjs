// The policy gate of the spike: deny by default, decide on the server, the tool and the exact fields.
import { isDeepStrictEqual } from 'node:util';

export const HUB_SERVER = 'exploroo';
const HUB_TOOLS = new Set(['submit_issue_draft', 'get_errors']);

// `approved` is { server, tool, fields } at a hook moment and undefined at any other time. It is used up by one call.
export function createPolicy() {
  let approved;
  return {
    armHook: (call) => { approved = call; },
    decide(call) {
      if (!call) return { allow: false, reason: 'the request does not name its tool' };
      if (call.server === HUB_SERVER && HUB_TOOLS.has(call.tool)) return { allow: true, reason: 'hub tool' };
      if (!approved) return { allow: false, reason: 'no approval' };
      if (call.server !== approved.server || call.tool !== approved.tool) return { allow: false, reason: 'another tool' };
      if (!call.fields) return { allow: false, reason: 'fields not visible' };
      if (!isDeepStrictEqual(call.fields, approved.fields)) return { allow: false, reason: 'fields differ' };
      approved = undefined;
      return { allow: true, reason: 'approved call' };
    },
  };
}

// Only ever pick a once-only option: an "always" option would write a rule that skips the gate next time.
export function answer(options, allow) {
  const option = options.find(({ kind }) => kind === (allow ? 'allow_once' : 'reject_once'));
  return { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } };
}
