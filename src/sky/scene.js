// Turns "where, when and what is switched on" into the list of things the renderer draws.

import { RAD, DEG, clamp, lerp, smooth, dot, unit, apply, transpose, multiply, axes, galilean, eclipticFrame, equatorOfDate, angle, bodyVector, toAzAlt } from './sky.js';
import { sunStep, daylight, twilightLimit, skyGlow } from './atmosphere.js';

const A = globalThis.Astronomy, IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TINTS = { Mercury: [255, 236, 214], Venus: [255, 251, 238], Mars: [255, 170, 112], Jupiter: [255, 244, 222], Saturn: [255, 230, 186], Uranus: [200, 238, 246], Neptune: [168, 200, 255] };
export const LOOK = {
  Sun: { kind: 2, level: 1 }, Moon: { kind: 0, level: 1.75, skin: 'moon' }, Mercury: { kind: 0, level: 1.7, skin: 'mercury' }, Venus: { kind: 1, level: 1.25, skin: 'venus' }, Mars: { kind: 0, level: 1.7, skin: 'mars' },
  Jupiter: { kind: 1, level: 1.5, skin: 'jupiter', squash: 0.935 }, Saturn: { kind: 1, level: 1.5, skin: 'saturn', squash: 0.902, rings: true }, Uranus: { kind: 1, level: 1.3, skin: 'uranus' }, Neptune: { kind: 1, level: 1.3, skin: 'neptune' },
};
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/** The faintest star visible to the naked eye here and now. Glows add up as light does, not as magnitudes. */
export function eyeLimit({ solar, day, city }) {
  const glow = loss => Math.pow(10, loss / 2) - 1;
  const sun = day * (6.6 - twilightLimit(solar.Sun.alt)), moon = day * 1.5 * Math.pow(solar.Moon.lit, 1.4) * smooth(-3, 28, solar.Moon.alt);
  return 6.6 - 2 * Math.log10(1 + glow(sun) + glow(moon) + glow(3.3 * city));
}

/** Local axes at a point of the screen: right, up and away, in the horizontal frame. */
export function localAxes(cam, x, y, dir) { return [unit(minus(cam.unproject(x + .5, y), cam.unproject(x - .5, y))), unit(minus(cam.unproject(x, y - .5), cam.unproject(x, y + .5))), dir]; }

/** Radius on screen in CSS pixels. The Moon and Sun are never drawn smaller than you could recognise. */
export function discRadius(cam, b) {
  const r = cam.scaleAt(b.dir) * b.size / 2; return b.name === 'Moon' || b.name === 'Sun' ? Math.max(r, b.name === 'Moon' ? 9 : 8) : r;
}

/** Earth's shadow where the Moon is, in Moon radii seen from here: [right, up, umbra radius] or null. */
function earthShadow(ms, m, frame) {
  if (Math.abs(A.MoonPhase(new Date(ms)) - 180) > 3) return null;
  const t = A.MakeTime(new Date(ms)), s = A.GeoVector('Sun', t, true), q = A.GeoVector('Moon', t, true), S = [s.x, s.y, s.z], M = [q.x, q.y, q.z];
  const axis = times(unit(S), -1), along = dot(M, axis), off = minus(times(axis, along), M), R = 1737.4 / 149597870.7;
  const km = 6371 * 1.01 - along * 149597870.7 * (695700 - 6371) / (Math.hypot(...S) * 149597870.7), v = apply(m, off);
  const r = [dot(v, frame[0]) / R, dot(v, frame[1]) / R, km / 1737.4]; return Math.hypot(r[0], r[1]) < r[2] + 3.2 ? r : null;
}

export function compose(S, cat, cam) {
  const { solar, m, ms, place, fade, day, city, now } = S, { Sun, Moon } = solar, back = transpose(m);
  const ppd = cam.k * RAD, base = eyeLimit(S), gain = clamp(2.2 * Math.log10(ppd / 10.5), -1.35, 6.5), limit = base + (gain < 0 ? gain * (1 - city) : gain); // a wide view leaves out faint stars, but a city sky has none to spare
  const bright = day * daylight(Sun.alt), night = 1 - smooth(-14, -4, Sun.alt) * day, moonUp = smooth(-1.5, 3, Moon.alt), moonLevel = day * .021 * Math.pow(Moon.lit, 1.6) * smooth(-5, 30, Moon.alt) * (1 - smooth(-9, -2, Sun.alt));
  const landOn = fade.land, out = {
    cam, m, sun: Sun.dir, moon: Moon.dir, light: [sunStep(Sun.alt), bright, sunStep(Math.max(Moon.alt, 2)), moonLevel],
    milky: fade.milky * smooth(4.4, 6.5, base) * lerp(1, .2, smooth(13, 62, ppd)), town: city * (1 - .85 * smooth(-10, 0, Sun.alt) * day),
    dim: lerp(1, .24, smooth(40, 420, ppd) * night), disc: [0, 0, 0], moonGlare: moonUp * (.25 + .75 * Moon.lit) * (1 - .9 * smooth(-8, 3, Sun.alt) * day) * lerp(1, .006, smooth(28, 330, ppd)), sunGlare: day * smooth(-1.6, .8, Sun.alt),
    see: [limit, (S.starSize ?? 1) * clamp(.42 + .21 * ppd, .5, 1), S.twinkle * lerp(1, .3, smooth(40, 200, ppd)), now / 1000 % 1000], extinction: .17 * day, hide: landOn > .5 ? 1 : 0, lift: city, planetLimit: limit,
    lines: [], pictures: [], wanderers: [], globes: [], thick: [1.15, 2.1], land: landOn, base, limit, ppd,
  };

  // The ground takes its color from the sky above it.
  const glow = skyGlow(Sun.alt), dusk = [0, 1, 2].map(q => { const c = glow[q] * bright + moonLevel * .7 + [.0114, .0217, .0402][q] * .8 + city * [.089, .07, .062][q] * .75; return Math.pow(1 - Math.exp(-c), 1 / 2.2); }), full = smooth(-6, 12, Sun.alt) * day;
  out.haze = dusk.map(v => v * .92); out.near = dusk.map((v, q) => lerp(v * [.17, .19, .23][q] + .008, [.155, .19, .125][q], full)); out.far = dusk.map((v, q) => lerp(v * [.30, .34, .40][q] + .008, [.27, .33, .20][q], full));
  out.skyline = clamp(city * 1.15, 0, 1); out.windows = smooth(.12, .6, city) * lerp(.35, 1, night);

  // Lines: figures, star patterns and the reference grids.
  const quiet = S.quiet, groups = new Float32Array(448), shapes = new Float32Array(448), seen = smooth(-.5, 1.8, base) * lerp(.3, 1, smooth(1.5, 5.2, base));
  for (const c of cat.constellations) { const g = c.index * 4, hi = S.glow.get(c.id) || 0; groups[g] = fade.lines * lerp(1, .28, quiet) * (1 - (S.bare || 0)) * seen * lerp(1, .22, smooth(60, 260, ppd)) * lerp(.5, 1, smooth(.7, 2.4, ppd)); groups[g + 1] = hi * Math.max(seen, .5); groups[g + 2] = hi > 0 && S.trace.has(c.id) ? S.trace.get(c.id) : 1; }
  for (const a of cat.asterisms) { const g = a.index * 4, hi = S.glow.get(a.id) || 0; shapes[g + 1] = hi * Math.max(seen, .5); shapes[g + 2] = S.trace.get(a.id) ?? 1; }
  const chart = [.53, .74, .78, .50], lit = [.95, .70, .16, .95];
  out.lines.push({ layer: 'figures', groups, tint: chart, hi: [.80, .93, .96, .95] }, { layer: 'shapes', groups: shapes, tint: chart, hi: lit });
  const flat = v => { const g = new Float32Array(448); g[0] = v; g[2] = 1; g[4] = v * 1.7; g[6] = 1; return g; };
  if (fade.azgrid > .01) out.lines.push({ layer: 'grid', from: IDENTITY, groups: flat(fade.azgrid * .55), tint: [.55, .72, .62, .55] });
  if (fade.eqgrid > .01) out.lines.push({ layer: 'grid', from: S.eqd, groups: flat(fade.eqgrid * .55), tint: [.52, .62, .92, .60] });
  if (fade.ecliptic > .01) out.lines.push({ layer: 'circle', from: eclipticFrame(place, ms), groups: flat(fade.ecliptic * .9), tint: [.95, .80, .50, .75] });

  // Old engravings, and photographs of deep-sky objects at their true place and size.
  const ahead = (v, pad) => { const [x, y, z] = cam.project(apply(m, v)); return z > .12 && x > -pad && y > -pad && x < cam.w + pad && y < cam.h + pad; };
  for (const c of cat.constellations) if (c.art) { const a = Math.max(fade.figures * lerp(1, .35, quiet), (S.sketch.get(c.id) || 0)); if (a > .01 && ahead(c.eq, 40 * ppd)) out.pictures.push({ url: c.art.url, fit: c.art.fit, ink: [.60, .79, .86], alpha: a * .34 * smooth(0, 4, base + 1) }); }
  if (fade.deep > .01) for (const d of cat.deep) if (d.corners) {
    const wide = angle(d.corners[0], d.corners[2]) * ppd * .7, a = fade.deep * smooth(26, 150, wide) * smooth(1.5, 5.2, base + gain * .35) * (1 - smooth(2200, 5200, wide) * .6);
    if (a > .01 && ahead(d.eq, wide)) out.pictures.push({ url: `img/deep/${d.img}.webp`, corners: d.corners, ink: [1, 1, 1], alpha: a * (d.type === 'open cluster' ? .75 : 1) });
  }

  // Planets start as points of light and open into globes as you zoom in.
  for (const name in LOOK) {
    const b = solar[name], look = LOOK[name], R = discRadius(cam, b), star = name !== 'Sun' && name !== 'Moon';
    if (star && R < 9) out.wanderers.push({ hor: b.hor, mag: b.mag + 5.5 * smooth(1.6, 9, R), tint: TINTS[name] });
    const [x, y, z] = cam.project(b.dir); if (name === 'Moon' && z > .15) out.disc = [x, y, R - .5]; const reach = R * (look.rings ? 2.4 : 1.1); if (z < .15 || R < 1.4 || x < -reach || y < -reach || x > cam.w + reach || y > cam.h + reach) continue;
    if (out.hide && b.alt < -2) continue;
    const L = localAxes(cam, x, y, b.dir), eq = L.map(v => apply(back, v)), X = axes(name, ms, b.au), toSun = apply(m, unit(minus(times(Sun.eq, Sun.au), times(b.eq, b.au))));
    const shadow = name === 'Moon' ? earthShadow(ms, m, L) : null, air = day * smooth(-7, 3, Sun.alt);
    const low = clamp(1 / (Math.max(b.dir[2], 0) + .06) - 1, 0, 15) / 15 * day, dim = lerp(1, .55, low);
    out.globes.push({ name, x, y, r: R, kind: look.kind, squash: look.squash, rings: look.rings, skin: look.skin && `img/bodies/${look.skin}.webp`, body: eq.flatMap(v => [dot(X[0], v), dot(X[1], v), dot(X[2], v)]), light: name === 'Sun' ? [0, 0, -1] : L.map(v => dot(toSun, v)), level: look.level * dim * (star ? smooth(1.2, 3, R) : name === 'Moon' ? lerp(1.9, 1, smooth(12, 70, R)) * lerp(1, .42, air) : 1), solid: star ? 1 - air : name === 'Moon' ? 0 : 1, shadow: shadow ? [...shadow, 1] : null, warm: low });
  }
  if (ppd > 90 && dot(solar.Jupiter.dir, cam.f) > .9) { out.moons = galilean(place, ms, solar.Jupiter); out.moons.forEach((q, i) => { q.hor = apply(m, q.eq); if (!q.hidden && !q.front) out.wanderers.push({ hor: q.hor, mag: [5, 5.3, 4.6, 5.7][i] - 1.2 * smooth(200, 1500, ppd), tint: [255, 246, 226] }); }); }
  return out;
}

/** Lines of altitude and azimuth (or declination and right ascension), for either grid. */
export function gridSegments() {
  const out = [], at = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  for (let lat = -80; lat <= 80; lat += 10) for (let lon = 0; lon < 360; lon += 5) out.push([at(lon, lat), at(lon + 5, lat), 0, 1, lat === 0 ? 1 : 0]);
  for (let lon = 0; lon < 360; lon += 15) for (let lat = -80; lat < 80; lat += 5) out.push([at(lon, lat), at(lon, lat + 5), 0, 1, 0]);
  return out;
}
export const circleSegments = () => Array.from({ length: 120 }, (_, i) => [[Math.cos(i * 3 * RAD), Math.sin(i * 3 * RAD), 0], [Math.cos((i + 1) * 3 * RAD), Math.sin((i + 1) * 3 * RAD), 0], 0, 1, 0]);
