// The horizon all round you, as heights in degrees for every compass direction: a far ridge,
// a rolling field, a tree line, and the town that stands in its place when the street lights are on.

export const LAND = 4096;
function random(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function horizon(seed = 11) {
  const R = random(seed), out = new Float32Array(LAND * 4), per = LAND / 360;
  const wave = parts => { const p = parts.map(([n, a]) => [n, a, R() * 6.283]); return deg => p.reduce((s, [n, a, o]) => s + a * Math.sin(n * deg * Math.PI / 180 + o), 0); };
  const ridge = wave([[2, .5], [3, .45], [5, .3], [9, .2], [17, .11], [31, .06], [57, .03]]), field = wave([[1, .22], [3, .18], [6, .12], [13, .05]]), thick = wave([[2, .5], [5, .4], [11, .3]]);
  const put = (layer, deg, h) => { const i = ((Math.round(deg * per) % LAND) + LAND) % LAND; if (h > out[i * 4 + layer]) out[i * 4 + layer] = h; };
  for (let i = 0; i < LAND; i++) { const d = i / per; out[i * 4] = Math.max(.15, 1.25 + ridge(d)); out[i * 4 + 1] = Math.max(-.2, .22 + field(d)); out[i * 4 + 2] = out[i * 4 + 1]; out[i * 4 + 3] = out[i * 4 + 1]; }
  const base = d => out[((Math.round(d * per) % LAND + LAND) % LAND) * 4 + 1];
  const stamp = (layer, at, half, shape) => { const b = base(at); for (let x = -half; x <= half; x += 1 / per / 1.5) put(layer, at + x, b + shape(x / half)); };
  // Trees: spruces and rounder broadleaf crowns, in groves with gaps between them.
  for (let d = 0; d < 360; d += .16 + R() * .55) {
    const grove = thick(d); if (grove < -.12 && R() > .05) continue;
    const tall = (.55 + R() * 1.0) * (1 + Math.max(0, grove) * .75);
    if (R() < .62) { const levels = 5 + R() * 5 | 0; stamp(2, d, .16 + tall * .15, x => { const a = 1 - Math.abs(x); return tall * Math.min(1, a * (.86 + .22 * ((a * levels) % 1))) * (a > .93 ? 1.08 : 1); }); }
    else { const a = R() * 6, b = R() * 6; stamp(2, d, .28 + tall * .26, x => tall * .82 * Math.sqrt(Math.max(0, 1 - x * x)) * (1 + .07 * Math.sin(x * 11 + a) + .05 * Math.sin(x * 23 + b))); }
  }
  // A small observatory on its own rise, to the north-northeast.
  stamp(1, 24, 7, x => .55 * (1 + Math.cos(Math.PI * x)) * .5); stamp(1, 24, .62, () => .62); stamp(1, 24, .70, x => .60 + .72 * Math.sqrt(Math.max(0, 1 - x * x))); stamp(1, 25.3, .42, () => .42);
  // A farmhouse and its chimney, southwest.
  stamp(1, 232, .8, x => .42 + .42 * (1 - Math.abs(x))); stamp(1, 232.45, .07, () => .86);
  // The town: blocks, a few towers, one mast.
  for (let d = 0; d < 360;) { const w = .7 + R() * 1.7, core = .5 + .5 * Math.sin((d - 60) * Math.PI / 90), h = 1 + R() * 1.6 + core * R() * 3.2 + (R() < .06 ? 2.2 : 0); for (let x = 0; x < w * .94; x += 1 / per / 1.5) put(3, d + x, h + (R() < .002 ? .7 : 0)); d += w; }
  stamp(3, 141, .9, x => Math.abs(x) < .12 ? 9.5 - Math.abs(x) * 20 : 0); stamp(3, 141, .42, x => 6.6 * (Math.abs(x) < .3 ? 1 : 0) + (Math.abs(x) < .95 ? .3 : 0)); stamp(3, 141, .5, x => 5.3 + .5 * Math.sqrt(Math.max(0, 1 - x * x)));
  return out;
}
