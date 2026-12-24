const TEXT = 'I drafted a bug about the quote total. It says the total on the trip page does not match the quote.';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
globalThis.results = {};
chrome.runtime.onMessage.addListener((m) => { if (m.where) results[m.where] = m.r; });
globalThis.offscreen = () => chrome.offscreen.createDocument({ url: 'page.html?offscreen', reasons: ['AUDIO_PLAYBACK'], justification: 'spike' });
globalThis.chromeTts = async () => {
  let all = []; for (let i = 0; i < 40 && !all.length; i++) { all = await chrome.tts.getVoices(); await wait(50); }
  const local = all.filter((v) => !v.remote && v.lang?.startsWith('en')), v = local.find((v) => /Samantha/.test(v.voiceName)) ?? local[0];
  const out = { voices: all.length, local: local.length, voice: v?.voiceName, start: [], word: [], stop: [], errors: [] };
  for (let i = 0; i < 6; i++) {
    const t = performance.now(); let onStop;
    await new Promise((r) => { const to = setTimeout(() => { out.errors.push('timeout'); r(); }, 4000);
      chrome.tts.speak(TEXT, { volume: 0, voiceName: v?.voiceName, onEvent: (e) => {
        if (e.type === 'start') out.start.push(performance.now() - t);
        if (e.type === 'word' && out.word.length <= i) { out.word.push(performance.now() - t); clearTimeout(to); r(); }
        if (e.type === 'error') { out.errors.push(e.errorMessage); clearTimeout(to); r(); }
        if (['interrupted', 'cancelled', 'end'].includes(e.type)) onStop?.(); } }); });
    const c = performance.now(), s = new Promise((r) => { onStop = r; setTimeout(r, 2000); }); chrome.tts.stop(); await s; out.stop.push(performance.now() - c); await wait(150);
  }
  return out;
};
