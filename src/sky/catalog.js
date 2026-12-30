// Loads the star, constellation, deep-sky and place tables, and answers searches over them. The .txt tables are the .csv files in assets/sky/data.

import { fromRaDec, angle, slerp, clamp, PLANETS, dot, unit } from './sky.js';
import { KO, NAMES, asset, t } from './words.js';

const text = async url => { const r = await fetch(asset(url)); if (!r.ok) throw new Error(`${url} (${r.status})`); return r.text(); };
const json = async url => JSON.parse(await text(url));
const rows = s => s.trim().split('\n').slice(1).map(l => l.includes('"') ? [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]) : l.split(','));
// For searching: small letters without accents, and Hangul as the keys typed for it, so that half a syllable already finds its word (목서 finds 목성).
const KEYS = { ㄲ: 'ㄱㄱ', ㄸ: 'ㄷㄷ', ㅃ: 'ㅂㅂ', ㅆ: 'ㅅㅅ', ㅉ: 'ㅈㅈ', ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ', ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const FIRST = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], MIDDLE = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], LAST = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const LETTERS = { ł: 'l', ø: 'o', æ: 'ae', đ: 'd', ı: 'i', ß: 'ss', œ: 'oe', þ: 'th', ð: 'd' };
const typed = c => { const k = c.charCodeAt(0) - 0xac00; return [FIRST[k / 588 | 0], MIDDLE[(k % 588) / 28 | 0], LAST[k % 28]].map(x => KEYS[x] || x).join(''); };
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f’'`´]/g, '').normalize('NFC').toLowerCase().replace(/[łøæđıßœþð]/g, c => LETTERS[c]).replace(/[가-힣]/g, typed).replace(/[ㄲ-ㅆㅉㅘ-ㅢㄳ-ㅄ]/g, c => KEYS[c] || c);
const GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', ο: 'omicron', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', υ: 'upsilon', φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega' };
const spelled = d => { const g = GREEK[d[0]]; return g ? g[0].toUpperCase() + g.slice(1) : d; };

export async function loadCatalog(step = () => {}) {
  let done = 0; const files = ['data/stars.txt', 'data/constellations.json', 'data/deepsky.json', 'data/places.txt', 'data/zones.json'];
  const [starRows, figures, deepRows, placeRows, zones] = await Promise.all(files.map(async (f, i) => { const v = await (i === 1 || i === 2 || i === 4 ? json(f) : text(f)); step(++done / files.length); return v; }));
  const constellations = figures.constellations.map((c, i) => ({ ...c, en: c.name, ...NAMES.constellations[c.id], kind: 'constellation', index: i, eq: fromRaDec(...c.at) }));
  const byId = new Map(constellations.map(c => [c.id, c]));
  const stars = rows(starRows).map(([hip, ra, dec, mag, bv, con, ly, spectrum, designation, name], i) => ({ kind: 'star', index: i, hip: +hip, eq: fromRaDec(+ra, +dec), mag: +mag, bv: +bv, con, ly: +ly || 0, spectrum, designation, en: name, name: KO && name ? NAMES.stars[name] : name }));
  const byHip = new Map(stars.map(s => [s.hip, s]));
  for (const s of stars) {
    const con = byId.get(s.con), latin = d => `${d} ${con?.gen || s.con}`;
    s.formal = s.designation ? (KO ? `${con?.name || s.con} ${s.designation}` : latin(s.designation)) : s.hip ? `HIP ${s.hip}` : t('kinds.aStarIn', { con: con?.name || s.con });
    s.keys = s.designation ? [latin(s.designation), latin(spelled(s.designation))] : []; s.title = s.name || s.formal;
  }
  const deep = deepRows.map(d => { const words = NAMES.objects[d.id] || {}, name = words.name || d.id; return { ...d, kind: 'deep', en: d.name || d.id, name, title: name, note: words.note, also: words.also, typeName: NAMES.types[d.type], eq: fromRaDec(d.ra, d.dec), corners: d.corners?.map(c => fromRaDec(...c)) }; });
  const places = rows(placeRows).map(([name, region, lat, lon, zone, ko]) => ({ name, region: KO ? NAMES.regions[region] || region : region, lat: +lat, lon: +lon, zone, ko, keys: [name, `${name} ${region}`] }));

  // Constellation lines stop short of their stars, and each group remembers how far along it a piece lies,
  // so that a figure can be drawn on stroke by stroke.
  const strokes = list => {
    const out = [];
    list.forEach((c, g) => {
      const pieces = c.lines.flatMap(l => l.slice(1).map((h, i) => [byHip.get(l[i]), byHip.get(h)])).filter(([a, b]) => a && b), total = pieces.reduce((s, [a, b]) => s + angle(a.eq, b.eq), 0); let run = 0;
      for (const [a, b] of pieces) { const w = angle(a.eq, b.eq), cut = Math.min(.55, w * .16) / w; out.push([slerp(a.eq, b.eq, cut), slerp(a.eq, b.eq, 1 - cut), run / total, (run + w) / total, g]); run += w; }
      c.pairs = pieces.map(([a, b]) => [a.eq, b.eq]); c.stars = [...new Set(c.lines.flat())].map(h => byHip.get(h)).filter(Boolean); c.span = Math.max(4, ...c.stars.map(s => angle(s.eq, c.eq || (c.eq = unit(c.stars.reduce((q, t) => q.map((v, i) => v + t.eq[i]), [0, 0, 0]))))));
    });
    return out;
  };
  const asterisms = figures.asterisms.map((a, i) => ({ ...a, en: a.name, ...NAMES.asterisms[a.id], kind: 'asterism', index: i }));
  const lines = strokes(constellations), shapes = strokes(asterisms);

  // Where each old engraving sits: three pinned stars fix the picture to the sky.
  for (const c of constellations) if (c.art) {
    const [w, h] = c.art.size, P = c.art.pins.map(([x, y, hip]) => ({ x: x / w, y: y / h, v: byHip.get(hip)?.eq })); if (P.some(p => !p.v)) { c.art = null; continue; }
    const [a, b, d] = P, det = a.x * (b.y - d.y) - a.y * (b.x - d.x) + (b.x * d.y - d.x * b.y);
    const inv = [[(b.y - d.y) / det, (d.x - b.x) / det, (b.x * d.y - d.x * b.y) / det], [(d.y - a.y) / det, (a.x - d.x) / det, (d.x * a.y - a.x * d.y) / det], [(a.y - b.y) / det, (b.x - a.x) / det, (a.x * b.y - b.x * a.y) / det]];
    const at = (r, c2) => a.v[r] * inv[0][c2] + b.v[r] * inv[1][c2] + d.v[r] * inv[2][c2];
    c.art = { url: `img/figures/${c.art.file}.webp`, fit: [0, 1, 2].flatMap(c2 => [0, 1, 2].map(r => at(r, c2))) };
  }

  const index = [];
  const add = (item, sub, names, weight) => index.push({ item, label: item.title || item.name, sub, keys: names.filter(Boolean).map(plain), weight });
  for (const p of ['Moon', 'Sun', ...PLANETS]) { const w = NAMES.bodies[p]; add({ kind: 'body', name: p, title: w.name }, w.kind, [w.name, p, w.also], 0); }
  for (const c of constellations) add(c, t('kinds.constellation', { means: c.means }), [c.name, c.en, c.means, c.gen, c.also], 1);
  for (const a of asterisms) add(a, t('kinds.asterism'), [a.name, a.en, a.also], 1.4);
  for (const d of deep) add(d, d.name !== d.id ? t('kinds.deep', { id: d.id, type: d.typeName }) : d.typeName, [d.name, d.en, d.id, d.id.replace(/^M(\d)/, 'Messier $1'), d.id.replace(/(\D)(\d)/, '$1 $2'), d.also], 1.2 + (d.img ? 0 : .3));
  for (const s of stars) if (s.name || (s.designation && s.mag < 4.6)) add(s, s.name && s.designation ? t('kinds.starIs', { formal: s.formal }) : t('kinds.star'), [s.name, s.en, s.formal, ...s.keys, NAMES.starNotes[s.hip]?.also], 1.5 + clamp(s.mag, -1, 6) * .25);

  const find = (query, limit = 8) => {
    const q = plain(query.trim()); if (!q) return [];
    return index.map(e => { let best = 99; for (const k of e.keys) { const at = k.indexOf(q); if (at < 0) continue; best = Math.min(best, k === q ? 0 : at === 0 ? 1 : k[at - 1] === ' ' ? 2 : q.length > 2 ? 5 : 99); } return best < 99 ? { ...e, score: best * 3 + e.weight } : null; }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, limit);
  };
  const placeIndex = places.map(p => ({ p, a: [p.ko, p.name].map(plain), b: plain([p.ko, p.region, ...p.keys].join(' ')) }));
  const findPlace = (query, limit = 8) => {
    const q = plain(query.trim()); if (!q) return [];
    return placeIndex.map((e, i) => { const s = e.a.includes(q) ? 0 : e.a.some(n => n.startsWith(q)) ? 1 : e.a.some(n => n.includes(' ' + q)) ? 2 : e.b.includes(q) ? 3 : -1; return s < 0 ? null : { p: e.p, s: s * 3000 + i }; }).filter(Boolean).sort((a, b) => a.s - b.s).slice(0, limit).map(e => e.p);
  };
  const nearest = (lat, lon) => { const v = fromRaDec(lon, lat); let best = null, d = -2; for (const p of places) { const c = dot(v, fromRaDec(p.lon, p.lat)); if (c > d) { d = c; best = p; } } return { place: best, km: Math.acos(clamp(d, -1, 1)) * 6371 }; };

  return { stars, byHip, constellations, byId, asterisms, deep, deepById: new Map(deep.map(d => [d.id, d])), places, zones, lines, shapes, find, findPlace, nearest, star: hip => byHip.get(hip), named: name => stars.find(s => s.en === name) };
}

/** The 32,000 stars too faint for the naked eye, for when you zoom in. */
export const loadFaint = async () => rows(await text('data/stars-faint.txt')).map(([ra, dec, mag, bv]) => ({ eq: fromRaDec(+ra, +dec), mag: +mag, bv: +bv }));
