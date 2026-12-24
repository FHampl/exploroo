// Renders text to 16 kHz mono WAV without playing it, and prints the start sample of every word.
// Input lines on stdin: voiceIdentifierOrName \t outPath \t text
import AVFoundation
let synth = AVSpeechSynthesizer()
let voices = AVSpeechSynthesisVoice.speechVoices()
while let line = readLine() {
  let p = line.components(separatedBy: "\t"); if p.count < 3 { continue }
  guard let v = voices.first(where: { $0.name.hasPrefix(p[0]) && ($0.language.hasPrefix("en") || $0.language.hasPrefix("cs")) }) else { print("{\"out\":\"\(p[1])\",\"error\":\"no voice\"}"); continue }
  let u = AVSpeechUtterance(string: p[2]); u.voice = v
  var pcm: [Float] = [], rate = 0.0, marks: [[Double]] = [], done = false
  synth.write(u, toBufferCallback: { b in
    guard let b = b as? AVAudioPCMBuffer else { return }
    if b.frameLength == 0 { done = true; return }
    rate = b.format.sampleRate; let n = Int(b.frameLength)
    if let f = b.floatChannelData { pcm += UnsafeBufferPointer(start: f[0], count: n) }
    else if let i = b.int16ChannelData { pcm += UnsafeBufferPointer(start: i[0], count: n).map { Float($0) / 32768 } }
  }, toMarkerCallback: { ms in
    for m in ms where m.mark == .word { marks.append([Double(m.textRange.location), Double(m.textRange.length), Double(m.byteSampleOffset)]) }
  })
  let end = Date().addingTimeInterval(20)
  while !done && Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
  RunLoop.main.run(until: Date().addingTimeInterval(0.05))
  let raw = p[1] + ".f32"
  pcm.withUnsafeBytes { try! Data($0).write(to: URL(fileURLWithPath: raw)) }
  print("{\"out\":\"\(p[1])\",\"voice\":\"\(v.identifier)\",\"rate\":\(rate),\"samples\":\(pcm.count),\"marks\":\(marks)}"); fflush(stdout)
}
