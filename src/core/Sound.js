import { clamp, smooth } from '../data/timeline.js'

/** Everything you hear is made here, from noise and sine waves. Nothing is downloaded. */
export class Sound {
  constructor() { this.on = false }

  init() {
    const c = (this.c = new (window.AudioContext || window.webkitAudioContext)())
    this.out = c.createGain(); this.out.gain.value = 0
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6
    this.out.connect(lim).connect(c.destination)
    const len = c.sampleRate * 4, nb = (this.nb = c.createBuffer(2, len, c.sampleRate))
    for (let ch = 0; ch < 2; ch++) { const d = nb.getChannelData(ch); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 3.2 } }
    const ir = c.createBuffer(2, c.sampleRate * 5, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2) }
    this.rev = c.createConvolver(); this.rev.buffer = ir
    const rg = c.createGain(); rg.gain.value = 0.55; this.rev.connect(rg).connect(this.out)
    const loop = (type, f, q, rate = 1) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = rate; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(0, Math.random() * 3); return { f: fl, g } }
    this.swell = loop('lowpass', 900, 0.4); this.spray = loop('highpass', 1800, 0.3, 1.4); this.deep = loop('lowpass', 95, 1.1, 0.5); this.mid = loop('bandpass', 220, 0.7, 0.7)
    // two detuned partials far below: the size of the place
    this.hum = [41, 61.7].map((f) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = 0; o.connect(g).connect(this.out); o.start(); return g })
  }

  toggle(v = !this.on) {
    if (!this.c) this.init()
    this.on = v
    this.c.resume()
    this.out.gain.setTargetAtTime(v ? 0.85 : 0, this.c.currentTime, 0.25)
    return v
  }

  tone(f0, f1, dur, vol, { type = 'sine', wet = 0.6, at = 0, attack = 0.005 } = {}) {
    if (!this.on) return
    const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), w = c.createGain()
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    w.gain.value = wet; o.connect(g); g.connect(this.out); g.connect(w).connect(this.rev); o.start(t); o.stop(t + dur + 0.05)
  }

  burst(type, f0, f1, dur, vol, { wet = 0.5, q = 0.8, at = 0, attack = 0.004 } = {}) {
    if (!this.on) return
    const c = this.c, t = c.currentTime + at, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), w = c.createGain()
    s.buffer = this.nb; s.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    w.gain.value = wet; s.connect(fl).connect(g); g.connect(this.out); g.connect(w).connect(this.rev); s.start(t, Math.random() * 3); s.stop(t + dur + 0.05)
  }

  ping(loud = 1) { this.tone(3180, 3120, 0.5, 0.16 * loud, { wet: 1.3 }); this.tone(3140, 3080, 1.3, 0.035 * loud, { at: 0.9, wet: 1.6, attack: 0.2 }); this.tone(3100, 3050, 1.6, 0.018 * loud, { at: 1.7, wet: 1.6, attack: 0.3 }) }
  lamp(on = true) { this.burst('bandpass', on ? 900 : 500, 160, 0.13, 0.9, { q: 1.5, wet: 0.8 }); this.tone(on ? 98 : 70, 49, 0.4, 0.25, { wet: 0.5 }); if (on) this.tone(118, 120, 1.4, 0.02, { type: 'sawtooth', wet: 0.2 }) }
  splash() { this.burst('lowpass', 5200, 260, 1.7, 1.3, { wet: 0.5 }); this.burst('bandpass', 900, 300, 2.6, 0.5, { at: 0.12 }); this.tone(74, 34, 0.9, 0.5) }
  implode() { this.burst('highpass', 1200, 7000, 0.11, 0.7, { attack: 0.09 }); this.tone(130, 24, 1.8, 0.9, { at: 0.1, wet: 1 }); this.burst('lowpass', 3400, 70, 2.2, 2.2, { at: 0.1, wet: 1.2 }); for (let i = 0; i < 14; i++) this.tone(2400 + Math.random() * 4200, 1900 + Math.random() * 2000, 0.25 + Math.random() * 0.4, 0.018, { at: 0.3 + Math.random() * 1.3, wet: 1 }) }
  thud() { this.tone(66, 28, 0.9, 0.7, { wet: 0.7 }); this.burst('lowpass', 420, 60, 1.5, 1.3) }
  whale() { const f = 130 + Math.random() * 90; this.tone(f, f * (Math.random() > 0.5 ? 1.6 : 0.62), 2.6, 0.05, { attack: 0.7, wet: 2.4 }) }
  tick() { this.burst('bandpass', 2600, 1500, 0.035, 0.25, { q: 3, wet: 0.1 }) }

  update(s, y, speed, dt) {
    if (!this.on) return
    const t = this.c.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.18), air = clamp(y / 2 + 0.5), near = Math.exp(-Math.max(0, y) / 60), sh = 1 - smooth(3, 60, -y), dp = smooth(30, 420, -y)
    const wv = 0.75 + 0.25 * Math.sin(t * 0.7) * Math.sin(t * 0.31 + 1)
    set(this.swell.g.gain, air * (0.25 + 0.6 * near) * wv); set(this.swell.f.frequency, 500 + 700 * wv); set(this.spray.g.gain, air * near * 0.10 * wv)
    set(this.mid.g.gain, (1 - air) * (0.10 + 0.35 * sh) + Math.min(0.5, speed * 0.22)); set(this.mid.f.frequency, 160 + speed * 240)
    set(this.deep.g.gain, (1 - air) * (0.5 + 0.9 * dp)); set(this.hum[0].gain, (1 - air) * 0.10 * dp); set(this.hum[1].gain, (1 - air) * 0.055 * dp)
    if (s > 7.2 && s < 13 && Math.random() < dt * 0.13) this.whale()
  }
}
