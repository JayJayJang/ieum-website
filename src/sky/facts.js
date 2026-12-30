// What the card says about a selected object, in plain words, for this place and night.

import { DAY, HOUR, clamp, toRaDec, wind, clock, lightTime, passes, constellationAt, moonPhase, phaseName, zoned } from './sky.js';
import { NAMES, LOCALE, big, cap, t } from './words.js';

const seen = m => t('facts.seen' + (m < 1.6 ? 1 : m < 3.6 ? 2 : m < 5.2 ? 3 : m < 6.6 ? 4 : m < 9.5 ? 5 : 6));
const color = bv => t('facts.' + (bv < -.02 ? 'blueWhite' : bv < .3 ? 'white' : bv < .58 ? 'paleYellow' : bv < .85 ? 'yellow' : bv < 1.4 ? 'orange' : 'red'));
/** When the light set out, no more exactly than the distance is known. */
const ago = (ly, ms, zone) => { const step = ly < 30 ? 1 : ly < 120 ? 5 : ly < 400 ? 10 : 50, y = Math.round((zoned(ms, zone).y - ly) / step) * step; return ly < 1500 ? t(step > 1 ? 'facts.aroundYear' : 'facts.inYear', { y }) : t('facts.yearsAgo', { n: big(+ly.toPrecision(2)) }); };
const width = arcmin => { const r = arcmin / 31; return r > 1.25 ? t('facts.moons', { n: r < 3 ? r.toFixed(1) : Math.round(r) }) : t('facts.' + (r > .8 ? 'moon1' : r > .4 ? 'moon2' : r > .28 ? 'moon3' : r > .2 ? 'moon4' : 'tiny')); };

export const targetOf = o => o.kind === 'body' ? o.name : o.eq;
/** Where to stand back to when looking closer, in degrees. */
export function closeUp(o, S) {
  if (o.kind === 'body') { const b = S.solar[o.name]; return o.name === 'Moon' || o.name === 'Sun' ? .85 : b.size * (o.name === 'Saturn' ? 6 : 4.4); }
  if (o.kind === 'deep') return clamp((o.maj || 6) / 60 * (o.img ? 1.7 : 2.4), .25, 24);
  if (o.kind === 'star') return 6; return clamp(o.span * 2.5, 12, 80);
}

export function describe(o, S, cat) {
  const { place, ms, night, solar } = S, zone = place.zone, target = targetOf(o), mid = (night.start + night.end) / 2, day = passes(target, place, mid - 12 * HOUR, mid + 12 * HOUR), facts = [], out = { title: o.title || o.name, facts, note: '' };
  const b = o.kind === 'body' ? solar[o.name] : null, c = ms => clock(ms, zone), conName = id => cat.byId.get(id)?.name;
  const fact = (key, value, vars) => facts.push([t('facts.' + key), vars ? t('facts.' + value, vars) : value]), bright = (m, by = m) => fact('brightness', 'magnitude', { m: m.toFixed(1), seen: seen(by) });
  if (b) {
    const at = constellationAt(b.eq);
    out.kind = o.name === 'Sun' ? t('kinds.sun') : o.name === 'Moon' ? cap(t('phases.' + phaseName(moonPhase(ms)))) : t('kinds.planetIn', { con: conName(at.symbol) || at.name }); out.note = NAMES.bodies[o.name].note;
    fact('distance', 'km', { n: big(+(b.au * 149597870.7).toPrecision(3), 3) }); fact('lightTook', o.name === 'Moon' ? t('facts.second') : lightTime(b.au));
    if (o.name !== 'Sun') fact('sunlit', 'ofDisk', { n: Math.round(b.lit * 100) }); if (o.name !== 'Sun' && o.name !== 'Moon') bright(b.mag);
  } else if (o.kind === 'star') {
    out.kind = t(o.name && o.designation ? 'kinds.starInIs' : 'kinds.starIn', { con: conName(o.con) || o.con, formal: o.formal }); out.note = NAMES.starNotes[o.hip]?.note || '';
    if (o.ly) { fact('distance', 'lightYears', { n: o.ly < 100 ? o.ly.toFixed(1) : big(+o.ly.toPrecision(2)) }); fact('lightLeft', ago(o.ly, ms, zone)); }
    bright(o.mag);
    const T = 4600 * (1 / (.92 * o.bv + 1.7) + 1 / (.92 * o.bv + .62)); fact('color', 'colorHeat', { color: color(o.bv), t: (Math.round(T / 100) * 100).toLocaleString(LOCALE) });
    if (o.ly > 0) { const L = Math.pow(10, .4 * (4.83 - (o.mag - 5 * Math.log10(o.ly / 32.616)))); if (L > 1.5 && L < 4e5) fact('givesOff', 'sunLight', { n: L < 10 ? L.toFixed(1) : big(+L.toPrecision(2)) }); }
  } else if (o.kind === 'deep') {
    out.kind = cap(o.name !== o.id && !/^(Hyades|LMC|SMC|Coalsack|Mel|Cr|Double|Horse)/.test(o.id) ? t('kinds.deep', { id: o.typeName, type: o.id }) : o.typeName); out.note = o.note || '';
    if (o.ly) { fact('distance', 'lightYears', { n: big(o.ly) }); fact('lightLeft', ago(o.ly, ms, zone)); } if (o.mag) bright(o.mag, o.mag - .4); if (o.maj) fact('inSky', width(o.maj));
  } else {
    out.kind = cap(o.kind === 'constellation' ? t('kinds.constellation', { means: o.means }) : t('kinds.asterism')); const top = [...o.stars].sort((a, b) => a.mag - b.mag)[0]; if (top) fact('brightest', top.title);
    const [ra] = toRaDec(o.eq), when = new Date(Date.UTC(2027, 2, 20) + ((ra - 135 + 720) % 360) / 360 * 365.25 * DAY); if (day.topAlt > 5) fact('evenings', when.toLocaleDateString(LOCALE, { month: 'long', timeZone: 'UTC' }));
  }
  const h = S.altAz(target); if (h[1] > 0) fact('now', 'high', { n: Math.round(h[1]), side: wind(h[0]) }); else fact('now', t('facts.below'));
  out.up = h[1] > 0; out.never = day.topAlt < .3; out.always = !day.rise && !day.set && !out.never;
  if (out.never || out.always) fact('fromHere', t(out.never ? 'facts.never' : 'facts.always'));
  else { if (day.rise) fact('rises', c(day.rise)); if (day.set) fact('sets', c(day.set)); }
  if (!out.never) fact('highest', 'top', { time: c(day.top), n: Math.round(day.topAlt) });
  // the best moment of the dark hours, if it is not up now
  const dark = passes(target, place, night.dark[0], night.dark[1]); if (dark.topAlt > 6) { let i = dark.curve.findIndex(v => v > Math.min(12, dark.topAlt - .5)); out.when = night.dark[0] + i / 96 * (night.dark[1] - night.dark[0]); }
  return out;
}
