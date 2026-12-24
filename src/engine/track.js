import { V, clamp, lerp, ss, Euro, basis, quat, axes, slerp, angle } from './math.js'
// View space: x 0..aspect (mirrored, like a mirror), y up 0..1, z toward the viewer.
const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0', MP = 'https://storage.googleapis.com/mediapipe-models/'
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
export const facing = th => { const d = Math.abs(wrap(th)) * 57.3; return d < 28 ? 'front' : d > 140 ? 'back' : wrap(th) > 0 ? 'right' : 'left' }

export class Body {
  constructor() {
    this.fPose = new Euro(1.5, 10, 1.6, 14); this.fFace = new Euro(1.8, 16, 1.2, 5); this.fHand = { L: new Euro(2, 14, 1.4, 6), R: new Euro(2, 14, 1.4, 6) }
    this.P = null; this.poseT = this.faceT = -9; this.sp = .6; this.k = 1; this.hr = 1; this.q = null; this.hq = null; this.hpos = null; this.vy = 0; this.lastYaw = 0
    this.face = null; this.hands = {}; this.objects = []; this.meas = null; this.jaw = 0; this.blinks = 0; this.form = 0; this.theta = 0
  }
  get present() { return !!this.P && this.T - this.poseT < .5 }
  readPose(img, world, asp, T) {
    const s0 = this.sp, raw = img.map((p, i) => [(1 - p.x) * asp, 1 - p.y, -world[i].z * s0, p.visibility ?? 1])
    this.feedPose(raw, world.map(w => [-w.x, -w.y, -w.z]), T)
  }
  feedPose(raw, Wd, T) {
    const dt = clamp(T - this.poseT, .001, .2)
    let a = 0, b = 0
    for (const [i, j] of [[11, 12], [11, 23], [12, 24], [23, 24], [0, 11], [0, 12], [11, 13], [12, 14]]) if (raw[i][3] > .5 && raw[j][3] > .5) { a += Math.hypot(raw[i][0] - raw[j][0], raw[i][1] - raw[j][1]); b += Math.hypot(Wd[i][0] - Wd[j][0], Wd[i][1] - Wd[j][1]) }
    if (b > .1) this.sp = T - this.poseT > .5 ? a / b : lerp(this.sp, a / b, 1 - Math.exp(-dt * 5))
    for (let i = 0; i < raw.length; i++) raw[i][2] = Wd[i][2] * this.sp
    const P = this.P = this.fPose.run(raw, T); const fresh = T - this.poseT < .5; this.poseT = T
    const w3 = V.l(V.s(Wd[11], Wd[12])); this.k = lerp(this.k, clamp(w3 / .34, .82, 1.12), 1 - Math.exp(-dt * 1.2))
    this.mm = this.sp / 1000 * this.k
    // which way is the body facing? the face detector is the referee
    const seen = T - this.faceT < .25; let ex = V.s(P[12], P[11]); let th = Math.atan2(-ex[2], ex[0])
    // left and right can swap when you face away, so there are two candidates half a turn apart: keep the one motion allows
    const flip = () => { ex = V.k(ex, -1); th = wrap(th + Math.PI) }
    if (T - this.faceT < .1 && Math.abs(this.lastYaw) < .95) { if (Math.abs(th) > Math.PI / 2) flip() } else if (fresh && this.yaw !== undefined && Math.abs(wrap(th - this.yaw - this.vy * .06)) > Math.PI / 2) flip()
    { const old = this.yaw; this.yaw = fresh && old !== undefined ? wrap(old + wrap(th - old) * (1 - Math.exp(-dt * 11))) : th; this.vy = fresh && old !== undefined ? clamp(lerp(this.vy, wrap(this.yaw - old) / dt, 1 - Math.exp(-dt * 6)), -6, 6) : 0 }
    this.theta = this.yaw
    const hips = P[23][3] > .55 && P[24][3] > .55, up = hips ? V.s(V.m(P[11], P[12]), V.m(P[23], P[24])) : null
    const y = V.n(up ? [up[0], up[1], up[2] * .5] : V.n(V.a([0, 1.3, 0], V.n(V.a([0, 1, 0], V.n(ex), -V.n(ex)[1])), 1)))
    let x = V.n(V.a(ex, y, -V.d(ex, y))); const q = quat([x, y, V.x(x, y)])
    this.q = this.q && fresh ? slerp(this.q, q, 1 - Math.exp(-dt * (7 + 14 * angle(this.q, q)))) : q; this.hips = hips
    if (!seen) this.headFromPose(P, dt, fresh)
  }
  headFromPose(P, dt, fresh) {
    const [tx, ty, tz] = axes(this.q); let e = V.s(P[8], P[7]); if (V.d(e, tx) < 0) e = V.k(e, -1)
    const ex = V.n(V.a(V.n(e), tx, .9)), q = quat(basis(ex, V.n(V.a(ty, [0, 1, 0], .6)))), pos = V.m(P[7], P[8])
    this.hq = this.hq && fresh ? slerp(this.hq, q, 1 - Math.exp(-dt * 8)) : q; this.hs = this.mm * this.hr
    const el = V.n(e), c = V.a(pos, tz, 0); this.setHead([0, 521, 0], c, dt, fresh); void el
  }
  setHead(anchor, at, dt, fresh) {
    const [x, y, z] = axes(this.hq), s = this.hs, o = [0, 1, 2].map(i => at[i] - s * (x[i] * anchor[0] + y[i] * anchor[1] + z[i] * anchor[2]))
    const c = [0, 1, 2].map(i => o[i] + s * (y[i] * 540)), k = fresh && this.hc && V.l(V.s(c, this.hc)) < .3 ? 1 - Math.exp(-dt * 22) : 1
    this.hc = this.hc ? V.m(this.hc, c, k) : c; this.ho = [0, 1, 2].map(i => this.hc[i] - s * y[i] * 540)
  }
  readFace(lm, asp, T) {
    if (!lm) { if (T - this.faceT > .25) { this.face = null; this.meas = null } return }
    const f = this.face = this.fFace.run(lm.map(p => [(1 - p.x) * asp, 1 - p.y, -p.z * asp]), T), D = (a, b) => V.l(V.s(f[a], f[b])), dt = clamp(T - this.faceT, .001, .2), fresh = dt < .2
    const B = basis(V.s(f[234], f[454]), V.s(f[10], f[152])), q = quat(B); this.hq = this.hq ? slerp(this.hq, q, fresh ? .75 : .4) : q; this.lastYaw = Math.asin(clamp(B[2][0], -1, 1)); this.faceT = T
    const hs = D(234, 454) / 134; this.hr = lerp(this.hr, clamp(hs / this.mm || 1, .75, 1.35), .08); this.hs = this.hs ? lerp(this.hs, hs, .3) : hs
    const eye = [33, 133, 263, 362].reduce((s, i) => V.a(s, f[i], .25), [0, 0, 0]); this.eyes = { R: V.m(f[33], f[133]), L: V.m(f[263], f[362]) }; this.mouth = V.m(f[13], f[14]); this.setHead(this.rig.eye, [eye[0], eye[1], this.P ? this.torsoZ() : 0], dt, fresh)
    const open = D(13, 14) / D(10, 152); this.jaw = lerp(this.jaw, clamp((open - .012) * 4.2, 0, .5), .5); (this.jh ??= []).push([T, open]); while (this.jh.length && T - this.jh[0][0] > 1.2) this.jh.shift()
    const o = (a, b, c, d, e, g) => clamp(((D(a, b) + D(c, d)) / 2 / D(e, g) - .08) / .22), er = o(159, 145, 158, 153, 33, 133), el = o(386, 374, 385, 380, 263, 362)
    if ((er + el) / 2 < .22) { if (!this.shut) this.blinks++; this.shut = true } else if ((er + el) / 2 > .4) this.shut = false
    const ir = (D(469, 471) + D(474, 476)) / 2
    this.meas = { er, el, open, yaw: this.lastYaw * 57.3, pitch: Math.asin(clamp(B[2][1], -1, 1)) * 57.3, roll: Math.asin(clamp(B[0][1], -1, 1)) * 57.3, cm: 1.17 * .714 * asp / ir }
  }
  torsoZ() { return (this.P[11][2] + this.P[12][2]) / 2 }
  readHands(list, asp, T) {
    const P = this.present ? this.P : null, got = list.slice(0, 2).map(l => ({ p: l.map(q => [(1 - q.x) * asp, 1 - q.y, -q.z * asp]) }))
    for (const h of got) { const x = h.p[0]; if (P) { const a = Math.hypot(x[0] - P[15][0], x[1] - P[15][1]), b = Math.hypot(x[0] - P[16][0], x[1] - P[16][1]); h.s = a < b ? 'L' : 'R'; if (this.swapped) h.s = h.s === 'L' ? 'R' : 'L' } else h.s = x[0] > asp / 2 ? 'R' : 'L' }
    if (got.length === 2 && got[0].s === got[1].s) { got.sort((a, b) => a.p[0][0] - b.p[0][0]); got[0].s = 'L'; got[1].s = 'R' }
    const out = {}
    for (const { p: raw, s } of got) {
      const old = this.hands[s], p = this.fHand[s].run(raw, T), D = (a, b) => V.l(V.s(p[a], p[b])), size = Math.max(D(0, 9), D(5, 17) * 1.2), pd = Math.hypot(p[4][0] - p[8][0], p[4][1] - p[8][1]) / size
      const open = D(8, 0) > size * 1.12, near = open && pd < (old?.pinch ? .42 : .27),   // a closed fist is not a pinch
        n = near ? (old?.near ?? 0) + 1 : 0, miss = near ? 0 : (old?.miss ?? 9) + 1, pinch = old?.pinch ? miss < 3 : n >= 2
      const m = V.m(p[4], p[8]), c = old?.cur && T - old.t < .3 ? old.cur : [m[0], m[1]], k = clamp(.24 + Math.hypot(m[0] - c[0], m[1] - c[1]) * 15, .24, .92)
      let cnt = 0;[8, 12, 16, 20].forEach((t, i) => { if (D(0, t) > D(0, [6, 10, 14, 18][i]) * 1.12 && D(t, [5, 9, 13, 17][i]) > size * .52) cnt++ }); if (D(4, 17) > D(3, 17) * 1.04 && D(4, 5) > size * .45) cnt++
      out[s] = { p, size, pd, pinch, was: old?.pinch ?? false, near: n, miss, cur: [lerp(c[0], m[0], k), lerp(c[1], m[1], k)], count: cnt, t: T, held: old?.held ?? 0 }
    }
    for (const s of 'LR') if (!out[s] && this.hands[s] && T - this.hands[s].t < .18) out[s] = { ...this.hands[s], was: this.hands[s].pinch }
    this.hands = out
  }
  step(dt, T) { this.T = T; this.form = clamp(this.form + (this.present ? dt / 1.1 : -dt / 1.6)); if (T - this.poseT > 2.5) { this.P = null; this.face = null } }
}

export function makeRig(rig) {
  const ix = Object.fromEntries(rig.parts.map((n, i) => [n, i])), M = new Float32Array(rig.parts.length * 12), vis = new Float32Array(rig.parts.length), hs = { L: {}, R: {} }
  const put = (n, [x, y, z], s, t) => { const o = ix[n] * 12; for (let r = 0; r < 3; r++) { M[o + r * 4] = x[r] * s; M[o + r * 4 + 1] = y[r] * s; M[o + r * 4 + 2] = z[r] * s; M[o + r * 4 + 3] = t[r] } }
  const at = (n, p) => { const o = ix[n] * 12; return [0, 1, 2].map(r => M[o + r * 4] * p[0] + M[o + r * 4 + 1] * p[1] + M[o + r * 4 + 2] * p[2] + M[o + r * 4 + 3]) }
  const off = (R, s, a, p) => [0, 1, 2].map(i => p[i] - s * (R[0][i] * a[0] + R[1][i] * a[1] + R[2][i] * a[2]))
  const seg = (n, A, B, N, fl) => { const d = V.s(B, A), L = Math.max(V.l(d), 1e-4), y = V.k(d, 1 / L), z = V.n(V.a(N, y, -V.d(N, y))), x = V.k(V.x(y, z), fl); put(n, [x, y, z], L, A) }
  const sh = rig.shR, J = { R: sh, L: [-sh[0], sh[1], sh[2]] }, out = { M, vis, at, hands: {}, joints: {} }
  return (b, dt) => {
    const P = b.P; if (!P || !b.hq) return null; const k = 1 - Math.exp(-dt * 7), T = axes(b.q), s = b.mm, mid = V.m(P[11], P[12]), to = off(T, s, [0, sh[1], sh[2]], mid); put('torso', T, s, to)
    const set = (n, v) => { vis[ix[n]] = lerp(vis[ix[n]], v, k) }; for (const n of ['torso', 'skull', 'jaw', 'shL', 'shR', 'pelvis']) set(n, 1)
    const Hx = axes(b.hq); put('skull', Hx, b.hs, b.ho)
    { const c = Math.cos(b.jaw), q = Math.sin(b.jaw), [x, y, z] = Hx, y2 = V.a(V.k(y, c), z, -q), z2 = V.a(V.k(z, c), y, q), piv = at('skull', rig.jaw); void y2; const yy = V.a(V.k(y, c), z, q), zz = V.a(V.k(z, c), y, -q); put('jaw', [x, yy, zz], b.hs, off([x, yy, zz], b.hs, rig.jaw, piv)) }
    for (const S of 'LR') { const p = S === 'L' ? P[11] : P[12], j = at('torso', J[S]); let d = V.s([p[0], p[1], p[2]], j); const l = V.l(d), m = .09 * 1000 * s; if (l > m) d = V.k(d, m / l); put('sh' + S, T, s, V.a(to, d)); out.joints['sh' + S] = V.a(j, d) }
    if (b.hips) { const hm = V.m(P[23], P[24]), ex = V.s(P[24], P[23]), hR = basis(V.n(V.a(V.n(ex), T[0], 1.2)), V.n(V.a(T[1], [0, 1, 0], .5))); let o = off(hR, s, [0, rig.hipR[1], rig.hipR[2]], hm); const c0 = V.a(to, [0, 0, 0]), dl = V.s(o, c0), L = V.l(dl), mx = .16 * 1000 * s; if (L > mx) o = V.a(c0, dl, mx / L); put('pelvis', hR, s, o) } else put('pelvis', T, s, to)
    const show = i => P[i][3] > .3 || P[i][1] < .02 || P[i][0] < 0 || P[i][0] > b.asp ? 1 : 0
    for (const S of 'LR') {
      const fl = S === 'R' ? -1 : 1, [e, w, pk, id] = S === 'L' ? [13, 15, 17, 19] : [14, 16, 18, 20], h = b.hands[S], st = hs[S], sj = out.joints['sh' + S], ze = P[e]
      let wr = [P[w][0], P[w][1], P[w][2]]; if (h) wr = [h.p[0][0], h.p[0][1], P[w][2]]
      let rel, N
      if (h) { rel = h.p.map(q => [q[0] - h.p[0][0], q[1] - h.p[0][1], q[2] - h.p[0][2]]) } else {
        const fa = V.n(V.s(wr, ze)), g = V.s(V.m(P[pk], P[id]), P[w]), D = V.n(V.a(fa, V.n(g), P[pk][3] > .5 ? .8 : 0)); let n = V.k(V.x(V.s(P[id], P[w]), V.s(P[pk], P[w])), fl); if (V.l(n) < 1e-6) n = T[2]; n = V.n(V.a(V.n(n), T[2], .35)); const z = V.n(V.a(n, D, -V.d(n, D))), x = V.k(V.x(D, z), fl), L = 90 * s
        rel = rig.hand.map(q => V.k(V.a(V.a(V.k(x, q[0]), D, q[1]), z, q[2]), L))
      }
      if (st.rel) { const q = 1 - Math.exp(-dt * (h ? 45 : 9)); rel = rel.map((r, i) => V.m(st.rel[i], r, q)) } st.rel = rel
      const p = rel.map(r => V.a(wr, r)); out.hands[S] = p
      const E1 = V.s(p[5], p[0]), E2 = V.s(p[17], p[0]); N = V.k(V.n(V.x(E1, E2)), fl); put('palm' + S, [E1, E2, V.k(N, (V.l(E1) + V.l(E2)) / 2)], 1, p[0])
      for (const [f, i] of [['2', 5], ['3', 9], ['4', 13], ['5', 17]]) { seg(f + 'p' + S, p[i], p[i + 1], N, fl); seg(f + 'm' + S, p[i + 1], p[i + 2], N, fl); seg(f + 'd' + S, p[i + 2], p[i + 3], N, fl) }
      const tn = V.n(V.a(N, V.n(V.s(p[5], p[17])), .8)); seg('t1' + S, p[1], p[2], tn, fl); seg('t2' + S, p[2], p[3], tn, fl); seg('t3' + S, p[3], p[4], tn, fl)
      seg('hum' + S, sj, ze, T[2], fl); seg('fore' + S, ze, p[0], N, fl); out.joints['el' + S] = [ze[0], ze[1], ze[2]]; out.joints['wr' + S] = p[0]
      const a1 = show(e), a2 = a1 && (h || show(w)) ? 1 : 0; set('hum' + S, a1); set('fore' + S, a2); for (const n of rig.parts) if (n.endsWith(S) && (n.startsWith('palm') || /^[2-5t]/.test(n))) set(n, h ? 1 : a2 * .9)
      const [hp, kn, an, he, toe] = S === 'L' ? [23, 25, 27, 29, 31] : [24, 26, 28, 30, 32], hj = at('pelvis', [S === 'R' ? rig.hipR[0] : -rig.hipR[0], rig.hipR[1], rig.hipR[2]]); void hp; void he
      seg('fem' + S, hj, P[kn], V.k(T[0], 1), 1); seg('tib' + S, P[kn], P[an], V.k(T[0], 1), 1); seg('ft' + S, P[an], P[toe], V.k(T[0], 1), 1)
      const lv = b.hips && P[kn][3] > .5 ? 1 : 0, lw = lv && P[an][3] > .5 ? 1 : 0; set('fem' + S, lv); set('tib' + S, lw); set('ft' + S, lw); out.joints['kn' + S] = P[kn]; out.joints['an' + S] = P[an]
    }
    out.joints.neck = at('torso', [0, 430, -20]); out.joints.chest = at('torso', [0, 270, 40]); out.joints.spine = at('torso', [0, 200, -80]); out.joints.head = at('skull', [0, 560, 0]); out.joints.crown = at('skull', [0, 640, 0]); out.joints.jaw = at('jaw', rig.chin); out.T = T; out.H = Hx; out.s = s; return out
  }
}

// A person made of numbers, for the simulation and for testing. Same data shape as the real tracker.
export function simulate(b, T, asp, wide = .5) {
  const s = .00102, th = T % 26, yaw = Math.sin(T * .45) * .35 + 2 * Math.PI * ss(9, 15.5, th), up = ss(3, 4.2, th) * (1 - ss(7.4, 8.6, th)), wave = ss(18, 19, th) * (1 - ss(22.5, 23.5, th))
  const c = Math.cos(yaw), n = Math.sin(yaw), o = [asp * wide, .185, 0], R = p => [o[0] + s * (p[0] * c + p[2] * n), o[1] + s * p[1], s * (-p[0] * n + p[2] * c)]
  const j = [], set = (i, p) => { j[i] = p }, br = Math.sin(T * 1.6) * 3, L = -1
  set(0, [0, 497, 98]); for (const i of [1, 2, 3]) set(i, [-30, 533, 76]); for (const i of [4, 5, 6]) set(i, [30, 533, 76]); set(7, [-70, 521, 0]); set(8, [70, 521, 0]); set(9, [-24, 462, 80]); set(10, [24, 462, 80]); set(11, [-170, 371 + br, 3]); set(12, [170, 371 + br, 3]); set(23, [-77, -160, 44]); set(24, [77, -160, 44])
  for (const [S, e, w, a, wv] of [[L, 13, 15, up, 0], [1, 14, 16, Math.max(up, wave), wave]]) {
    const sh = [S * 170, 371 + br, 3], an = lerp(-1.32, -.12, a) + Math.sin(T * .9 + S) * .03, el = [sh[0] + S * Math.cos(an) * 290, sh[1] + Math.sin(an) * 290, 3 + 50 * (1 - a) - 30], f = lerp(-1.1, 1.35, a) + wv * Math.sin(T * 7) * .35, wr = [el[0] + S * Math.cos(f) * 255 * lerp(-.25, .55, a), el[1] + Math.sin(f) * 255, el[2] + lerp(110, 60, a)]
    set(e, el); set(w, wr); const d = V.n(V.s(wr, el)); set(w + 2, V.a(V.a(wr, d, 85), [S, 0, 0], a ? 26 : 0)); set(w + 4, V.a(V.a(wr, d, 92), [S, 0, 0], -26)); set(w + 6, V.a(V.a(wr, d, 40), [S, 0, 0], -44))
    const q = S === L ? [25, 27, 29, 31] : [26, 28, 30, 32]; set(q[0], [S * 80, -565, 60]); set(q[1], [S * 82, -965, 20]); set(q[2], [S * 82, -1000, -30]); set(q[3], [S * 95, -1005, 170])
  }
  const P = j.map(p => [...R(p), 1]), W = P.map(p => [(p[0] - o[0]) / s / 1000, (p[1] - o[1]) / s / 1000, p[2] / s / 1000]); b.sim = true; b.sp = s * 1000; b.feedPose(P, W, T); b.jaw = .05 + .05 * Math.sin(T * 2)
}

export async function loadModels() {
  const Mx = await import(/* @vite-ignore */ LIB + '/vision_bundle.mjs'), fs = await Mx.FilesetResolver.forVisionTasks(LIB + '/wasm')
  const mk = async (C, o, m) => { for (const delegate of ['GPU', 'CPU']) try { return await C.createFromOptions(fs, { ...o, runningMode: 'VIDEO', baseOptions: { modelAssetPath: MP + m, delegate } }) } catch (e) { if (delegate === 'CPU') throw e } }
  return {
    pose: await mk(Mx.PoseLandmarker, { numPoses: 1, minPoseDetectionConfidence: .5, minTrackingConfidence: .5 }, 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'),
    face: await mk(Mx.FaceLandmarker, { numFaces: 1, minFaceDetectionConfidence: .5, minFacePresenceConfidence: .5 }, 'face_landmarker/face_landmarker/float16/1/face_landmarker.task'),
    hand: await mk(Mx.HandLandmarker, { numHands: 2, minHandDetectionConfidence: .5 }, 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'),
    seg: await mk(Mx.ImageSegmenter, { outputConfidenceMasks: true, outputCategoryMask: false }, 'image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'),
    obj: await mk(Mx.ObjectDetector, { scoreThreshold: .45, maxResults: 8 }, 'object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite').catch(() => null),
  }
}
