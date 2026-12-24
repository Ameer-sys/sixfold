let AC, out, noise, muted = false, busy = 0; const clips = {}
const NAMES = ['hello', 'locked', 'hologram', 'xray', 'skeleton', 'brain', 'core', 'surface', 'away', 'front', 'wave', 'lost', 'found', 'pulse', 'pulseok', 'second', 'identify', 'demo']
export const sound = {
  init() {
    if (AC) return AC.resume(); AC = new (window.AudioContext || window.webkitAudioContext)(); out = AC.createGain(); out.gain.value = .8; out.connect(AC.destination)
    noise = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    for (const n of NAMES) fetch(`assets/voice/${n}.mp3`).then(r => r.arrayBuffer()).then(b => AC.decodeAudioData(b)).then(b => { clips[n] = b }).catch(() => {})
  },
  get ac() { return AC }, get out() { return out }, get talking() { return performance.now() < busy }, get clips() { return Object.keys(clips).length },
  mute(m) { muted = m; if (out) out.gain.value = m ? 0 : .8 },
  say(n, force) { if (!AC || !clips[n] || (this.talking && !force)) return false; if (this.cur && force) try { this.cur.stop() } catch { /* already ended */ } const s = AC.createBufferSource(); s.buffer = clips[n]; s.connect(out); s.start(); this.cur = s; busy = performance.now() + clips[n].duration * 1000 + 250; return true },
  tone(f0, f1, l, v, at = 0) { if (!AC) return; const s = AC.createOscillator(), a = AC.createGain(), t = AC.currentTime + at; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + l); a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(v, t + .008); a.gain.exponentialRampToValueAtTime(.0001, t + l); s.connect(a).connect(out); s.start(t); s.stop(t + l) },
  air(f0, f1, l, v) { if (!AC) return; const s = AC.createBufferSource(), f = AC.createBiquadFilter(), a = AC.createGain(), t = AC.currentTime; s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + l); a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(v, t + l * .3); a.gain.exponentialRampToValueAtTime(.0001, t + l); s.connect(f).connect(a).connect(out); s.start(); s.stop(t + l) },
  click() { this.tone(1100, 760, .05, .07); this.tone(180, 90, .09, .12) }, tick() { this.tone(1900, 1700, .02, .025) }, lock() { this.tone(1500, 1500, .035, .018) }, sweep() { this.air(240, 3200, 1.1, .10); this.tone(58, 40, 1, .18) }, scan() { this.air(180, 1500, 2.4, .08); this.tone(52, 50, 4, .16) }, done() { this.tone(520, 520, .2, .05); this.tone(780, 780, .4, .05, .1) },
}
