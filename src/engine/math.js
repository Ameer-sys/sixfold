export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t
export const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x) }
export const V = {
  s: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], a: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  k: (a, k) => [a[0] * k, a[1] * k, a[2] * k], d: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  x: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  l: a => Math.hypot(a[0], a[1], a[2]), n: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, m: (a, b, t = .5) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
}
// rotation given by its axes (right, up, forward) <-> quaternion, for shortest-path smoothing
export function quat([x, y, z]) {
  const [a, b, c] = [x[0], y[1], z[2]], t = a + b + c
  let q
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4] }
  else if (a > b && a > c) { const s = Math.sqrt(1 + a - b - c) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s] }
  else if (b > c) { const s = Math.sqrt(1 + b - a - c) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s] }
  else { const s = Math.sqrt(1 + c - a - b) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s] }
  return q
}
export function axes([x, y, z, w]) {
  return [[1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]]
}
export function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d))
  let u = 1 - t, v = t * s
  if (d < .9995) { const o = Math.acos(d), n = Math.sin(o); u = Math.sin((1 - t) * o) / n; v = Math.sin(t * o) / n * s }
  const q = a.map((k, i) => k * u + b[i] * v), l = Math.hypot(...q); return q.map(k => k / l)
}
export const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])))
export const basis = (right, up) => { const x = V.n(right), y = V.n(V.a(up, x, -V.d(up, x))); return [x, y, V.x(x, y)] }
// One Euro filter: steady when still, quick when moving
export class Euro {
  constructor(min = 1.3, beta = 9, zmin = .9, zbeta = 3) { Object.assign(this, { min, beta, zmin, zbeta }); this.t = -9 }
  run(p, t) {
    const dt = t - this.t; this.t = t
    if (!this.x || dt > .4 || this.x.length !== p.length) { this.x = p.map(q => [...q]); this.v = p.map(() => [0, 0, 0]); return this.x }
    const al = c => 1 / (1 + 1 / (2 * Math.PI * c * Math.max(dt, 1e-3))), ad = al(1.5)
    for (let i = 0; i < p.length; i++) {
      const x = this.x[i], v = this.v[i], q = p[i]
      for (let j = 0; j < 3; j++) v[j] = lerp(v[j], (q[j] - x[j]) / Math.max(dt, 1e-3), ad)
      const a = al(this.min + this.beta * Math.hypot(v[0], v[1])), az = al(this.zmin + this.zbeta * Math.abs(v[2]))
      x[0] = lerp(x[0], q[0], a); x[1] = lerp(x[1], q[1], a); x[2] = lerp(x[2], q[2], az); if (q.length > 3) x[3] = lerp(x[3], q[3], .35)
    }
    return this.x
  }
  speed(i) { return this.v ? Math.hypot(this.v[i][0], this.v[i][1]) : 0 }
}
