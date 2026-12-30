// The color of the sky, from physics: sunlight scattered by air (Rayleigh), haze (Mie) and
// filtered by ozone, marched along each line of sight, with a cheap second bounce.
// It is worked out once at start-up as a small 3D table: view altitude x azimuth from the Sun x Sun altitude.

import { RAD, clamp } from './sky.js';

export const SUN_STEPS = [-20, -18, -16, -14, -12, -10, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 4, 6, 9, 13, 20, 30, 45, 65, 90];
export const N_ALT = 26, N_AZ = 18, N_SUN = SUN_STEPS.length;

const GROUND = 6360, TOP = 6460, EYE = GROUND + 0.4;                         // km
const RAY = [5.802e-3, 13.558e-3, 33.1e-3], MIE = 3.996e-3, MIE_LOSS = 8.4e-3, OZONE = [0.65e-3, 1.881e-3, 0.085e-3]; // per km
const densities = h => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
const phaseRay = c => 3 / (16 * Math.PI) * (1 + c * c);
const phaseMie = c => { const g = 0.78, k = 3 / (8 * Math.PI) * (1 - g * g) / (2 + g * g); return k * (1 + c * c) / Math.pow(1 + g * g - 2 * g * c, 1.5); };
const toShell = (r, mu, R) => { const d = r * r * (mu * mu - 1) + R * R; return d < 0 ? -1 : -r * mu + Math.sqrt(d); };
const hitsGround = (r, mu) => mu < 0 && r * r * (mu * mu - 1) + GROUND * GROUND >= 0;

// Sunlight that survives the trip down to height r with the Sun at zenith cosine mu.
const TH = 32, TM = 96, sunlight = new Float32Array(TH * TM * 3);
function buildSunlight() {
  for (let i = 0; i < TH; i++) for (let j = 0; j < TM; j++) {
    const r = GROUND + 100 * (i / (TH - 1)) ** 2 + 0.01, mu = muOf(j), o = (i * TM + j) * 3;
    if (hitsGround(r, mu)) continue;
    const len = toShell(r, mu, TOP), n = 32; let a = 0, b = 0, c = 0;
    for (let k = 0; k < n; k++) { const t0 = (k / n) ** 2 * len, t1 = ((k + 1) / n) ** 2 * len, t = (t0 + t1) / 2, h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - GROUND, d = densities(h); a += d[0] * (t1 - t0); b += d[1] * (t1 - t0); c += d[2] * (t1 - t0); }
    for (let q = 0; q < 3; q++) sunlight[o + q] = Math.exp(-(RAY[q] * a + MIE_LOSS * b + OZONE[q] * c));
  }
}
const muOf = j => { const x = j / (TM - 1) * 2 - 1; return Math.sign(x) * x * x * 0.9 + x * 0.1; };       // finer near the horizon
const jOf = mu => { const s = Math.sign(mu), m = Math.abs(mu); const x = (-0.1 + Math.sqrt(0.01 + 3.6 * m)) / 1.8; return (s * x + 1) / 2 * (TM - 1); };
function sunAt(r, mu, out) {
  const y = Math.sqrt(clamp((r - GROUND) / 100, 0, 1)) * (TH - 1), x = clamp(jOf(clamp(mu, -1, 1)), 0, TM - 1.001), i = Math.min(y | 0, TH - 2), j = x | 0, u = y - i, v = x - j;
  for (let q = 0; q < 3; q++) { const o = (i * TM + j) * 3 + q; out[q] = (sunlight[o] * (1 - v) + sunlight[o + 3] * v) * (1 - u) + (sunlight[o + TM * 3] * (1 - v) + sunlight[o + TM * 3 + 3] * v) * u; }
}

// The second bounce: average light arriving at a height from all around, tabulated by height and Sun.
const BH = 10, BM = 24, bounce = new Float32Array(BH * BM * 3);
function buildBounce() {
  const L = [0, 0, 0], dirs = [];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) { const z = -0.9 + i * 0.45, a = (j + 0.5) / 8 * Math.PI * 2, s = Math.sqrt(1 - z * z); dirs.push([s * Math.cos(a), s * Math.sin(a), z]); }
  for (let i = 0; i < BH; i++) for (let j = 0; j < BM; j++) {
    const r = GROUND + 60 * (i / (BH - 1)) ** 2 + 0.2, mu = -0.45 + 1.45 * j / (BM - 1), sx = Math.sqrt(1 - mu * mu), sum = [0, 0, 0], share = [0, 0, 0];
    for (const d of dirs) {
      const len = hitsGround(r, d[2]) ? -r * d[2] - Math.sqrt(Math.max(0, r * r * (d[2] * d[2] - 1) + GROUND * GROUND)) : toShell(r, d[2], TOP), n = 10; const T = [1, 1, 1];
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) ** 2 * len, t1 = ((k + 1) / n) ** 2 * len, dt = t1 - t0, t = (t0 + t1) / 2;
        const p = [d[0] * t, d[1] * t, r + d[2] * t], rr = Math.hypot(...p), de = densities(rr - GROUND), m = (p[0] * sx + p[2] * mu) / rr; sunAt(rr, m, L);
        for (let q = 0; q < 3; q++) { const sc = RAY[q] * de[0] + MIE * de[1], ex = RAY[q] * de[0] + MIE_LOSS * de[1] + OZONE[q] * de[2], s = (1 - Math.exp(-ex * dt)) / Math.max(ex, 1e-9) * T[q] * sc; sum[q] += s * L[q] / (4 * Math.PI); share[q] += s; T[q] *= Math.exp(-ex * dt); }
      }
    }
    for (let q = 0; q < 3; q++) bounce[(i * BM + j) * 3 + q] = sum[q] / dirs.length / (1 - Math.min(0.9, share[q] / dirs.length));
  }
}
function bounceAt(r, mu, out) {
  const y = Math.sqrt(clamp((r - GROUND) / 60, 0, 1)) * (BH - 1), x = clamp((mu + 0.45) / 1.45, 0, 1) * (BM - 1), i = Math.min(y | 0, BH - 2), j = Math.min(x | 0, BM - 2), u = y - i, v = x - j;
  for (let q = 0; q < 3; q++) { const o = (i * BM + j) * 3 + q; out[q] = (bounce[o] * (1 - v) + bounce[o + 3] * v) * (1 - u) + (bounce[o + BM * 3] * (1 - v) + bounce[o + BM * 3 + 3] * v) * u; }
}

// Three wavelengths leave dusk grayer than the eye sees it, so deepen the color and cool it as the Sun goes down.
function grade(c, sunAlt) {
  const low = 1 - clamp((sunAlt - 2) / 14, 0, 1), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; if (y <= 0) return;
  const deep = 1.12 + 0.42 * low, cool = [1 - 0.38 * low, 1 + 0.01 * low, 1 + 0.32 * low];
  for (let q = 0; q < 3; q++) c[q] = y * Math.pow(c[q] / y, deep) * cool[q];
  const blue = clamp((c[2] - c[0]) / (c[2] + c[0]) * 1.6, 0, 1) * low; c[0] *= 1 - 0.36 * blue; c[1] *= 1 + 0.16 * blue;   // three samples of the spectrum turn blue dusk violet
}

let table = null;
/** RGBA floats, N_ALT x N_AZ x N_SUN. Each Sun step is scaled to a mean brightness of 1; the page sets the exposure. */
export function skyTable() {
  if (table) return table;
  buildSunlight(); buildBounce();
  const data = new Float32Array(N_ALT * N_AZ * N_SUN * 4), S = [0, 0, 0], B = [0, 0, 0];
  for (let s = 0; s < N_SUN; s++) {
    const sa = SUN_STEPS[s] * RAD, sun = [Math.cos(sa), 0, Math.sin(sa)]; let total = 0, weight = 0;
    for (let j = 0; j < N_AZ; j++) for (let i = 0; i < N_ALT; i++) {
      const alt = Math.max(0.0015, Math.PI / 2 * (i / (N_ALT - 1)) ** 2), az = Math.PI * (j / (N_AZ - 1)) ** 1.6;
      const d = [Math.cos(alt) * Math.cos(az), Math.cos(alt) * Math.sin(az), Math.sin(alt)], c = d[0] * sun[0] + d[2] * sun[2], pr = phaseRay(c), pm = phaseMie(c);
      const len = toShell(EYE, d[2], TOP), n = 24, T = [1, 1, 1], out = [0, 0, 0];
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) ** 2 * len, t1 = ((k + 1) / n) ** 2 * len, dt = t1 - t0, t = (t0 + t1) / 2;
        const p = [d[0] * t, d[1] * t, EYE + d[2] * t], r = Math.hypot(...p), de = densities(r - GROUND), mu = (p[0] * sun[0] + p[2] * sun[2]) / r;
        sunAt(r, mu, S); bounceAt(r, mu, B);
        for (let q = 0; q < 3; q++) {
          const ray = RAY[q] * de[0], mie = MIE * de[1], ex = ray + MIE_LOSS * de[1] + OZONE[q] * de[2], keep = Math.exp(-ex * dt);
          out[q] += (S[q] * (ray * pr + mie * pm) + B[q] * (ray + mie)) * (1 - keep) / Math.max(ex, 1e-9) * T[q]; T[q] *= keep;
        }
      }
      grade(out, SUN_STEPS[s]);
      const o = ((s * N_AZ + j) * N_ALT + i) * 4; data[o] = out[0]; data[o + 1] = out[1]; data[o + 2] = out[2]; data[o + 3] = 1;
      const w = Math.cos(alt) * (i + 0.5); total += (0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2]) * w; weight += w;
    }
    const k = weight / Math.max(total, 1e-20);
    for (let i = s * N_AZ * N_ALT * 4, e = i + N_AZ * N_ALT * 4; i < e; i += 4) { data[i] *= k; data[i + 1] *= k; data[i + 2] *= k; }
  }
  return table = data;
}

/** Light at one height in the sky (0 horizon, N_ALT - 1 overhead), averaged all round. Just above the horizon it is what distant hills fade into. */
export function skyGlow(sunAlt, row = 5) {
  const T = skyTable(), x = clamp(sunStep(sunAlt) * N_SUN - 0.5, 0, N_SUN - 1.001), s = x | 0, v = x - s, out = [0, 0, 0];
  for (let j = 0; j < N_AZ; j++) for (let q = 0; q < 3; q++) { const o = (j * N_ALT + row) * 4 + q, f = N_AZ * N_ALT * 4; out[q] += (T[s * f + o] * (1 - v) + T[(s + 1) * f + o] * v) / N_AZ; }
  return out;
}

/** Position of a Sun (or Moon) altitude along the table's third axis, 0 to 1. */
export function sunStep(alt) {
  const a = clamp(alt, -20, 90); let i = 0; while (i < N_SUN - 2 && SUN_STEPS[i + 1] < a) i++;
  return (i + (a - SUN_STEPS[i]) / (SUN_STEPS[i + 1] - SUN_STEPS[i]) + 0.5) / N_SUN;
}
const curve = pts => x => { let i = 0; while (i < pts.length - 2 && pts[i + 1][0] < x) i++; const [a, p] = pts[i], [b, q] = pts[i + 1]; return p + (q - p) * clamp((x - a) / (b - a), 0, 1); };
/** How bright the sky is drawn for a Sun altitude: the eye adapts, so this is far flatter than nature. */
export const daylight = curve([[-19, 0], [-17, 0.0016], [-15, 0.006], [-12, 0.02], [-9, 0.055], [-6, 0.13], [-3, 0.27], [0, 0.42], [6, 0.6], [20, 0.72], [90, 0.8]]);
/** Faintest star you can make out for a Sun altitude, on a clear moonless night away from town. */
export const twilightLimit = curve([[-18, 6.6], [-15, 6.0], [-12, 4.9], [-9, 3.3], [-6, 1.4], [-3, -0.6], [0, -2.4], [5, -4.2]]);
