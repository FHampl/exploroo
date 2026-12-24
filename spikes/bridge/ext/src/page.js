globalThis.call = async (call, arg) => {
  const r = await chrome.runtime.sendMessage({ call, arg });
  if (r?.error) throw new Error(r.error);
  return r?.value;
};
globalThis.loadedAt = Date.now();
document.getElementById('b')?.addEventListener('click', (e) => { document.getElementById('s').textContent = `clicked trusted=${e.isTrusted}`; });
if (location.pathname === '/panel.html') chrome.runtime.onMessage.addListener((m) => { if (m.panel === 'close') window.close(); });
