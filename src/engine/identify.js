import { V, clamp, lerp } from './math.js'
import { facing } from './track.js'
// Live recognition: watches what moves, what appears, and what you are doing. Every value is measured.
const PARTS = [['head', 'Head', 1.0], ['jaw', 'Jaw', .5], ['neck', 'Neck', .5], ['chest', 'Chest', 1.1], ['spine', 'Spine', .9], ['shL', 'Left shoulder', .6], ['shR', 'Right shoulder', .6], ['elL', 'Left elbow', .5], ['elR', 'Right elbow', .5], ['handL', 'Left hand', .8], ['handR', 'Right hand', .8], ['foreL', 'Left forearm', .8], ['foreR', 'Right forearm', .8], ['knL', 'Left knee', .6], ['knR', 'Right knee', .6], ['eyeL', 'Left eye', .28], ['eyeR', 'Right eye', .28]]
const deg = (a, b, c) => Math.round(Math.acos(clamp(V.d(V.n(V.s(a, b)), V.n(V.s(c, b))), -1, 1)) * 57.3)
export class Identify {
  constructor(on) { this.st = {}; this.log = []; this.on = on; this.next = 0; this.i = 0; this.cool = {}; this.waves = { L: [], R: [] }; this.f = 'front'; this.ft = 0 }
  say(k, text, T, gap = 6) { if (T - (this.cool[k] ?? -99) < gap) return false; this.cool[k] = T; this.log.unshift({ text, t: T }); this.log.length = Math.min(4, this.log.length); this.on(k, text); return true }
  run(b, r, dt, T, live) {
    if (!r) { for (const k in this.st) this.st[k].want = false; this.fade(dt); return }
    const j = r.joints, h = r.hands, pos = { ...j, handL: h.L[9], handR: h.R[9], foreL: V.m(j.elL, h.L[0]), foreR: V.m(j.elR, h.R[0]), eyeL: b.face && b.eyes?.L, eyeR: b.face && b.eyes?.R }, cm = b.sp / 100, back = facing(b.theta) === 'back'
    for (const [k, name, size] of PARTS) {
      const p = pos[k], s = this.st[k] ??= { k, name, v: 0, a: 0, life: 0, age: 0 }; const q = p && p[0] > .02 && p[0] < b.asp - .02 && p[1] > .03 && p[1] < .985 && !(back && (k === 'jaw' || k === 'chest')) && !(!back && k === 'spine') && !(/^kn/.test(k) && !(r.vis[r.ix?.femL ?? 42] > .5))
      if (!q) { s.ok = false; s.life = 0; continue }
      const sp = s.p && s.ok ? Math.hypot(p[0] - s.p[0], p[1] - s.p[1]) / dt / cm : 0; s.v = lerp(s.v, Math.min(sp, 400), 1 - Math.exp(-dt * 7)); s.p = p; s.ok = true; s.size = size * 100 * r.s
      if (s.v > 26 && k !== 'neck' && k !== 'spine') s.life = Math.max(s.life, 1.7)
    }
    // something is always being examined, even when you stand still
    if (T > this.next) { const c = PARTS.map(q => this.st[q[0]]).filter(s => s?.ok && s.life <= 0); if (c.length) { c[(this.i = (this.i + 5) % c.length)].life = 2.6 } this.next = T + .95 }
    if (this.st.head?.ok) this.st.head.life = 1
    const act = Object.values(this.st).filter(s => s.ok && s.life > 0).sort((a, b) => (b.k === 'head') - (a.k === 'head') || b.v - a.v).slice(0, 5); for (const s of Object.values(this.st)) { s.want = act.includes(s); s.life -= dt }
    const m = b.meas, val = { head: m ? `turn ${Math.round(m.yaw)}°, tilt ${Math.round(m.pitch + 10)}°` : back ? 'seen from behind' : '', jaw: m ? (m.open > .05 ? 'open' : 'closed') : '', elL: `bend ${180 - deg(j.shL, j.elL, h.L[0])}°`, elR: `bend ${180 - deg(j.shR, j.elR, h.R[0])}°`, eyeL: m ? `${Math.round(m.el * 20) * 5}% open` : '', eyeR: m ? `${Math.round(m.er * 20) * 5}% open` : '', handL: b.hands.L ? (b.hands.L.pinch ? 'pinching' : `${b.hands.L.count} up`) : '', handR: b.hands.R ? (b.hands.R.pinch ? 'pinching' : `${b.hands.R.count} up`) : '', knL: `bend ${180 - deg(j.hipL ?? r.at('pelvis', [-77, -160, 44]), j.knL, j.anL)}°`, knR: `bend ${180 - deg(j.hipR ?? r.at('pelvis', [77, -160, 44]), j.knR, j.anR)}°`, chest: m && live ? `${Math.round(m.cm)} cm away` : '', spine: `lean ${Math.round(Math.acos(clamp(r.T[1][1], -1, 1)) * 57.3)}°` }
    for (const s of act) s.text = s.v > 22 ? `${Math.round(s.v / 5) * 5} cm/s` : val[s.k] ?? ''
    this.fade(dt); this.acts(b, r, T, live, back)
  }
  fade(dt) { for (const s of Object.values(this.st)) { s.a = clamp(s.a + (s.want ? dt / .38 : -dt / .3)); s.age = s.a > 0 ? s.age + dt : 0 } }
  acts(b, r, T, live, back) {
    const f = facing(b.theta); if (f !== this.f0) { this.f0 = f; this.ft = T }
    if (f !== this.f && T - this.ft > .45) { const was = this.f; this.f = f; if (f === 'back') this.say('away', 'Facing away', T, 1); else if (f === 'front' && was !== 'front') this.say(this.wasBack ? 'front' : 'fwd', 'Facing the camera', T, 1); else this.say('side' + f, `Turning ${f}`, T, 2); this.wasBack = f === 'back' || (this.wasBack && f !== 'front') }
    const h = r.hands, j = r.joints, sh = Math.max(j.shL[1], j.shR[1]), H = j.head, u = 100 * r.s, L = h.L[9], R = h.R[9], vis = b.sim || (b.hands.L && b.hands.R)
    if (vis && L[1] > H[1] && R[1] > H[1]) this.say('armsup', 'Both arms raised', T, 5); else if (vis && f === 'front' && Math.hypot(L[0] - R[0], L[1] - R[1]) < 1.1 * u) this.say('together', 'Hands together', T, 6)
    if (vis && f === 'front' && (L[0] - R[0]) > 1.6 * u && L[1] < sh) this.say('cross', 'Arms crossed', T, 8)
    if (vis && Math.abs(L[0] - R[0]) > 11 * u) this.say('wide', 'Arms spread', T, 6)
    for (const s of 'LR') if (b.sim || b.hands[s]) { const q = this.waves[s], x = h[s][9][0] - h[s][0][0] * .0 - (s === 'L' ? j.elL[0] : j.elR[0]); q.push([T, x]); while (T - q[0][0] > 1.3) q.shift(); let n = 0, ext = q[0][1], dir = 0; for (const [, v] of q) { if (dir >= 0 && v < ext - .45 * u) { n++; dir = -1; ext = v } else if (dir <= 0 && v > ext + .45 * u) { n++; dir = 1; ext = v } else if ((dir >= 0 && v > ext) || (dir <= 0 && v < ext)) ext = v } if (n >= 4 && h[s][9][1] > sh) this.say('wave', `Waving, ${s === 'L' ? 'left' : 'right'} hand`, T, 9) }
    if (live && b.jh?.length > 8) { const a = b.jh.map(q => q[1]), m = a.reduce((x, y) => x + y) / a.length, sd = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); if (sd > .014) this.say('talk', 'Talking', T, 9) }
    if (live && !back) for (const s of 'LR') if (b.hands[s] && b.mouth && b.face && Math.hypot(h[s][8][0] - b.mouth[0], h[s][8][1] - b.mouth[1]) < .75 * u) this.say('touch', 'Touching your face', T, 9)
    if (Math.abs(r.T[1][0]) > .2) this.say('lean', `Leaning ${r.T[1][0] > 0 ? 'right' : 'left'}`, T, 6)
    if (live) { (this.zz ??= []).push([T, b.sp]); while (T - this.zz[0][0] > 1.2) this.zz.shift(); const g = b.sp / this.zz[0][1]; if (g > 1.22) this.say('near', 'Coming closer', T, 5); else if (g < .82) this.say('far', 'Moving back', T, 5) }
  }
}
