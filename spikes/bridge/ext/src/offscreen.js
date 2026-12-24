// Runs in the hidden extension document. Only chrome.runtime is available here.
let port;
const jobs = {
  apis: () => ({ chrome: Object.keys(chrome), connectNative: typeof chrome.runtime.connectNative }),
  mic: () => hear(),
  stream: (id) => openStream(id),
  frame: () => grab(),
  connect: () => new Promise((resolve) => {
    port = chrome.runtime.connectNative('dev.exploroo.hub');
    port.onMessage.addListener((m) => resolve(m));
    port.onDisconnect.addListener(() => resolve({ error: chrome.runtime.lastError?.message }));
    port.postMessage({ kind: 'hello', from: 'offscreen' });
  }),
};
chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (!(m.offscreen in jobs)) return;
  Promise.resolve().then(() => jobs[m.offscreen](m.arg)).then(reply, (e) => reply({ error: `${e.name}: ${e.message}` }));
  return true;
});

let video;
async function openStream(id) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: id } } });
  video = Object.assign(document.createElement('video'), { srcObject: stream, muted: true });
  await video.play();
  return grab();
}
function grab() {
  const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
  const c = canvas.getContext('2d');
  c.drawImage(video, 0, 0);
  return { width: canvas.width, height: canvas.height, live: video.srcObject.getVideoTracks()[0].readyState, centre: [...c.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data] };
}
