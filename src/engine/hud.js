import { clamp, lerp, ss } from './math.js'
export const LAYERS = ['Camera', 'Hologram', 'X-ray', 'Skeleton', 'Brain', 'Inside the brain']
export const MENU = [{ id: 'identify', n: 'Identify' }, { id: 'hologram', n: 'Hologram', s: 1 }, { id: 'xray', n: 'X-ray', s: 2 }, { id: 'skeleton', n: 'Skeleton', s: 3 }, { id: 'brain', n: 'Brain', s: 4 }, { id: 'vitals', n: 'Vitals' }]
const ink = a => `rgba(226,236,244,${a})`, steel = a => `rgba(158,200,228,${a})`, warm = a => `rgba(255,176,120,${a})`
export class Hud {
  constructor(S, api) { this.c = document.createElement('canvas'); this.g = this.c.getContext('2d'); this.S = S; this.api = api; this.menu = { t: 'Layers' }; this.rail = { t: 'Depth' }; this.vit = { t: 'Pulse' }; this.grabs = new Map(); this.hover = null }
  size(W, H) { this.W = this.c.width = W; this.H = this.c.height = H; const u = this.U = Math.min(H / 720, W / 900); Object.assign(this.menu, { w: 178 * u, h: 334 * u, x: 28 * u }); Object.assign(this.rail, { w: 186 * u, h: 440 * u }); Object.assign(this.vit, { w: 262 * u, h: 150 * u, x: 28 * u }); this.menu.y = (H - this.menu.h) / 2 - 34 * u; this.rail.x = W - this.rail.w - 28 * u; this.rail.y = (H - this.rail.h) / 2 - 34 * u; this.vit.y = H - this.vit.h - 24 * u; if (this.vit.y < this.menu.y + this.menu.h + 8 * u) this.menu.y = Math.max(12 * u, this.vit.y - this.menu.h - 12 * u) }
  get on() { return this.S.mode !== 'attract' && (this.S.scan < 0 || this.S.scan > 4.2) }
  panels() { return [this.menu, this.rail, this.S.vitals ? this.vit : null] }
  font(s, w = 400) { this.g.font = `${w} ${s * this.U}px Sora,system-ui,sans-serif` }
  text(s, x, y, a = 1, al = 'left', c = ink) { this.g.textAlign = al; this.g.fillStyle = c(a); this.g.fillText(s, x, y) }
  btn(i) { const u = this.U, m = this.menu; return { x: m.x + 8 * u, y: m.y + (34 + i * 48.5) * u, w: m.w - 16 * u, h: 44 * u } }
  track() { const u = this.U, r = this.rail; return { x: r.x + 26 * u, y0: r.y + r.h - 26 * u, y1: r.y + 62 * u } }
  isOn(m) { const S = this.S; return m.id === 'identify' ? S.identify : m.id === 'vitals' ? S.vitals : Math.min(4, Math.round(Math.min(S.goal, 4))) === m.s }
  draw(ctx) {
    const { g, S, W, H, U } = this; g.clearRect(0, 0, W, H); g.lineWidth = Math.max(1, U); if (S.mode === 'attract') return; const { b, r, id, T, asp } = ctx; this.asp = asp; this.T = T
    if (S.identify || S.scan >= 0) { if (r) this.tags(id, b); this.boxes(b) }
    if (this.on) { this.drawMenu(); this.drawRail(); if (S.vitals) this.drawVitals(ctx); if (S.identify) this.drawLog(id, T) }
    for (const h of Object.values(b.hands)) this.cursor(h)
    const a = 1 - ss(1.5, 2.2, T - S.logT); if (a > 0 && S.log) { this.shadow(); this.font(21, 300); this.text(S.log, W / 2, H - 78 * U, a, 'center'); g.shadowBlur = 0 }
    if (S.mode === 'live' && !b.present && S.scan < .5) { this.shadow(); this.font(18, 300); this.text('Step into frame so your head and shoulders show', W / 2, H - 108 * U, .95, 'center'); g.shadowBlur = 0 }
  }
  shadow() { this.g.shadowColor = 'rgba(0,4,8,.95)'; this.g.shadowBlur = 7 * this.U }
  px(p) { return [p[0] / this.asp * this.W, (1 - p[1]) * this.H] }
  // brackets close in on the part, then the reading types on beside it
  tags(id, b) {
    const { g, U, W, H } = this, L = Object.values(id.st).filter(s => s.a > .01 && s.p), hx = b.hc ? this.px(b.hc)[0] : W / 2, used = []; L.sort((a, c) => c.p[1] - a.p[1])
    for (const s of L) {
      const [x, y] = this.px(s.p), e = 1 - (1 - s.a) ** 3, half = clamp(s.size * H * .52, 9 * U, H * .16) * lerp(2.1, 1, e), a = e * (s.v > 26 ? 1 : .82), k = half * .34, col = s.v > 26 ? warm : steel
      g.strokeStyle = col(a * .95); g.lineWidth = 1.3 * U; g.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + i * half, y + j * (half - k)); g.lineTo(x + i * half, y + j * half); g.lineTo(x + i * (half - k), y + j * half) } g.stroke()
      const sd = x >= hx ? 1 : -1; let tx = x + sd * (half + 26 * U), ty = y - half * .3; const lo = this.on ? this.menu.x + this.menu.w + 10 * U : 8, hi = this.on ? this.rail.x - 10 * U : W - 8; this.font(15, 600); const w = Math.max(g.measureText(s.name).width, 70 * U); let dir = sd; if (sd > 0 && tx + w > hi && tx < hi + 40 * U) { tx = x - half - 26 * U; dir = -1 } else if (sd < 0 && tx - w < lo && tx > lo - 40 * U) { tx = x + half + 26 * U; dir = 1 }
      for (const q of used) if (q.d === dir && Math.abs(q.x - tx) < w + 30 * U && Math.abs(q.y - ty) < 36 * U) ty = q.y + 37 * U; ty = Math.min(ty, H - 24 * U); used.push({ x: tx, y: ty, d: dir })
      g.strokeStyle = col(a * .6); g.beginPath(); g.moveTo(x + dir * half, y - half * .3); g.lineTo(lerp(x + dir * half, tx - dir * 5 * U, e), lerp(y - half * .3, ty, e)); g.stroke(); g.lineWidth = U
      const n = Math.floor(clamp((s.age - .12) / .32) * s.name.length); this.shadow(); g.shadowBlur = 10 * U; this.text(s.name.slice(0, n), tx, ty + 1 * U, a, dir > 0 ? 'left' : 'right'); if (s.text && s.age > .35) { this.font(13); this.text(s.text, tx, ty + 17 * U, a * .92, dir > 0 ? 'left' : 'right', col) } g.shadowBlur = 0
    }
  }
  boxes(b) { const { g, U } = this; for (const o of b.objects) { const a = clamp(o.a), [x0, y0] = this.px([o.x, o.y + o.h]), w = o.w / this.asp * this.W, h = o.h * this.H; if (o.main) continue; g.strokeStyle = steel(.8 * a); g.setLineDash([5 * U, 5 * U]); g.strokeRect(x0, y0, w, h); g.setLineDash([]); this.shadow(); this.font(14, 600); this.text(o.name, x0 + 6 * U, y0 + 18 * U, a); this.font(12.5); this.text(`${Math.round(o.score * 100)}% sure`, x0 + 6 * U, y0 + 34 * U, a * .85, 'left', steel); g.shadowBlur = 0 } }
  head(p) { const { g, U } = this; this.font(13); this.text(p.t, p.x + 14 * U, p.y + 22 * U, .7, 'left', steel); g.fillStyle = steel(p.drag ? 1 : .5); for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) g.fillRect(p.x + p.w - (32 - i * 4.4) * U, p.y + (14 + j * 5) * U, 1.8 * U, 1.8 * U) }
  drawMenu() {
    const { g, U } = this; this.head(this.menu); MENU.forEach((m, i) => { const q = this.btn(i), on = this.isOn(m), hv = this.hover === m.id; m.g = lerp(m.g ?? 0, on ? 1 : hv ? .45 : 0, .22)
      if (m.g > .01) { const l = g.createLinearGradient(q.x, 0, q.x + q.w, 0); l.addColorStop(0, steel(.42 * m.g)); l.addColorStop(1, steel(.05 * m.g)); g.fillStyle = l; g.fillRect(q.x, q.y, q.w, q.h) } g.fillStyle = on ? ink(1) : steel(.35 + .5 * m.g); g.fillRect(q.x, q.y + q.h * (.5 - .5 * m.g) + (1 - m.g) * -4 * U, 2 * U, Math.max(8 * U, q.h * m.g))
      this.font(16.5, on ? 600 : 400); this.text(m.n, q.x + 14 * U, q.y + 28 * U, on || hv ? 1 : .8) })
  }
  drawRail() {
    const { g, U, S } = this, t = this.track(), y = s => lerp(t.y0, t.y1, s / 5.4); this.head(this.rail); this.font(13); this.text(S.s > 4.05 ? `${Math.round(clamp((S.s - 4) / 1.4) * 157)} mm into the brain` : 'Scroll up to go deeper', this.rail.x + 14 * U, this.rail.y + 42 * U, .85)
    for (let i = 0; i <= 54; i++) { const m = i % 10 === 0, d = Math.abs(i / 10 - S.s), n = Math.exp(-d * d * 14); g.strokeStyle = m ? ink(.75) : steel(.25 + .65 * n); g.beginPath(); g.moveTo(t.x, y(i / 10)); g.lineTo(t.x + (m ? 13 : 5 + 9 * n) * U, y(i / 10)); g.stroke(); if (m && LAYERS[i / 10]) { const on = Math.round(Math.min(S.s, 5)) === i / 10; this.font(14.5, on ? 600 : 400); this.text(LAYERS[i / 10], t.x + 23 * U, y(i / 10) + 5 * U, on ? 1 : .55) } }
    const Y = y(S.s); g.fillStyle = ink(1); g.fillRect(t.x - 12 * U, Y - 1.1 * U, 28 * U, 2.2 * U); g.beginPath(); g.arc(t.x - 12 * U, Y, 3.6 * U, 0, 7); g.fill()
  }
  drawVitals({ pulse: v, b }) {
    const { g, U, S } = this, x = this.vit.x + 14 * U, y = this.vit.y; this.head(this.vit); if (S.mode !== 'live') { this.font(14); this.text('Needs a camera', x, y + 62 * U, .85); return }
    if (v.ok) { this.font(38, 300); const n = String(Math.round(v.bpm)); this.text(n, x, y + 68 * U); const w = g.measureText(n).width; this.font(12.5); this.text('beats a minute, estimated', x + w + 8 * U, y + 68 * U, .8, 'left', steel) } else { this.font(14); this.text(!b.face ? 'Face the camera' : v.n < 8 ? `Reading, ${Math.ceil(8 - v.n)} s left` : 'Weak signal. Hold still, add light', x, y + 62 * U, .9) }
    const q = v.wave; if (q?.length > 8) { g.strokeStyle = ink(.9); g.lineWidth = 1.5 * U; g.beginPath(); q.forEach((k, i) => g[i ? 'lineTo' : 'moveTo'](x + i / (q.length - 1) * (this.vit.w - 28 * U), y + 100 * U - k * 13 * U)); g.stroke(); g.lineWidth = U } this.font(12); this.text(`Blinks ${b.blinks}. From skin colour, not medical`, x, y + 137 * U, .75, 'left', steel)
  }
  drawLog(id, T) { const { U, W, H, g } = this; this.shadow(); id.log.forEach((l, i) => { const a = (1 - ss(6, 8, T - l.t)) * (1 - i * .24); if (a <= 0) return; this.font(i ? 13.5 : 16, i ? 400 : 600); const n = Math.floor(clamp((T - l.t) / .35) * l.text.length); this.text(l.text.slice(0, n), W - 30 * U, H - (30 + i * 22 + (i ? 4 : 0)) * U, a, 'right', i ? steel : ink) }); g.shadowBlur = 0 }
  cursor(h) { const { g, U } = this, [x, y] = this.px(h.cur), r = lerp(8, 20, clamp((h.pd - .24) / .6)) * U; this.shadow(); g.lineWidth = 1.8 * U; g.strokeStyle = h.pinch ? warm(1) : ink(.95); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.fillStyle = h.pinch ? warm(1) : ink(.95); g.beginPath(); g.arc(x, y, (h.pinch ? 4 : 1.8) * U, 0, 7); g.fill(); g.shadowBlur = 0; g.lineWidth = U }
  // pointers: mouse and pinches share one path
  inside(p, r, m = 0) { return p.x > r.x - m && p.x < r.x + r.w + m && p.y > r.y - m && p.y < r.y + r.h + m }
  hit(p, m = 0) { if (!this.on) return null; const U = this.U; for (let i = 0; i < MENU.length; i++) if (this.inside(p, this.btn(i), 1.5 * U)) return { k: 'btn', id: MENU[i].id }; for (const q of [this.vit, this.rail, this.menu]) { if (q === this.vit && !this.S.vitals) continue; if (this.inside(p, { x: q.x, y: q.y, w: q.w, h: 34 * U }, m)) return { k: 'drag', q } } if (this.inside(p, { x: this.rail.x, y: this.rail.y + 34 * U, w: this.rail.w, h: this.rail.h - 34 * U }, m)) return { k: 'rail' }; if (this.S.vitals && this.inside(p, this.vit)) return { k: 'drag', q: this.vit }; return null }
  setRail(p) { const t = this.track(); let s = clamp((t.y0 - p.y) / (t.y0 - t.y1)) * 5.4; for (let k = 0; k <= 4; k++) if (Math.abs(s - k) < .1) s = k; this.api.dial(s) }
  down(id, p, m = 0) { const h = this.hit(p, m); if (!h) return; if (h.k === 'btn') return this.api.act(h.id); if (h.k === 'drag') { h.dx = p.x - h.q.x; h.dy = p.y - h.q.y; h.q.drag = true } else this.setRail(p); this.grabs.set(id, h) }
  move(id, p) { const h = this.grabs.get(id); if (!h) return; if (h.k === 'drag') { h.q.x = clamp(p.x - h.dx, 4, this.W - h.q.w - 4); h.q.y = clamp(p.y - h.dy, 4, this.H - h.q.h - 4) } else this.setRail(p) }
  up(id) { const h = this.grabs.get(id); if (h?.q) h.q.drag = false; this.grabs.delete(id) }
  pointers(b, asp, mouse) { this.asp = asp; this.hover = null; const see = p => { const h = this.hit(p); if (h?.k === 'btn') this.hover = h.id }; if (mouse) see(mouse); for (const s of 'LR') { const h = b.hands[s], id = 'h' + s; if (!h) { this.up(id); continue } const [x, y] = this.px(h.cur), p = { x, y }; see(p); if (h.pinch && !h.was) this.down(id, p, 16 * this.U); else if (h.pinch) this.move(id, p); else this.up(id) } }
}
