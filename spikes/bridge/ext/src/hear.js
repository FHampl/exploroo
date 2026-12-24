// Opens the microphone for a moment and measures it. Shared by the panel, the hidden document and a plain extension tab.
globalThis.hear = async () => {
  const state = async () => (await navigator.permissions.query({ name: 'microphone' })).state;
  const before = await state();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    let peak = 0;
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const data = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(data);
      peak = Math.max(peak, ...data);
    }
    const device = stream.getAudioTracks()[0].label;
    stream.getTracks().forEach((t) => t.stop());
    return { before, after: await state(), device, peak: Math.round(peak * 100) / 100 };
  } catch (e) { return { before, after: await state(), error: `${e.name}: ${e.message}` }; }
};
