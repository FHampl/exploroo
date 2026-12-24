# Voice spike: result

Run on 24 and 25 December 2026. M4 Max, 36 GB, Node 24.18, sherpa-onnx-node 2.0.4, CPU only, 2 threads.

**Pick: NVIDIA Parakeet TDT 0.6B v3 (int8), in the hub through sherpa-onnx, for English and for more languages.**
One pack covers 25 languages, Czech included. It is an offline model; live text comes from decoding the growing
buffer every 400 ms.

**Small pack for weak machines: Moonshine base English.** A fifth of the size and a quarter of the memory, but about
twice the errors on the Czech accent (18 words against 10, of 112) and no word times.

**Not settled: your own voice.** All speech here is synthetic. The Czech accent is macOS's Czech voice reading English
respelled in Czech ("Dis toutl das not meč de kvout"). It ranks engines; it does not predict the error rate for a
person. The spike's question is answered for synthetic speech only, until about 12 remarks are read aloud by you.

## Numbers

Word error rate in %, lower is better. Full table with every column: `results.md`.

| Engine | Pack MB | 5 native voices + Indian | Czech accent | Noise, 10 dB | Czech language | Decode 4.6 s, ms | Key release to final text, ms (median / worst) | Word on screen after it is said, s (median / p90) | Memory MB |
|---|---|---|---|---|---|---|---|---|---|
| **parakeet-v3** | 672 | 1.2 | 8.9 | 4.8 | 0.0 | 132 | 126 / 418 | 0.24 / 0.72 | 1901 |
| parakeet-ultra | 672 | 0.9 | 6.3 | 5.1 | 7.5 | 134 | 125 / 680 | 0.25 / 0.62 | 1860 |
| parakeet-redux | 671 | 2.7 | 21.4 | 11.6 | 10.0 | 159 | 160 / 662 | 0.32 / 1.06 | 1853 |
| **moonshine-base-en** | 141 | 1.5 | 16.1 | 12.5 | none | 50 | 40 / 53 | 0.25 / 1.55 | 516 |
| moonshine-tiny-en | 44 | 3.6 | 34.8 | 34.5 | none | 34 | 44 / 309 | 0.27 / 1.22 | 288 |
| nemotron-en-160 (streaming) | 662 | 0.7 | 8.9 | 8.0 | none | 1427 | 363 / 980 | 0.34 / 0.69 | 1845 |
| nemotron-en-560 (streaming) | 662 | 0.6 | 8.0 | 8.6 | none | 604 | 164 / 222 | 0.49 / 0.83 | 1847 |
| nemotron35-320 (streaming) | 682 | 2.1 | 13.4 | 23.5 | 27.5 | 787 | 208 / 772 | 0.43 / 0.74 | 1899 |
| nemotron35-560 (streaming) | 682 | 3.3 | 12.5 | 24.7 | 25.0 | 592 | 113 / 556 | 0.53 / 0.90 | 1901 |
| fastconformer-480 (streaming) | 137 | 8.3 | 24.1 | 26.5 | none | 176 | 34 / 50 | 0.66 / 0.96 | 508 |
| zipformer-en (streaming) | 145 | 15.2 | 44.6 | 39.0 | none | 159 | 34 / 49 | 0.56 / 0.74 | 295 |
| whisper-small-en | 376 | 1.8 | 7.1 | 8.6 | none | 460 | 987 / 3751 | 1.43 / 3.84 | 2180 |
| whisper-turbo | 1037 | 1.0 | 3.6 | 5.7 | 12.5 | 1030 | 1450 / 6911 | 1.68 / 7.17 | 3865 |

How to read it:

- **The Czech column is 12 remarks, 112 words.** One word is 0.9 points. v3, ultra, both English Nemotrons and Whisper
  small are within a few words of each other. Moonshine, redux, FastConformer and Zipformer are clearly behind.
  "Czech language" is 6 sentences, 40 words.
- **Speed was measured on a busy Mac.** Other work kept the system load between 12 and 113. v3 and Moonshine base had their
  live run repeated alone at a load of 26 to 29; the other rows ran three at a time at 42 to 113, so do not compare
  their delays closely. "Decode" is the best of 12 tries, 4 for streaming models.
- Final-text delays are for the ten short remarks. On the 17 s remark v3 took 166 ms and Moonshine base 4.8 s (0.4 and
  0.8 s in two earlier runs), so Moonshine needs its long remarks looked at before it ships.
- The scorer ignores case and punctuation and accepts "500" and "A500" for "a five hundred". v3 does write "A500".
- NVIDIA Parakeet Unified (streaming) was dropped before scoring: over 14 CPU minutes for 500 s of speech, unfinished.
- Whisper turbo is the most accurate on the accent and far too slow live. It also writes "Thank you." for silence. v3
  and Moonshine base write nothing for silence or white noise.

### Parakeet v3 in detail

- Load: 0.9 s, and 0.9 to 1.1 s when the file cache was bypassed. Under heavy load 2.2 s.
- A 17 s remark: final text 166 ms after release. Older words are frozen at a pause after 10 s, so delay does not grow.
- Live text rarely changes: 0.9% of shown words change between two updates. CPU while speaking: 66% of one core.
- Word times: 90% within 110 ms of the true start. A click in the middle of a word lands on that word 93% of the time and
  within one word 100% of the time. Computed over every word of 84 clean clips, final decode, not with real clicks.
- Memory: 1.8 GB after load, 2.0 GB after use (macOS `footprint`). This is the main cost.
- What it got wrong on the accent: "Should **safe** stay enabled **by a deck vote** loads?", "date **picture**",
  "**pool kit**", "invoice **step**". The hub's AI also sees the clicked element, which can repair some of these. Not tested.
- Biasing toward page words (`lib/hotwords.mjs`) cut errors from 8.9 to 7.1 (accent) and 4.8 to 3.6 (noise) in one run.
  The words were hand-picked from the remarks, so this is a best case. It needs beam search and a `bpe.vocab` file.

Without word times (Moonshine), a mark can be placed by decoding only the audio up to the click and counting words. That
hit the right word 36% of the time and within one word 73%, on 11 clicks. Not good enough for "this [1] total".

## Microphone

Granted. A headed Playwright Chromium on localhost read the real microphone 6 s after opening: not muted, 48 kHz, average level
0.0026, peak 0.027. No audio was stored. The log cannot tell whether macOS showed its prompt or had already allowed it.
Real speech was not transcribed.

## Code that worked

`lib/engines.mjs` is the piece to copy. The parts that matter:

```js
const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    transducer: { encoder: `${dir}/encoder.int8.onnx`, decoder: `${dir}/decoder.int8.onnx`, joiner: `${dir}/joiner.int8.onnx` },
    tokens: `${dir}/tokens.txt`, modelType: 'nemo_transducer', numThreads: 2, provider: 'cpu', debug: 0,
  },
});
const stream = recognizer.createStream();
stream.acceptWaveform({ samples, sampleRate: 16000 }); // Float32Array, mono
const { text, tokens, timestamps } = await recognizer.decodeAsync(stream); // off the main thread
```

- `Redecoder` turns this into live text: one decode at a time, every 400 ms, freezing old words past 10 s.
- `toWords` joins tokens into words with a start time. A token that starts with a space starts a word.
- Use `decodeAsync`. Pushing audio then held the main thread for at most 6 ms. The streaming API of sherpa-onnx-node has only
  a blocking `decode`, which held it for up to 961 ms.
- 2 threads is enough. 4 was barely faster and 8 was slower on the busy machine.
- Streaming models lose the first word if speech starts at once. Feeding 0.5 s of silence first fixed it. Parakeet v3
  does not need this.

## Model packs

| | Parakeet v3 (default) | Moonshine base (small) |
|---|---|---|
| Source | `csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8` | `csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27` |
| Commit | `1b9656b62082e659d631466eedad15e7fa75b2e0` | `8f4d6c58c03d40bcea40043bb7120a878f2bbef6` |
| Licence | CC-BY-4.0: credit NVIDIA in the notices and in settings | MIT (English models only) |
| Size | 671,607,391 bytes | 141,300,566 bytes |

URL: `https://huggingface.co/<source>/resolve/<commit>/<file>`

| File | Bytes | sha256 |
|---|---|---|
| Parakeet `encoder.int8.onnx` | 653312901 | `75746d7d8c3c386eb12e4a853f97bc821c577f2635aba078777ed3466c5dfd2f` |
| Parakeet `decoder.int8.onnx` | 11845274 | `0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5` |
| Parakeet `joiner.int8.onnx` | 6355277 | `cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98` |
| Parakeet `tokens.txt` | 93939 | `d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d` |
| Moonshine `decoder_model_merged.ort` | 109424400 | `d9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d` |
| Moonshine `encoder_model.ort` | 31326816 | `7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf` |
| Moonshine `tokens.txt` | 549350 | `2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049` |

Every tested pack is pinned the same way in `packs.json`. Other licences: ultra and redux CC-BY-4.0 (Moondream, trained
from v3), Nemotron English NVIDIA Open Model License, Nemotron 3.5 OpenMDW-1.1, Zipformer Apache-2.0. Whisper small is Apache-2.0 and turbo
MIT. All allow commercial use. FastConformer is CC-BY-4.0. Moonshine's older non-English models are not open: do not offer them.

### Installing a pack

`lib/install.mjs` does this, and `lib/offline-proof.mjs` proves it:

- The list of packs ships inside the hub: URL with a fixed commit, size and sha256 for each file.
- Take single files from Hugging Face, not the `.tar.bz2` from GitHub. Node cannot unpack bzip2 and an archive needs the space twice.
- Download to `<file>.part`, continue with an HTTP Range request, check the sha256, then rename. `pack.json` is written
  last, so its presence means the pack is complete. A test download stopped at a third resumed and passed its checksum.
  A damaged file was refused and deleted.
- Suggested folder, not tested: `~/Library/Application Support/Exploroo/speech/<pack>/` on macOS,
  `%LOCALAPPDATA%\Exploroo\speech\<pack>\` on Windows. Settings lists the size and can delete it.
- An installed pack makes no network call. With all network refused by `sandbox-exec`, Parakeet v3 still transcribed.
  With no pack and no network, the panel should say so and leave typing available.
- At the speed seen here, four downloads at once, the default pack took about 5.6 minutes.

## Spoken replies

**Pick: `chrome.tts` in the extension's worker.** All tests were muted (volume 0) and headless, so the times come from
the browser's events. Nobody has heard it yet, and the exact moment sound stops was not measured.

| Way | Works in | Start to first word, ms | Stop |
|---|---|---|---|
| `chrome.tts` | Service worker, no page needed | 51 warm, 0.7 to 2.5 s on first use | Event within 1 ms |
| `speechSynthesis` | Offscreen document and side panel, no click needed | 52 warm | Event within 3 ms |
| `speechSynthesis` in installed Edge 159 | A normal page, after a click | 49 warm, 1357 on first use | Under 1 ms |
| macOS `say` in the hub | macOS only, rendered to a file | 521 to 1310 median for the first audio | Process gone in 1 to 4 ms median |

- The extension route needs no code per system. Microsoft lists `tts`, `offscreen` and `sidePanel` as supported in Edge on
  Windows and macOS. `chrome.tts` itself was tested only in Chromium on macOS.
- Choose the voice by language. The default voice on this Mac is Zuzana, so English would be read by a Czech voice.
- Allow only voices on the device: `remote === false` in `chrome.tts`, `localService === true` in `speechSynthesis`.
  Otherwise a reply could be sent to a voice service.
- Say one muted word when a session starts. That moves the slow first use out of the way.
- An offscreen document opened only for `AUDIO_PLAYBACK` closes after 30 s without audio (Chrome's documentation).

## What changes in the architecture

1. **Voice table.** The hub engine with Parakeet v3 becomes the default for every browser. Chrome's own recognition drops
   from first choice to a possible later option; it was not tested, because Chrome is not installed.
2. **Speech runs in its own process,** started by the hub at the start of a voice session and stopped after some idle minutes.
   It holds 2 GB, takes about 1 s to load, and a crash in native code must not take the hub down.
3. **"Talk key to listening, 100 ms" needs care.** Record at once and buffer while the engine loads.
4. **Install size.** The sherpa-onnx package is 37 MB on Apple silicon and 24.5 MB on Windows, against a 50 MB budget for the
   whole hub. Either ship it with the speech pack or raise the budget. Recommended: with the pack.
5. **Moonshine is the small pack, not the English default.** Marks fall back to nearest-word placement there.
6. **Spoken replies move from the hub to the extension's worker.** A later desktop surface needs its own way.
7. **Audio crosses native messaging** from the extension to the hub: 16 kHz mono 16-bit is about 43 KB/s in base64. Not tested here.

## Still open

- Your voice through your microphone.
- Windows and slower laptops. The package exists; nothing was run. The 2 GB may be too much for an 8 GB machine.
- Scottish voice: not installed. Tara (Indian) could not be rendered. Voices used: US, British, Australian, Irish, South African, Indian, Czech.

## Run it again

`node spikes/voice/run.mjs` downloads about 6 GB of packs, builds the speech silently and prints the table. It reuses earlier
measurements; add `--fresh` to repeat them (about 20 minutes). Name engines to run only those: `run.mjs parakeet-v3`.
Building the speech needs macOS with Xcode's Swift compiler and the Zuzana voice.
Delete `spikes/voice/models/` to get the 6 GB back; git ignores it.
