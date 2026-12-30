// The view: which way you face, how wide, and the maths between sky and screen.

import { RAD, DEG, clamp, dot, fromAzAlt, toAzAlt, angle, slerp, lerp } from './sky.js';

export const MIN_FOV = 0.004, MAX_FOV = 230;

export class Camera {
  az = 180; alt = 35; fov = 80;                 // degrees; fov spans the shorter side of the free area
  w = 800; h = 600; dpr = 1;                    // CSS pixels
  free = { x: 0, y: 0, w: 800, h: 600 };        // the part of the screen no panel covers
  update() {
    this.alt = clamp(this.alt, -89, 90); this.az = ((this.az % 360) + 360) % 360; this.fov = clamp(this.fov, MIN_FOV, MAX_FOV);
    const a = this.az * RAD, e = this.alt * RAD, f = fromAzAlt(this.az, this.alt);
    const r = [-Math.sin(a), -Math.cos(a), 0], u = [-Math.sin(e) * Math.cos(a), Math.sin(e) * Math.sin(a), Math.cos(e)];
    this.f = f; this.r = r; this.u = u;
    this.view = [r[0], u[0], f[0], r[1], u[1], f[1], r[2], u[2], f[2]]; this.back = [...r, ...u, ...f];
    this.k = Math.min(this.free.w, this.free.h) / (4 * Math.tan(this.fov * RAD / 4));
    this.cx = this.free.x + this.free.w / 2; this.cy = this.free.y + this.free.h / 2;
  }
  /** Direction (horizontal frame) to CSS pixels: [x, y, depth]. Depth below about 0.1 means behind you. */
  project(d) { const z = 1 + dot(d, this.f), s = 2 / Math.max(z, 1e-6) * this.k; return [this.cx + dot(d, this.r) * s, this.cy - dot(d, this.u) * s, z]; }
  unproject(x, y) {
    const a = (x - this.cx) / this.k, b = (this.cy - y) / this.k, q = a * a + b * b, n = 4 + q, X = 4 * a / n, Y = 4 * b / n, Z = (4 - q) / n;
    return [0, 1, 2].map(i => this.r[i] * X + this.u[i] * Y + this.f[i] * Z);
  }
  /** Pixels per degree at a direction. */
  scaleAt(d) { return this.k * 2 / Math.max(1 + dot(d, this.f), 0.05) * RAD; }
  /** Turn so that direction `d` lands on the screen point: this is what makes dragging feel like holding the sky. */
  hold(d, x, y) {
    const a = (x - this.cx) / this.k, b = (this.cy - y) / this.k, q = a * a + b * b, n = 4 + q, X = 4 * a / n, Y = 4 * b / n, Z = (4 - q) / n;
    const m = Math.hypot(Y, Z), t = Math.atan2(Z, Y), c = Math.acos(clamp(d[2] / (m || 1), -1, 1));
    const wrap = v => Math.atan2(Math.sin(v), Math.cos(v)) * DEG, one = wrap(t - c), two = wrap(t + c), now = this.alt;
    const ok = a => a > -89.01 && a < 90.01, best = ok(one) !== ok(two) ? (ok(one) ? one : two) : Math.abs(one - now) < Math.abs(two - now) ? one : two; this.alt = clamp(best, -89, 90);
    const e = this.alt * RAD, fwd = Z * Math.cos(e) - Y * Math.sin(e), [az] = toAzAlt(d); // horizontal part: `fwd` ahead, X to the right
    this.az = az - Math.atan2(X, fwd) * DEG; this.update();
  }
  get facing() { return this.f; }
}

/** The smoothest way to pan and zoom at once (van Wijk and Nuij, 2003): pull back, cross over, settle in. Returns [share of the way, width]. */
function glide(w0, w1, away, rho = 1.15) {
  if (away < 1e-7) return { length: Math.abs(Math.log(w1 / w0)) / rho, at: t => [t, w0 * Math.pow(w1 / w0, t)] };
  const r2 = rho * rho, r4 = r2 * r2, b0 = (w1 * w1 - w0 * w0 + r4 * away * away) / (2 * w0 * r2 * away), b1 = (w1 * w1 - w0 * w0 - r4 * away * away) / (2 * w1 * r2 * away);
  const a0 = -Math.asinh(b0), length = (-Math.asinh(b1) - a0) / rho;
  return { length, at: t => { const s = rho * t * length + a0; return [clamp(w0 / (r2 * away) * (Math.cosh(a0) * Math.tanh(s) - Math.sinh(a0)), 0, 1), w0 * Math.cosh(a0) / Math.cosh(s)]; } };
}
const apart = (a, b) => angle(fromAzAlt(a.az, a.alt), fromAzAlt(b.az, b.alt));
/** How long a flight between two views should take, in seconds. */
export const flightTime = (a, b) => clamp(.9 + glide(a.fov, b.fov, apart(a, b)).length * .82, 1.4, 5.6);

/** A flight from one view to another. `to` is a function, because the sky keeps turning on the way. */
export function flight(from, to) {
  const a = { az: from.az, alt: from.alt, fov: from.fov }, start = fromAzAlt(a.az, a.alt);
  return t => {
    const b = to(); if (t >= 1) return b; const s = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, [u, w] = glide(a.fov, b.fov, apart(a, b)).at(s), cap = Math.max(a.fov, b.fov, 112), fov = Math.min(w, cap);
    // Near the zenith a great circle would spin the compass, so blend the angles there instead.
    if (a.alt > 72 || b.alt > 72) { const turn = ((b.az - a.az + 540) % 360) - 180; return { az: a.az + turn * u, alt: lerp(a.alt, b.alt, u), fov }; }
    const [az, alt] = toAzAlt(slerp(start, fromAzAlt(b.az, b.alt), u)); return { az, alt, fov };
  };
}
