import { clamp, lerp, ss } from './math.js'
import * as G from './shaders.js'
import { Body, makeRig, simulate, loadModels } from './track.js'
import { Identify } from './identify.js'
import { Hud, LAYERS, MENU } from './hud.js'
import { sound } from './sound.js'

const WORDS = [[['hologram'], 'hologram'], [['x ray', 'xray', 'x rays'], 'xray'], [['skeleton', 'bones'], 'skeleton'], [['brain'], 'brain'], [['identify', 'who am i', 'labels'], 'identify'], [['vitals', 'pulse', 'heart rate'], 'vitals'], [['deeper', 'go deeper'], 'deeper'], [['camera', 'surface', 'go back', 'reset'], 'surface'], [['scan', 'scan me', 'scan again'], 'scan']]

export function createEngine(view, video, { onStatus = () => {}, onRecord = () => {} } = {}) {
  const gl = view.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  if (!gl) throw Object.assign(new Error('no webgl2'), { name: 'NoWebGL' })
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('EXT_float_blend')
  const CFG = { max: 1280, frac: 1 }, S = { mode: 'attract', s: 2, goal: 2, from: 2, to: 2, sweep: 2, sweeping: false, scan: -1, identify: true, vitals: false, log: '', logT: -9 }
  let W, H, asp, T = 0, R = {}, rig, bones, brain, meta, disposed = false, raf, manual = false, last = performance.now(), ema = 16
  const RTS = [], body = new Body(), cam = document.createElement('canvas'), cg = cam.getContext('2d')

  /* gl helpers */
  const prog = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h) } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = [gl.getUniformLocation(p, a.name), a.type, a.size] } return { p, u } }
  const P = { x: prog(G.VS_PT, G.FS_X), z: prog(G.VS_PT, G.FS_Z), l: prog(G.VS_PT, G.FS_L), h: prog(G.VS_H, G.FS_H), d: prog(G.VS_D, G.FS_D), main: prog(G.VS, G.FS_MAIN), blur: prog(G.VS, G.FS_BLUR), out: prog(G.VS, G.FS_OUT) }
  const EMPTY = gl.createVertexArray(), tex = (min = gl.LINEAR) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); return t }
  const target = (w, h, depth) => { w = Math.max(4, w | 0); h = Math.max(4, h | 0); const t = tex(), f = gl.createFramebuffer(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); let rb; if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb) } const r = { t, f, w, h, rb }; RTS.push(r); clear(r); return r }
  const clear = r => { gl.bindFramebuffer(gl.FRAMEBUFFER, r.f); gl.viewport(0, 0, r.w, r.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | (r.rb ? gl.DEPTH_BUFFER_BIT : 0)) }
  const setU = (pr, o) => { for (const k in o) { const u = pr.u[k]; if (!u) continue; const [l, t] = u, v = o[k]; if (t === gl.FLOAT) typeof v === 'number' ? gl.uniform1f(l, v) : gl.uniform1fv(l, v); else if (t === gl.INT) gl.uniform1i(l, v); else if (t === gl.INT_VEC2) gl.uniform2iv(l, v); else gl[t === gl.FLOAT_VEC2 ? 'uniform2fv' : t === gl.FLOAT_VEC3 ? 'uniform3fv' : 'uniform4fv'](l, v) } }
  const bindT = (pr, o) => { let i = 0; for (const k in o) { if (!pr.u[k]) continue; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, o[k]); gl.uniform1i(pr.u[k][0], i++) } gl.activeTexture(gl.TEXTURE0) }
  const pass = (pr, dst, tx, un) => { gl.useProgram(pr.p); gl.bindVertexArray(EMPTY); gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H); bindT(pr, tx); setU(pr, { uT: T % 600, uAsp: asp, ...un }); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  const tV = tex(gl.LINEAR_MIPMAP_LINEAR), tK = tex(gl.LINEAR_MIPMAP_LINEAR), tH = tex(); for (const t of [tV, tK]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.generateMipmap(gl.TEXTURE_2D) }

  /* controls */
  const note = t => { S.log = t; S.logT = T }
  const layerOf = s => Math.min(5, Math.round(s))
  function jump(s) { if (Math.abs(s - S.goal) < .01) return; S.from = S.s; S.goal = S.to = S.s = s; S.sweep = 1.04; S.sweeping = true; sound.sweep() }
  function dial(s) { s = clamp(s, 0, 5.4); S.sweeping = false; S.sweep = 2; const a = layerOf(S.s); S.s = S.goal = S.from = S.to = s; const b = layerOf(s); if (a !== b) { sound.tick(); note(LAYERS[b]); if (b === 5) sound.say('core') } }
  function act(id) { const m = MENU.find(q => q.id === id); sound.click(); if (id === 'identify') { S.identify = !S.identify; if (S.identify) sound.say('identify') } else if (id === 'vitals') { S.vitals = !S.vitals; pulse.told = false; if (S.vitals && S.mode === 'live') sound.say('pulse', true) } else if (hud.isOn(m)) { jump(0); note('Camera'); sound.say('surface', true) } else { jump(m.s); note(m.n); sound.say(id, true) } }
  function scan() { S.scan = 0; S.identify = true; jump(0); body.form = 0; note('Scanning'); sound.scan(); sound.say(S.mode === 'live' ? 'hello' : 'demo', true) }
  const hud = new Hud(S, { act, dial })
  const ident = new Identify(k => { if (['away', 'front', 'wave'].includes(k)) sound.say(k) })
  function command(a) { if (!hud.on) return; const m = MENU.find(q => q.id === a); if (a === 'scan') scan(); else if (a === 'surface') { jump(0); note('Camera'); sound.say('surface') } else if (a === 'deeper') { const n = Math.min(5, Math.floor(S.s + 1.01)); n === 5 ? (dial(4.8)) : (jump(n), note(LAYERS[n])) } else if (m && !hud.isOn(m)) act(a) }

  function resize(w, h) {
    const k = Math.min(1, CFG.max / Math.max(w, h)); W = Math.round(w * k / 2) * 2; H = Math.round(h * k / 2) * 2; asp = body.asp = W / H; view.width = W; view.height = H; cam.width = W; cam.height = H; while (RTS.length) { const r = RTS.pop(); gl.deleteTexture(r.t); gl.deleteFramebuffer(r.f); r.rb && gl.deleteRenderbuffer(r.rb) }
    const q = d => [W / d, H / d]; R = { x: target(W, H), l: target(W, H, true), b: target(W, H, true), c: target(W, H, true), h: target(W, H), d: target(...q(2)), scene: target(W, H), a1: target(...q(4)), a2: target(...q(4)), b1: target(...q(14)), b2: target(...q(14)) }; hud.size(W, H)
  }

  /* data */
  const inflate = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); const b = new Uint8Array(await r.arrayBuffer()); return b[0] === 31 && b[1] === 139 ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : b }
  const cloud = d => { const va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, true, 16, 6); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.BYTE, true, 16, 8); gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 2, gl.UNSIGNED_BYTE, 16, 11); gl.bindVertexArray(EMPTY); return { va, n: d.length / 16 } }
  const ready = Promise.all([fetch('assets/rig.json').then(r => r.json()), inflate('assets/bones.bin'), inflate('assets/brain.bin')]).then(([m, a, b]) => { if (disposed) return; meta = m; body.rig = m; rig = makeRig(m); bones = cloud(a); brain = cloud(b) })

  /* pulse from skin colour (green-channel photoplethysmography) */
  const pulse = { buf: [], bpm: 0, ok: false, n: 0, wave: null, t: 0, run: 0, ph: 0 }, fc = document.createElement('canvas'), fg = fc.getContext('2d', { willReadFrequently: true }); fc.width = 24; fc.height = 10
  function readPulse() {
    const f = body.face, B = pulse.buf; if (!f || T - body.faceT > .1) { B.length = 0; Object.assign(pulse, { n: 0, bpm: 0, ok: false, wave: null, run: 0 }); return }
    const q = p => [p[0] / asp * W, (1 - p[1]) * H], a = q(f[109]), b = q(f[338]), c = q(f[108]), w = Math.abs(b[0] - a[0]), h = Math.abs(c[1] - a[1]); if (w < 8 || h < 3) return
    fg.drawImage(cam, Math.min(a[0], b[0]), Math.min(a[1], b[1]) + h * .15, w, h * .8, 0, 0, 24, 10); const d = fg.getImageData(0, 0, 24, 10).data; let r = 0, g = 0, l = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; l += d[i + 2] } B.push([T, g / (r + g + l + 1)]); while (T - B[0][0] > 12) B.shift(); pulse.n = T - B[0][0]; if (T - pulse.t > .5 && pulse.n > 4) { pulse.t = T; pulseCalc() }
  }
  function pulseCalc() {
    const B = pulse.buf, fs = 20, N = Math.floor(pulse.n * fs), t0 = B[0][0], y = []; for (let i = 0, j = 0; i < N; i++) { const t = t0 + i / fs; while (j < B.length - 2 && B[j + 1][0] < t) j++; const a = B[j], b = B[j + 1]; y.push(lerp(a[1], b[1], clamp((t - a[0]) / ((b[0] - a[0]) || 1)))) }
    const mean = (v, i, w) => { let s = 0, n = 0; for (let k = Math.max(0, i - w); k <= Math.min(N - 1, i + w); k++) { s += v[k]; n++ } return s / n }, q = y.map((v, i) => v - mean(y, i, 10)); let best = 0, bp = 0, tot = 0, c = 0
    for (let m = 48; m <= 150; m++) { const o = m / 60 * Math.PI * 2 / fs; let a = 0, b = 0; for (let i = 0; i < N; i++) { const h = .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1)); a += q[i] * h * Math.cos(o * i); b += q[i] * h * Math.sin(o * i) } const p = a * a + b * b; tot += p; c++; if (p > best) { best = p; bp = m } }
    const r = best / (tot / c + 1e-12), was = pulse.ok; pulse.bpm = pulse.bpm ? lerp(pulse.bpm, bp, .25) : bp; pulse.run = pulse.n >= 8 && r > 6 && Math.abs(pulse.bpm - bp) < 6 ? pulse.run + 1 : 0; pulse.ok = pulse.run >= 3; const z = q.map((_, i) => mean(q, i, 2)).slice(-100), m = Math.max(...z.map(Math.abs), 1e-6); pulse.wave = z.map(v => v / m); if (pulse.ok && !was && S.vitals && !pulse.told) { pulse.told = true; sound.say('pulseok') }
  }

  /* per-frame vision */
  let M, lastV = -1, fn = 0, stamp = 0, lost = false, mbuf
  function readMask(m) { const w = m.width, h = m.height, d = m.getAsFloat32Array(); if (mbuf?.length !== w * h) mbuf = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; mbuf[i] = mbuf[i] * .35 + d[y * w + w - 1 - x] * 165.75 } gl.bindTexture(gl.TEXTURE_2D, tK); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, mbuf); gl.generateMipmap(gl.TEXTURE_2D) }
  function readObjects(r) {
    const vw = video.videoWidth, vh = video.videoHeight, L = r.detections.map(d => { const b = d.boundingBox, c = d.categories[0]; return { raw: c.categoryName, score: c.score, w: b.width / vw * asp, h: b.height / vh, x: (1 - (b.originX + b.width) / vw) * asp, y: 1 - (b.originY + b.height) / vh } }), c = body.hc; let main = null; if (c) for (const o of L) if (o.raw === 'person' && c[0] > o.x && c[0] < o.x + o.w && (!main || o.w * o.h > main.w * main.h)) main = o
    const out = []; for (const o of L) { const old = body.objects.find(q => q.raw === o.raw && Math.hypot(q.x - o.x, q.y - o.y) < .35); o.main = o === main; o.name = o.raw === 'person' ? 'Another person' : o.raw[0].toUpperCase() + o.raw.slice(1); o.seen = (old?.seen ?? 0) + 1; o.a = old?.a ?? 0; if (old) for (const k of ['x', 'y', 'w', 'h']) o[k] = lerp(old[k], o[k], .6); if (o.raw !== 'person' || o.main || o.seen > 2) out.push(o); if (o.raw === 'person' && !o.main && main && o.seen === 4 && ident.say('second', 'Another person in view', T, 20)) sound.say('second'); if (o.raw !== 'person' && o.seen === 3) ident.say('o' + o.raw, `${o.name} spotted`, T, 15) } body.objects = out; for (const o of out) o.a = Math.min(1, o.a + .5)
  }
  function see(now) {
    if (video.readyState < 2 || video.currentTime === lastV) return false; lastV = video.currentTime; fn++; stamp = Math.max(stamp + 1, now); cg.setTransform(-1, 0, 0, 1, W, 0); cg.drawImage(video, 0, 0, W, H)
    const p = M.pose.detectForVideo(video, stamp); if (p.landmarks[0]) body.readPose(p.landmarks[0], p.worldLandmarks[0], asp, T); body.readFace(M.face.detectForVideo(video, stamp).faceLandmarks[0], asp, T); body.readHands(M.hand.detectForVideo(video, stamp).landmarks, asp, T)
    if (fn % 2 || ema < 20) M.seg.segmentForVideo(video, stamp, r => readMask(r.confidenceMasks[r.confidenceMasks.length - 1])); if (M.obj && fn % 12 === 5) readObjects(M.obj.detectForVideo(video, stamp)); if (S.vitals) readPulse()
    gl.bindTexture(gl.TEXTURE_2D, tV); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cam); gl.generateMipmap(gl.TEXTURE_2D); return true
  }

  /* render */
  const scanLine = () => { const t = S.scan; if (t < 0) return { y: 0, a: 0 }; return { y: t < 2.3 ? lerp(1.03, -.03, ss(.3, 2.3, t)) : lerp(-.03, 1.03, ss(2.4, 4.1, t)), a: ss(.1, .4, t) * (1 - ss(4, 4.4, t)) } }
  function render(r) {
    const live = S.mode === 'live', d0 = Math.min(S.from, 5), d1 = Math.min(S.to, 5), need = i => [d0, d1].some(d => d > i - 1 && d < i + 1), ln = scanLine(), ps = Math.max(1.15, H / 720 * 1.35), mm = r ? body.mm * H : 1
    for (const k of ['x', 'l', 'b', 'c', 'h', 'd']) clear(R[k])
    if (r && bones) {
      const n = Math.floor(bones.n * CFG.frac), sw = S.sweeping ? 1 : 0, com = { uM: r.M, uVis: r.vis, uAsp: asp, uT: T % 600, uForm: body.form, uUnit: [700, 1.6], uSweep: S.sweep, uDir: 1, uBand: 0, uBias: 0, uCut: 999, uBrain: 0 }
      const pts = (pr, c, k, rt, un, blend, depth) => { gl.useProgram(pr.p); gl.bindVertexArray(c.va); gl.bindFramebuffer(gl.FRAMEBUFFER, rt.f); gl.viewport(0, 0, rt.w, rt.h); setU(pr, { ...com, ...un }); if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE) } if (depth) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(depth === 1); gl.colorMask(depth !== 1, depth !== 1, depth !== 1, depth !== 1) } gl.drawArrays(gl.POINTS, 0, k); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(true, true, true, true) }
      const area = mm * mm / (ps * ps), band = i => { const a = Math.round(d0) >= i - .5, b = Math.round(d1) >= i - .5; return sw && a !== b ? { uBand: 1, uDir: b ? 1 : -1 } : {} }
      if (need(2) || need(4) || need(5) || !live || ln.a > 0) pts(P.x, bones, n, R.x, { uSize: ps, uE: .165 * area / CFG.frac }, true)
      if (need(3)) { const q = Math.max(1.5, mm * 2.1 / Math.sqrt(CFG.frac)); pts(P.z, bones, n, R.l, { uSize: q * 1.7, uBias: 0 }, false, 1); pts(P.l, bones, n, R.l, { uSize: ps * 2.3, uE: .5 * area / CFG.frac, uBias: .0035 + mm / H * 1.6, ...band(3) }, true, 2) }
      if (need(4)) { pts(P.z, brain, brain.n, R.b, { uSize: Math.max(1.6, mm * 3.4), uBrain: 1 }, false, 1); pts(P.l, brain, brain.n, R.b, { uSize: ps * 2, uE: .55 * area, uBrain: 1, uBias: .0035 + mm / H * 1.8, ...band(4) }, true, 2) }
      if (need(5)) { const cut = lerp(88, -70, clamp((S.s - 4) / 1.4)); pts(P.z, brain, brain.n, R.c, { uSize: Math.max(1.6, mm * 3.4), uBrain: 1, uCut: cut }, false, 1); pts(P.l, brain, brain.n, R.c, { uSize: ps * 2, uE: .55 * area, uBrain: 1, uCut: cut, uBias: .0035 + mm / H * 2.2 }, true, 2) }
    }
    if (live) { const st = 2, gw = Math.floor(W / st), gh = Math.floor(H / st), pr = P.h, e = [1.05, 1, .55, .5, .4, .4][Math.round(d1)]; gl.useProgram(pr.p); gl.bindVertexArray(EMPTY); gl.bindFramebuffer(gl.FRAMEBUFFER, R.h.f); gl.viewport(0, 0, W, H); bindT(pr, { uV: tV, uK: tK }); setU(pr, { uG: [gw, gh], uAsp: asp, uT: T % 600, uSize: 2.35, uForm: Math.max(body.form, .0), uE: e, uSweep: S.sweep, uDir: 1, uBand: 0 }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, gw * gh); gl.disable(gl.BLEND) }
    gl.useProgram(P.d.p); gl.bindVertexArray(EMPTY); gl.bindFramebuffer(gl.FRAMEBUFFER, R.d.f); gl.viewport(0, 0, R.d.w, R.d.h); setU(P.d, { uT: T % 600, uAsp: asp, uSize: 1.7 * H / 720, uE: live && d1 < .5 ? .03 : .10 }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, 420); gl.disable(gl.BLEND)
    const beat = pulse.ok ? Math.exp(-(pulse.ph % 1) * 6) : 0
    pass(P.main, R.scene, { uV: tV, uK: tK, uX: R.x.t, uL: R.l.t, uB: R.b.t, uBl: R.c.t, uH: R.h.t, uD: R.d.t }, { uLive: live ? 1 : 0, uD0: d0, uD1: d1, uSweep: S.sweep, uLine: ln.y, uLineOn: ln.a, uPulse: beat })
    pass(P.blur, R.a1, { uX: R.scene.t }, { uD: [1.3 / R.a1.w, 0] }); pass(P.blur, R.a2, { uX: R.a1.t }, { uD: [0, 1.3 / R.a1.h] }); pass(P.blur, R.b1, { uX: R.a2.t }, { uD: [1.4 / R.b1.w, 0] }); pass(P.blur, R.b2, { uX: R.b1.t }, { uD: [0, 1.4 / R.b1.h] })
    hud.draw({ b: body, r, id: ident, T, asp, pulse }); gl.bindTexture(gl.TEXTURE_2D, tH); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hud.c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    const pn = new Float32Array(12); if (hud.on) hud.panels().forEach((p, i) => p && pn.set([p.x / H, 1 - (p.y + p.h) / H, p.w / H, p.h / H], i * 4)); pass(P.out, null, { uX: R.scene.t, uB1: R.a2.t, uB2: R.b2.t, uH: tH }, { uP: pn, uRad: 3 * hud.U / H })
  }

  let mouse = null
  function tick(dt, now) {
    T += dt; body.T = T; const live = S.mode === 'live'
    if (live) see(now); else if (meta) simulate(body, T, asp, S.mode === 'attract' && innerWidth > 760 ? .70 : .5)
    body.step(dt, T); const r = rig && body.P ? rig(body, dt) : null; if (pulse.ok) pulse.ph += dt * pulse.bpm / 60
    if (S.mode === 'attract') { const c = [2, 3, 4, 2], q = T / 4, i = Math.floor(q) % 4, f = ss(.74, 1, q % 1); S.s = S.from = S.to = S.goal = lerp(c[i], c[(i + 1) % 4], f) }
    else { ident.run(body, r, dt, T, live); hud.pointers(body, asp, mouse); if (live) { if (!body.present && T - body.poseT > 1.2 && !lost && S.scan < 0) { lost = true; sound.say('lost') } else if (body.present && lost && body.form > .3) { lost = false; sound.say('found') } } }
    if (S.scan >= 0) { const b = S.scan; if (!(live && !body.present && b < .4)) S.scan += dt; if (b < 4.2 && S.scan >= 4.2) { sound.done(); note('Locked on'); sound.say('locked', true) } if (S.scan > 5) S.scan = -1 }
    if (S.sweeping) { S.sweep -= dt * 1.05; if (S.sweep < -.05) { S.sweeping = false; S.sweep = 2; S.from = S.to } }
    render(r); api.rigOut = r
  }
  function loop(now) { raf = requestAnimationFrame(loop); if (manual) return; const raw = now - last; last = now; ema = lerp(ema, Math.min(raw, 120), .04); tick(clamp(raw / 1000, .001, .05), now); if (T > 6 && ema > 27 && CFG.frac > .35) { CFG.frac = Math.max(.35, CFG.frac - .15); ema = 18 } }

  /* input, voice, recording */
  const mp = e => { const r = view.getBoundingClientRect(), s = Math.min(r.width / W, r.height / H); return { x: (e.clientX - (r.width - W * s) / 2) / s, y: (e.clientY - (r.height - H * s) / 2) / s } }, off = [], on = (el, e, f, o) => { el.addEventListener(e, f, o); off.push(() => el.removeEventListener(e, f, o)) }
  on(view, 'pointerdown', e => { view.setPointerCapture(e.pointerId); hud.down('m', mp(e)) }); on(view, 'pointermove', e => { mouse = mp(e); hud.move('m', mouse) }); on(view, 'pointerup', () => hud.up('m')); on(view, 'pointercancel', () => hud.up('m')); on(view, 'pointerleave', () => { mouse = null })
  on(view, 'wheel', e => { if (!hud.on) return; e.preventDefault(); dial(S.s - e.deltaY * .0022) }, { passive: false })
  on(window, 'keydown', e => { if (S.mode === 'attract' || e.ctrlKey || e.metaKey) return; if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); dial(S.s + (e.key === 'ArrowUp' ? .05 : -.05)); return } if (e.repeat) return; if (e.key >= '1' && e.key <= '6') act(MENU[e.key - 1].id); else if (e.key === '0') jump(0); else if (e.key.toLowerCase() === 's') scan(); else if (e.key.toLowerCase() === 'r') record() })
  const fired = new Map()
  function hear(text, key) { if (sound.talking) return; text = ' ' + text.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ') + ' '; let b = null; for (const [ws, a] of WORDS) for (const w of ws) { const p = text.lastIndexOf(' ' + w + ' '); if (p >= 0 && (!b || p > b.p)) b = { p, a } } if (!b) return; const f = fired.get(key); if (f !== undefined && b.p <= f) return; fired.set(key, b.p); if (fired.size > 40) fired.delete(fired.keys().next().value); command(b.a) }
  let SR, mic, MR
  function listen() { const C = window.SpeechRecognition || window.webkitSpeechRecognition; if (!C || SR) return; SR = new C(); SR.continuous = SR.interimResults = true; SR.lang = 'en-US'; let n = 0, ok = true; SR.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) hear(e.results[i][0].transcript, n + ':' + i) }; SR.onerror = e => { if (e.error === 'network' || e.error.includes('not-allowed')) { ok = false; note(navigator.brave ? 'Voice commands are off. Brave blocks them, use Chrome or Edge' : 'Voice commands are unavailable. Hands still work') } }; SR.onend = () => { n++; if (ok && !disposed) setTimeout(() => { try { SR.start() } catch { /* already running */ } }, 250) }; try { SR.start() } catch { /* already running */ } }
  function record() { if (MR) return MR.stop(); if (!window.MediaRecorder) return note('This browser cannot record'); sound.init(); const st = view.captureStream(30), AC = sound.ac, mx = AC.createMediaStreamDestination(); sound.out.connect(mx); let ms; if (mic) { ms = AC.createMediaStreamSource(mic); ms.connect(mx) } mx.stream.getAudioTracks().forEach(t => st.addTrack(t)); const type = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)), ch = []; MR = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 16e6 }); MR.ondataavailable = e => e.data.size && ch.push(e.data); MR.onstop = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(ch, { type })); a.download = 'sixfold.' + (type.includes('mp4') ? 'mp4' : 'webm'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4); sound.out.disconnect(mx); ms?.disconnect(); MR = null; onRecord(false) }; MR.start(500); onRecord(true) }
  async function start(kind) {
    sound.init(); if (kind === 'demo') { onStatus('Loading the skeleton'); await ready; S.mode = 'demo'; body.sim = true; scan(); return }
    if (!navigator.mediaDevices) throw Object.assign(new Error('insecure'), { name: 'Insecure' }); onStatus('Waiting for camera permission'); const vc = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 }, facingMode: 'user' }; let st; try { st = await navigator.mediaDevices.getUserMedia({ video: vc, audio: { echoCancellation: true } }) } catch { st = await navigator.mediaDevices.getUserMedia({ video: vc }) }
    try { onStatus('Loading body tracking, about 45 MB the first time'); if (st.getAudioTracks().length) mic = new MediaStream(st.getAudioTracks()); video.srcObject = new MediaStream(st.getVideoTracks()); await video.play();[, M] = await Promise.all([ready, loadModels()]) } catch (e) { st.getTracks().forEach(t => t.stop()); mic = null; throw e }
    resize(video.videoWidth, video.videoHeight); Object.assign(body, { sim: false, P: null, poseT: -9, faceT: -9, q: null, hq: null, hc: null, form: 0 }); S.mode = 'live'; scan(); listen()
  }
  const api = { ready, start, scan, record, mute: m => sound.mute(m), dispose() { disposed = true; cancelAnimationFrame(raf); off.forEach(f => f()); SR?.abort?.() }, S, CFG, body, hud, ident, pulse, pulseCalc, act, jump, dial, hear, resize, sound, set manual(v) { manual = v }, get T() { return T }, step(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) tick(dt, performance.now()) } }
  resize(1280, 720); raf = requestAnimationFrame(loop); window.__sx = api; return api
}
