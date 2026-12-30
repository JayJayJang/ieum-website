// Where everything is: positions, twilight, rising and setting, clocks and compass words.
// The heavy lifting is Don Cross's Astronomy Engine, which the page loads as `Astronomy`.

import { LOCALE, KO, get, t as say } from './words.js';

const A = globalThis.Astronomy;
export const RAD = Math.PI / 180, DEG = 180 / Math.PI, HOUR = 3600e3, DAY = 86400e3;
export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- vectors -------------------------------------------------------------------------------
// Horizontal frame: x north, y west, z up. Equatorial frame: J2000, x to RA 0, z to the north pole.
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const angle = (a, b) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b)) * DEG;
export const fromAzAlt = (az, alt) => { const c = Math.cos(alt * RAD); return [c * Math.cos(az * RAD), -c * Math.sin(az * RAD), Math.sin(alt * RAD)]; };
export const toAzAlt = v => [(Math.atan2(-v[1], v[0]) * DEG + 360) % 360, Math.asin(clamp(v[2], -1, 1)) * DEG];
export const fromRaDec = (ra, dec) => { const c = Math.cos(dec * RAD); return [c * Math.cos(ra * RAD), c * Math.sin(ra * RAD), Math.sin(dec * RAD)]; };
export const toRaDec = v => [(Math.atan2(v[1], v[0]) * DEG + 360) % 360, Math.asin(clamp(v[2], -1, 1)) * DEG];
export function slerp(a, b, t) {
  const w = angle(a, b) * RAD; if (w < 1e-7) return b.slice();
  const s = Math.sin(w); if (s < 1e-6) return unit([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t) + 1e-3]);
  const p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s;
  return unit([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]);
}
// 3x3 matrices are flat and column-major, ready for WebGL.
export const apply = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
export const transpose = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const multiply = (a, b) => [0, 3, 6].flatMap(i => apply(a, [b[i], b[i + 1], b[i + 2]]));
const flat = r => [...r.rot[0], ...r.rot[1], ...r.rot[2]];

/** Lift by the bending of light in the air, in degrees, for a true altitude in degrees. */
export function refraction(alt) {
  const h = Math.max(alt, -1); if (alt < -4) return 0;
  return 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD) / 60 * (alt < -1 ? (alt + 4) / 3 : 1);
}
export function lifted(v) { const [az, alt] = toAzAlt(v); return alt > 85 ? v : fromAzAlt(az, alt + refraction(alt)); }
/** The reverse: from where something appears to where it truly is. */
export function dropped(v) { const [az, alt] = toAzAlt(v); if (alt > 85) return v; let t = alt; for (let i = 0; i < 8; i++) t = alt - refraction(t); return fromAzAlt(az, t); }

// ---- one moment ----------------------------------------------------------------------------
export const BODIES = {
  Sun: { r: 695700 }, Moon: { r: 1737.4 }, Mercury: { r: 2439.7 }, Venus: { r: 6051.8 }, Mars: { r: 3396.2 },
  Jupiter: { r: 71492 }, Saturn: { r: 60268 }, Uranus: { r: 25559 }, Neptune: { r: 24764 },
};
export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
export const NAKED = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
const AU = 149597870.7, LIGHT_DAYS = 1 / 173.1446326847;
export const observer = p => new A.Observer(p.lat, p.lon, 0);
const when = ms => A.MakeTime(new Date(ms));

/** J2000 equatorial to horizontal, for a place and time. */
export const frame = (place, ms) => flat(A.Rotation_EQJ_HOR(when(ms), observer(place)));
export const equatorOfDate = (place, ms) => flat(A.Rotation_EQD_HOR(when(ms), observer(place)));
export const eclipticFrame = (place, ms) => multiply(frame(place, ms), flat(A.Rotation_ECL_EQJ()));

export function bodyVector(name, place, ms) {
  const e = A.Equator(name, when(ms), observer(place), false, true);
  return { eq: unit([e.vec.x, e.vec.y, e.vec.z]), au: e.dist };
}
const magCache = new Map();
export function brightness(name, ms) {
  const k = name + Math.round(ms / 1.8e6); let v = magCache.get(k);
  if (!v) { const i = A.Illumination(name, when(ms)); v = { mag: i.mag, lit: i.phase_fraction, tilt: i.ring_tilt }; if (magCache.size > 400) magCache.clear(); magCache.set(k, v); }
  return v;
}

/** The whole solar system as seen from one place at one instant. `hor` is the true direction, `dir` the one you see. */
export function solarSystem(place, ms, m = frame(place, ms)) {
  const out = {};
  for (const name in BODIES) {
    const { eq, au } = bodyVector(name, place, ms), hor = apply(m, eq), dir = lifted(hor), [az, alt] = toAzAlt(dir);
    out[name] = { name, eq, au, hor, dir, az, alt, size: 2 * Math.asin(BODIES[name].r / (au * AU)) * DEG, ...brightness(name, ms) };
  }
  return out;
}

/** Body-fixed axes in J2000: rows are the prime meridian, 90° east and the north pole. */
export function axes(name, ms, au) {
  const s = A.RotationAxis(name, when(ms - au * LIGHT_DAYS * DAY)), a = s.ra * 15 * RAD, d = s.dec * RAD, w = (s.spin % 360) * RAD;
  const p = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)], q = [-Math.sin(a), Math.cos(a), 0], r = cross(p, q);
  const x = q.map((v, i) => v * Math.cos(w) + r[i] * Math.sin(w)), y = q.map((v, i) => -v * Math.sin(w) + r[i] * Math.cos(w));
  return [x, y, p];
}

/** Jupiter's four big moons: apparent J2000 directions, and whether the planet hides them. */
export function galilean(place, ms, jup = bodyVector('Jupiter', place, ms)) {
  const j = A.JupiterMoons(when(ms - jup.au * LIGHT_DAYS * DAY)), at = jup.eq.map(v => v * jup.au), R = BODIES.Jupiter.r / AU;
  return ['io', 'europa', 'ganymede', 'callisto'].map((k, i) => {
    const o = [j[k].x, j[k].y, j[k].z], p = at.map((v, n) => v + o[n]), eq = unit(p);
    const off = Math.hypot(...eq.map((v, n) => v * dot(at, eq) - at[n])), behind = dot(o, jup.eq) > 0;
    return { name: ['Io', 'Europa', 'Ganymede', 'Callisto'][i], eq, hidden: behind && off < R, front: !behind && off < R };
  });
}

// ---- rising, setting and the shape of the night ----------------------------------------------
const search = (fn) => { try { const t = fn(); return t ? t.date.getTime() : null; } catch { return null; } };
export const riseSet = (name, place, dirn, from, days = 1.1) => search(() => A.SearchRiseSet(name, observer(place), dirn, when(from), days));

/** Altitude in degrees of an object (a body name or a J2000 vector) at a time. */
export function altitude(target, place, ms) {
  const m = frame(place, ms), v = typeof target === 'string' ? bodyVector(target, place, ms).eq : target;
  const h = Math.asin(clamp(apply(m, v)[2], -1, 1)) * DEG; return h + refraction(h);
}
export const azAltOf = (target, place, ms) => toAzAlt(lifted(apply(frame(place, ms), typeof target === 'string' ? bodyVector(target, place, ms).eq : target)));

/** Rise, highest point and set around a night. Fixed stars use the sidereal clock directly. */
export function passes(target, place, from, to) {
  const n = 96, step = (to - from) / n, a = [];
  for (let i = 0; i <= n; i++) a.push(altitude(target, place, from + i * step));
  const horizon = target === 'Sun' || target === 'Moon' ? -0.27 : 0, out = { rise: null, set: null, top: null, topAlt: -90, curve: a };
  const cross0 = i => { let lo = from + i * step, hi = lo + step, up = a[i + 1] > a[i]; for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; (altitude(target, place, mid) > horizon) === up ? hi = mid : lo = mid; } return (lo + hi) / 2; };
  for (let i = 0; i < n; i++) {
    if (a[i] <= horizon && a[i + 1] > horizon && out.rise === null) out.rise = cross0(i);
    if (a[i] > horizon && a[i + 1] <= horizon) out.set = cross0(i);
  }
  a.forEach((v, i) => { if (v > out.topAlt) { out.topAlt = v; out.top = from + i * step; } });
  out.edge = out.top === from ? 'start' : out.top === from + n * step ? 'end' : null;
  return out;
}

/** The night around `ms`, or the coming one if the Sun is up. Handles midnight sun and polar night. */
export function nightAt(place, ms) {
  const up = altitude('Sun', place, ms) > -0.55, z = zoned(ms, place.zone);
  let start, end, kind = 'night';
  if (up) { start = riseSet('Sun', place, -1, ms); end = start && riseSet('Sun', place, 1, start); }
  else { end = riseSet('Sun', place, 1, ms); start = end && riseSet('Sun', place, -1, ms - 1.02 * DAY, 1.02); while (start && riseSet('Sun', place, -1, start + 60e3, (ms - start) / DAY)) start = riseSet('Sun', place, -1, start + 60e3); }
  if (!start || !end || end - start > DAY * 1.05) {
    kind = up ? 'midnight-sun' : 'polar-night';
    const d = z.h < 9 ? -1 : 0; start = fromZone(z.y, z.m, z.d + d, up ? 20 : 15, 0, place.zone); end = fromZone(z.y, z.m, z.d + d + 1, up ? 5 : 10, 0, place.zone);
  }
  const from = start - 0.75 * HOUR, to = end + 0.75 * HOUR, n = 180, sun = [];
  for (let i = 0; i <= n; i++) sun.push(altitude('Sun', place, from + (to - from) * i / n));
  const time = i => from + (to - from) * i / n;
  const between = limit => { // the longest stretch with the Sun below `limit`
    let best = null, open = null;
    for (let i = 0; i <= n + 1; i++) {
      const low = i <= n && sun[i] < limit;
      if (low && open === null) open = i ? time(i - 1 + (sun[i - 1] - limit) / (sun[i - 1] - sun[i])) : from;
      if (!low && open !== null) { const shut = i <= n ? time(i - 1 + (limit - sun[i - 1]) / (sun[i] - sun[i - 1])) : to; if (!best || shut - open > best[1] - best[0]) best = [open, shut]; open = null; }
    }
    return best;
  };
  const lowest = Math.min(...sun), astro = between(-18), nautical = between(-12), civil = between(-6);
  let dark = nautical && nautical[1] - nautical[0] > 1.2 * HOUR ? nautical : civil && civil[1] - civil[0] > 1.2 * HOUR ? civil : null;
  if (!dark) { const t = time(sun.indexOf(lowest)); dark = [Math.max(from, t - 1.5 * HOUR), Math.min(to, t + 1.5 * HOUR)]; }
  if (kind === 'night' && lowest > -9.5) kind = 'white-night';
  return { kind, start, end, from, to, sun, lowest, astro, nautical, civil, dark, sunAt: ms => { const x = clamp((ms - from) / (to - from) * n, 0, n - 1e-6), i = x | 0; return lerp(sun[i], sun[i + 1], x - i); } };
}

// ---- things that happen ------------------------------------------------------------------------
export const moonPhase = ms => A.MoonPhase(new Date(ms));
/** The key of the phase in the texts. */
export function phaseName(deg) {
  if (deg < 6 || deg > 354) return 'new'; if (Math.abs(deg - 180) < 7) return 'full';
  if (Math.abs(deg - 90) < 6) return 'first'; if (Math.abs(deg - 270) < 6) return 'last';
  return deg < 90 ? 'waxingCrescent' : deg < 180 ? 'waxingGibbous' : deg < 270 ? 'waningGibbous' : 'waningCrescent';
}
export const nextPhase = (deg, ms) => search(() => A.SearchMoonPhase(deg, new Date(ms), 40));
export const opposition = (name, ms) => search(() => A.SearchRelativeLongitude(name, 0, new Date(ms)));
export const constellationAt = eq => { const [ra, dec] = toRaDec(eq); return A.Constellation(ra / 15, dec); };
export function lunarEclipse(from, to) {
  try { const e = A.SearchLunarEclipse(new Date(from - 4 * HOUR)); const t = e.peak.date.getTime(); return e.kind !== 'penumbral' && t > from && t < to ? { kind: e.kind, peak: t, partial: e.sd_partial * 60e3, total: e.sd_total * 60e3 } : null; } catch { return null; }
}
// The year's dependable meteor showers: peak (month, day), radiant in J2000, meteors an hour at best.
export const SHOWERS = [
  ['Quadrantids', 1, 3, 230, 49, 80, 1], ['Lyrids', 4, 22, 271, 34, 18, 1], ['Eta Aquariids', 5, 6, 338, -1, 50, 2],
  ['Delta Aquariids', 7, 30, 340, -16, 25, 2], ['Perseids', 8, 12, 48, 58, 100, 2], ['Orionids', 10, 21, 95, 16, 20, 2],
  ['Leonids', 11, 17, 152, 22, 15, 1], ['Geminids', 12, 14, 112, 33, 120, 2], ['Ursids', 12, 22, 217, 76, 10, 1],
].map(([name, month, day, ra, dec, rate, width]) => ({ name, month, day, eq: fromRaDec(ra, dec), rate, width }));
export function showers(ms, zone) {
  const z = zoned(ms, zone);
  return SHOWERS.map(s => ({ ...s, days: [-1, 0, 1].map(k => Math.round((Date.UTC(z.y + k, s.month - 1, s.day) - Date.UTC(z.y, z.m - 1, z.d)) / DAY)).sort((a, b) => Math.abs(a) - Math.abs(b))[0] }));
}

// ---- clocks ------------------------------------------------------------------------------------
const formats = new Map();
const format = (zone, opts, locale = LOCALE) => { const k = locale + zone + JSON.stringify(opts); if (!formats.has(k)) formats.set(k, new Intl.DateTimeFormat(locale, { timeZone: zone, ...opts })); return formats.get(k); };
const show = (ms, zone, opts) => format(zone, opts).format(ms).replace(/\u202f/g, '\u00a0');
/** Korean always counts to twelve. English follows the visitor's browser. */
const twelve = KO || (() => { try { return /h1[12]/.test(new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle); } catch { return true; } })();
export function zoned(ms, zone) {
  const p = {}; for (const { type, value } of format(zone, { hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }, 'en-US').formatToParts(ms)) p[type] = +value;
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute };
}
export function fromZone(y, m, d, h, min, zone) {
  const want = Date.UTC(y, m - 1, d, h, min); let t = want;
  for (let i = 0; i < 3; i++) { const z = zoned(t, zone); t += want - Date.UTC(z.y, z.m - 1, z.d, z.h, z.min); }
  return t;
}
export const clock = (ms, zone) => show(ms, zone, twelve ? { hour: 'numeric', minute: '2-digit', hour12: true } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const hourLabel = (ms, zone) => show(ms, zone, twelve ? { hour: 'numeric', hour12: true } : { hour: '2-digit', hourCycle: 'h23' });
export const longDate = (ms, zone) => show(ms, zone, { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (ms, zone, year) => show(ms, zone, { weekday: 'short', day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });
export const dayMonth = (ms, zone) => show(ms, zone, { day: 'numeric', month: 'long' });
export const dayMonthYear = (ms, zone) => show(ms, zone, { day: 'numeric', month: 'long', year: 'numeric' });
export const monthYear = (ms, zone) => show(ms, zone, { month: 'long', year: 'numeric' });

// ---- words ---------------------------------------------------------------------------------------
export const wind = az => get('sides')[Math.round(az / 45) % 8];
const WINDS = get('compass').split(' ');
export const windShort = az => WINDS[Math.round(az / 22.5) % 16];
export const whereWords = ([az, alt]) => say('where.' + (alt > 80 ? 'overhead' : alt < 8 ? 'horizon' : alt < 22 ? 'low' : alt < 35 ? 'third' : alt < 55 ? 'half' : alt < 72 ? 'high' : 'veryHigh'), { side: wind(az) });
/** Which way it is from `b` to `a` for somebody standing upright and facing them, in eighths of a turn: 0 above, 2 to the right, 4 below, 6 to the left. */
export function side(a, b) {
  const [az, alt] = toAzAlt(b), up = [-Math.sin(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD)], right = [-Math.sin(az * RAD), -Math.cos(az * RAD), 0];
  const t = (Math.atan2(dot(a, right), dot(a, up)) * DEG + 360) % 360;
  return Math.round(t / 45) % 8;
}
export const besideWords = (a, b) => get('beside')[side(a, b)], headingWords = (from, to) => get('heading')[side(to, from)];
export const lightTime = au => { const m = au * 499.004784 / 60; return m < 100 ? say('facts.minutes', { n: Math.round(m) }) : say('facts.hours', { n: (m / 60).toFixed(1) }); };
