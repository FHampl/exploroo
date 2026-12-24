// The extension worker: numbers marks across frames, collects sensitive areas and paints over pictures.
const INK = '#1a1b1f';
let counter = 0;

async function ask(tabId, frameId, message) {
  const timeout = new Promise((r) => setTimeout(r, 1500, null));
  return Promise.race([chrome.tabs.sendMessage(tabId, message, { frameId }).catch(() => null), timeout]);
}

const frameKeys = new Map();

/** A frame we cannot enter could pass its key on to a frame we can, so the key must come from the parent's origin. */
async function frameFor(key, tabId, parentOrigin) {
  for (let i = 0; i < 15; i += 1) {
    const found = frameKeys.get(key);
    if (found) {
      frameKeys.delete(key);
      return found.tabId === tabId && found.from === parentOrigin ? found.frameId : null;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  return null;
}

/** Walks the frames from the top. A frame that does not answer is painted over as a whole. */
async function areas(tabId, frameId = 0, at = { x: 0, y: 0, scale: 1 }) {
  const own = await ask(tabId, frameId, { t: 'areas' });
  if (!own) return null;
  const move = (r) => ({ x: at.x + r.x * at.scale, y: at.y + r.y * at.scale, w: r.w * at.scale, h: r.h * at.scale });
  const out = { width: own.width, sensitive: own.sensitive.map(move), inputs: own.inputs.map(move), opaque: [], frames: { [frameId]: at } };
  for (const f of own.frames) {
    const p = move({ x: f.x, y: f.y, w: 0, h: 0 });
    const childId = await frameFor(f.key, tabId, own.origin);
    const child = childId ? await areas(tabId, childId, { x: p.x, y: p.y, scale: at.scale * f.scale }) : null;
    if (!child) out.opaque.push(move(f.rect));
    else {
      for (const key of ['sensitive', 'inputs', 'opaque']) out[key].push(...child[key]);
      Object.assign(out.frames, child.frames);
    }
  }
  return out;
}

/** Paints first, crops second, so an unpainted picture never exists outside this function. */
async function picture({ url, width, masks, crop, max = 1000 }) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const k = bitmap.width / width;
  const c = crop ?? { x: 0, y: 0, w: width, h: bitmap.height / k };
  const scale = Math.min(k, max / Math.max(c.w, c.h));
  const canvas = new OffscreenCanvas(Math.round(c.w * scale), Math.round(c.h * scale));
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, c.x * k, c.y * k, c.w * k, c.h * k, 0, 0, canvas.width, canvas.height);
  g.fillStyle = INK;
  for (const m of masks) {
    g.fillRect(Math.floor((m.x - c.x) * scale) - 1, Math.floor((m.y - c.y) * scale) - 1, Math.ceil(m.w * scale) + 2, Math.ceil(m.h * scale) + 2);
  }
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return { base64: btoa(binary), width: canvas.width, height: canvas.height };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.t === 'next') reply((counter += 1));
  if (message.t === 'frame-here') frameKeys.set(message.key, { tabId: sender.tab.id, frameId: sender.frameId, from: message.from });
  if (message.t === 'pointer-here') {
    everyFrame(sender.tab.id).then((ids) => ids.filter((id) => id !== sender.frameId).forEach((id) => ask(sender.tab.id, id, { t: 'leave' })));
  }
});

async function everyFrame(tabId) {
  const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => 1 }).catch(() => []);
  return results.map((r) => r.frameId);
}

Object.assign(globalThis, {
  spike: {
    ask,
    areas,
    picture,
    everyFrame,
    async tab(url) {
      return (await chrome.tabs.query({})).find((t) => t.url === url)?.id;
    },
    async all(tabId, message) {
      return Promise.all((await everyFrame(tabId)).map(async (frameId) => ({ frameId, reply: await ask(tabId, frameId, message) })));
    },
    resetCounter: () => (counter = 0),
  },
});
