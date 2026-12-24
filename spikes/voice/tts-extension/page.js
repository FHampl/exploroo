// Every utterance has volume 0: this test must stay silent.
const TEXT = 'I drafted a bug about the quote total. It says the total on the trip page does not match the quote.';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function web() {
  for (let i = 0; i < 40 && !speechSynthesis.getVoices().length; i++) await wait(50);
  const all = speechSynthesis.getVoices(), voice = all.find((v) => v.localService && v.lang === 'en-US' && /Samantha/.test(v.name)) ?? all.find((v) => v.localService && v.lang.startsWith('en'));
  const out = { voices: all.length, local: all.filter((v) => v.localService).length, voice: voice?.name, start: [], word: [], stop: [], errors: [] };
  for (let i = 0; i < 6; i++) {
    const u = new SpeechSynthesisUtterance(TEXT); u.volume = 0; if (voice) u.voice = voice; const t = performance.now();
    const res = await new Promise((r) => { const to = setTimeout(() => r('timeout'), 4000);
      u.onstart = () => out.start.push(performance.now() - t); u.onboundary = () => { if (out.word.length <= i) { out.word.push(performance.now() - t); clearTimeout(to); r('ok'); } };
      u.onerror = (e) => { clearTimeout(to); r(e.error); }; u.onend = () => { clearTimeout(to); r('end'); }; speechSynthesis.speak(u); });
    if (res !== 'ok') out.errors.push(res);
    if (speechSynthesis.speaking) { const c = performance.now(); const ended = new Promise((r) => { u.onend = u.onerror = r; setTimeout(r, 2000); }); speechSynthesis.cancel(); await ended; out.stop.push(performance.now() - c); }
    await wait(150);
  }
  return out;
}
const where = location.search.slice(1);
if (where) web().then((r) => chrome.runtime.sendMessage({ where, r }));
document.querySelector('#open').onclick = async () => { const w = await chrome.windows.getCurrent(); await chrome.sidePanel.open({ windowId: w.id }); };
