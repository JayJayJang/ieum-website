// Plans tonight's tour. Nothing here is canned: which stops, in which order, at what time and
// which way to look all come from where the viewer is and what is above the horizon.
// The sentences are in content/sky-tour.json, in both languages.

import { RAD, HOUR, DAY, clamp, smooth, dot, unit, angle, apply, frame, fromAzAlt, toAzAlt, lifted, bodyVector, brightness, solarSystem, altitude, riseSet, galilean,
  moonPhase, phaseName, opposition, showers, zoned, fromZone, clock, dayMonth, monthYear, wind, whereWords, besideWords, headingWords, lightTime, PLANETS, transpose } from './sky.js';
import { eyeLimit } from './scene.js';
import { KO, LOCALE, NAMES, big, cap, get, list, placeName, reading, t as text } from './words.js';

const HIP = { Polaris: 11767, Dubhe: 54061, Merak: 53910, Alkaid: 67301, Mizar: 65378, Alioth: 62956, Betelgeuse: 27989, Rigel: 24436, Alnilam: 26311, Alnitak: 26727, Mintaka: 25930, Sirius: 32349, Aldebaran: 21421, Alpheratz: 677, Mirach: 5447, MuAnd: 4436, NuAnd: 3881,
  Arcturus: 69673, Spica: 65474, Regulus: 49669, Vega: 91262, Altair: 97649, Deneb: 102098, Antares: 80763, Capella: 24608, Castor: 36850, Pollux: 37826, Canopus: 30438, Achernar: 7588, AlphaCen: 71683, Hadar: 68702, Acrux: 60718, Gacrux: 61084, Algol: 14576, Navi: 4427, Schedar: 3179, Peg51: 113357, Albireo: 95947, Scheat: 113881 };
const POLE = /Pole$/, SPOT = /Kea$|Uluru|Station$/, ISLE = /Island$/;
/** "in Seoul", "at the South Pole", or plain "here" for the visitor's own spot or a pair of coordinates. */
const inPlace = p => p.custom ? text('in.here') : text(POLE.test(p.name) ? 'in.atThe' : SPOT.test(p.name) ? 'in.at' : ISLE.test(p.name) ? 'in.on' : 'in.in', { place: placeName(p) });
export const overPlace = p => POLE.test(p.name) ? text('in.the', { place: placeName(p) }) : placeName(p);
/** The words that every sentence may use: where we are and which night it is. */
const common = ({ place, today }) => ({ here: inPlace(place), place: place.custom ? text('in.place') : placeName(place), night: text(today ? 'in.tonight' : 'in.thatNight') });
/** The next date on which the Sun sinks at least `limit` degrees below the horizon at midnight. */
function darkAgain(place, ms, limit = -12) { for (let d = 1; d < 330; d += 1) { const dec = Math.asin(bodyVector('Sun', place, ms + d * DAY).eq[2]) / RAD; if (Math.abs(place.lat + dec) - 90 < limit) return ms + d * DAY; } return null; }
const mean = vs => unit(vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]));

/** How many stars you could count from here, given a moment's conditions. */
function starCount(cat, m, limit) { let n = 0; for (const s of cat.stars) { if (s.mag > limit) break; const z = apply(m, s.eq)[2]; if (z > .01 && s.mag + .2 * (Math.min(1 / z, 12) - 1) < limit) n++; } return n; }
const roundly = n => (n < 100 ? Math.round(n / 5) * 5 : n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 100) * 100).toLocaleString(LOCALE);

/** Everything a stop's writer may ask about its own moment. */
function moment(P, ms) {
  const { place, cat } = P, m = frame(place, ms), eq = o => typeof o === 'string' ? bodyVector(o, place, ms).eq : o, hor = o => lifted(apply(m, eq(o)));
  return { ...P, ms, m, eq, hor, say: (key, vars) => text(key, { ...P.words, ...vars }), at: o => toAzAlt(hor(o)), where: o => whereWords(toAzAlt(hor(o))), side: o => wind(toAzAlt(hor(o))[0]), alt: o => toAzAlt(hor(o))[1], beside: (a, b) => besideWords(hor(a), hor(b)), heading: (a, b) => headingWords(hor(a), hor(b)),
    clock: ms => clock(ms, place.zone), star: n => cat.star(HIP[n]).eq, deep: id => cat.deepById.get(id).eq, body: n => ({ ...brightness(n, ms), ...bodyVector(n, place, ms) }) };
}
/** The texts of one stop: s('find', { where }) reads stops.<id>.find */
const texts = (c, id) => (key, vars) => c.say(`stops.${id}.${key}`, vars);

// ---- the stops ---------------------------------------------------------------------------------
// score: how much people love it. min: lowest useful altitude. dark: how much moonlight and twilight hurt it.
// Each writer returns beats; a beat has words, somewhere to look, and what to light up.

const PLANET_STOPS = {
  Saturn: { score: 10, min: 13, write(c, s) {
    const b = c.body('Saturn'), tilt = Math.abs(b.tilt);
    return [
      { say: s('find', { where: c.where('Saturn') }), see: 'Saturn', fov: 70 },
      { say: s('rings'), see: 'Saturn', fov: .021, close: true },
      { say: s(tilt < 3 ? 'edge' : tilt < 10 ? 'shallow' : 'open', { n: Math.round(tilt), time: lightTime(b.au) }), see: 'Saturn', fov: .012, close: true }];
  } },
  Jupiter: { score: 10, min: 11, write(c, s) {
    const jup = c.hor('Jupiter'), up = [0, 0, 1], right = unit([jup[1], -jup[0], 0]), moons = galilean(c.place, c.ms).map(q => { const h = lifted(apply(c.m, q.eq)), d = [h[0] - jup[0], h[1] - jup[1], h[2] - jup[2]]; return { ...q, x: dot(d, right), y: dot(d, up) }; });
    const out = moons.filter(q => !q.hidden && !q.front), flat = Math.max(...moons.map(q => Math.abs(q.x))) > Math.max(...moons.map(q => Math.abs(q.y))) * .8, order = [...out, { name: 'Jupiter', x: 0, y: 0 }].sort((a, b) => flat ? a.x - b.x : b.y - a.y).map(q => q.name === 'Jupiter' ? s('itself') : NAMES.moons[q.name]);
    const missing = moons.filter(q => q.hidden || q.front).map(q => NAMES.moons[q.name]), rose = riseSet('Jupiter', c.place, 1, c.ms - 3 * HOUR, .125);
    return [
      { say: s('find', { where: c.where('Jupiter') }) + (rose && c.ms - rose < 2 * HOUR ? s('rose', { time: c.clock(rose) }) : ''), see: 'Jupiter', fov: 68 },
      { say: s(flat ? 'across' : 'down', { moons: list(order) }) + (missing.length ? s(missing.length > 1 ? 'hiddenMany' : 'hidden', { moons: list(missing) }) : ''), see: 'Jupiter', fov: clamp(Math.max(...moons.map(q => Math.hypot(q.x, q.y))) / RAD * 2.9, .16, .5), close: true, bare: true },
      { say: s('galileo'), see: 'Jupiter', fov: .021, close: true }];
  } },
  Mars: { score: 8.5, min: 13, write(c, s) {
    const b = c.body('Mars'), opp = opposition('Mars', c.ms - 60 * DAY), near = opp && (opp - c.ms) / DAY, km = big(b.au * 149597870.7, 3), zone = c.place.zone;
    return [
      { say: s('find', { where: c.where('Mars') }), see: 'Mars', fov: 66 },
      { say: near > 3 && near < 200 ? s('near', { km, date: dayMonth(opp, zone) }) : near <= 3 && near > -60 ? s('past', { km }) : s('far', { km, month: monthYear(opposition('Mars', c.ms), zone) }), see: 'Mars', fov: clamp(b.au * .0072, .005, .012), close: true }];
  } },
  Venus: { score: 9.5, min: 9, write(c, s) {
    const b = c.body('Venus'), sets = riseSet('Venus', c.place, -1, c.ms, .4);
    return [
      { say: s('find', { where: c.where('Venus') }) + (sets ? s('sets', { time: c.clock(sets) }) : ''), see: 'Venus', fov: 66 },
      { say: s('phase', { pct: Math.round(b.lit * 100) }), see: 'Venus', fov: clamp(b.au * .02, .008, .03), close: true }];
  } },
  Mercury: { score: 5, min: 7, write: (c, s) => [{ say: s('find', { side: c.side('Mercury'), time: c.clock(riseSet('Mercury', c.place, -1, c.ms, .3) || c.ms + HOUR) }), see: 'Mercury', fov: 55 }] },
};

const southBeat = c => { const spot = [0, 0, -1]; return { say: c.say('stops.cross.south'), see: mean([c.star('Acrux'), spot, spot]), fov: 58, glow: ['Cru'], trail: [c.star('Gacrux'), c.star('Acrux'), spot], point: spot, quiet: true, scene: { eqgrid: .7 } }; };
const near = (c, a, b) => angle(c.hor(a), c.hor(b));
const STOPS = [
  { id: 'orion', score: 10, min: 24, target: c => c.star('Alnilam'), write: (c, s) => [
    { say: s('belt', { where: c.where(c.star('Alnilam')) }), see: c.star('Alnilam'), fov: 52, glow: ['Ori'], sketch: ['Ori'], trace: true, quiet: true, name: s('beltName') },
    { say: s('stars'), see: c.star('Alnilam'), fov: 30, glow: ['Ori'], quiet: true, point: c.star('Betelgeuse'), then: c.star('Rigel') },
    { say: s('nebula', { beside: c.beside(c.deep('M42'), c.star('Alnilam')) }), see: c.deep('M42'), fov: 2.6, close: true, bare: true, name: s('nebulaName') }] },
  { id: 'sirius', score: 8.6, min: 16, target: c => c.star('Sirius'), after: 'orion', write: (c, s) => [
    { say: s('find', { heading: c.heading(c.star('Alnilam'), c.star('Sirius')) }), see: mean([c.star('Alnilam'), c.star('Sirius')]), fov: 56, glow: ['CMa', 'OrB'], trail: [c.star('Mintaka'), c.star('Alnitak'), c.star('Sirius')], point: c.star('Sirius'), focus: 'Sirius', quiet: true },
    { say: s('close'), see: c.star('Sirius'), fov: 14, focus: 'Sirius', quiet: true }] },
  { id: 'pleiades', score: 9, min: 25, dark: .4, target: c => c.deep('M45'), write(c, s) {
    const u = near(c, 'Uranus', c.deep('M45')), n = Math.max(1, Math.round(u)); return [
      { say: s('count', { where: c.where(c.deep('M45')) }), see: c.deep('M45'), fov: 38, focus: 'M45', quiet: true },
      { say: s('young') + (u < 7 ? s(n > 1 ? 'uranus' : 'uranusOne', { n }) : ''), see: c.deep('M45'), fov: 2.4, focus: 'M45', close: true, bare: true }];
  } },
  { id: 'andromeda', score: 8.8, min: 28, dark: 1, target: c => c.deep('M31'), write: (c, s) => [
    { say: s('hunt', { where: c.where(c.star('Alpheratz')) }), see: mean([c.star('Scheat'), c.star('Mirach'), c.deep('M31')]), fov: 46, glow: ['GSP'], trail: [c.star('Alpheratz'), c.star('Mirach'), c.star('MuAnd'), c.star('NuAnd')], point: c.star('NuAnd'), quiet: true },
    { say: s('smudge'), see: c.deep('M31'), fov: 13, focus: 'M31', quiet: true, bare: true },
    { say: s('photo'), see: c.deep('M31'), fov: 3.4, focus: 'M31', close: true, bare: true }] },
  { id: 'triangle', score: 8.5, min: 30, target: c => mean([c.star('Vega'), c.star('Altair'), c.star('Deneb')]), write: (c, s) => [
    { say: s('find', { where: c.where(mean([c.star('Vega'), c.star('Altair'), c.star('Deneb')])) }), see: mean([c.star('Vega'), c.star('Altair'), c.star('Deneb')]), fov: 62, glow: ['STr'], trace: true, quiet: true },
    { say: s('legend'), see: mean([c.star('Vega'), c.star('Altair')]), fov: 62, glow: ['STr'], quiet: true, point: c.star('Vega'), then: c.star('Altair') },
    { say: s('deneb'), see: c.star('Deneb'), fov: 34, glow: ['STr', 'Cyg'], sketch: ['Cyg'], quiet: true, focus: 'Deneb' }] },
  { id: 'center', score: 9.5, min: 14, dark: 1, target: c => c.deep('M8'), write: (c, s) => [
    { say: s('teapot', { where: c.where(c.deep('M8')) }), see: c.deep('M8'), fov: 46, glow: ['Tea'], trace: true, quiet: true },
    { say: s('hole'), see: c.deep('M8'), fov: 26, glow: ['Tea'], quiet: true, point: [-.0549, -.8734, -.4838] },
    { say: s('lagoon'), see: c.deep('M8'), fov: 5, focus: 'M8', close: true, bare: true }] },
  { id: 'antares', score: 8, min: 14, target: c => c.star('Antares'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Antares')) }), see: c.star('Antares'), fov: 48, glow: ['Sco'], sketch: ['Sco'], trace: true, quiet: true, focus: 'Antares' },
    { say: s('end'), see: c.star('Antares'), fov: 20, glow: ['Sco'], quiet: true, focus: 'Antares' }] },
  { id: 'arcturus', score: 7.6, min: 25, target: c => c.star('Arcturus'), write(c, s) {
    const dipper = c.alt(c.star('Alkaid')) > 14, where = c.where(c.star('Arcturus')); return [
      dipper ? { say: s('arc', { where }), see: mean([c.star('Alioth'), c.star('Arcturus')]), fov: 62, glow: ['BDr', 'Boo'], trail: [c.star('Alioth'), c.star('Mizar'), c.star('Alkaid'), c.star('Arcturus')], point: c.star('Arcturus'), focus: 'Arcturus', quiet: true }
        : { say: s('find', { where }), see: c.star('Arcturus'), fov: 58, glow: ['Boo'], trace: true, focus: 'Arcturus', quiet: true },
      { say: s('fair'), see: c.star('Arcturus'), fov: 30, glow: ['Boo'], quiet: true, focus: 'Arcturus' }];
  } },
  { id: 'cross', score: 9, min: 14, target: c => c.star('Acrux'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Acrux')) }), see: c.star('Acrux'), fov: 44, glow: ['Cru'], trace: true, quiet: true },
    ...(c.place.lat < -7 && c.place.lat > -80 ? [southBeat(c)] : []),
    { say: s('coalsack'), see: c.deep('Coalsack'), fov: 20, glow: ['Cru'], quiet: true, focus: 'Coalsack', bare: true }] },
  { id: 'alphacen', score: 9, min: 15, target: c => c.star('AlphaCen'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('AlphaCen')) }), see: c.star('AlphaCen'), fov: 42, glow: ['Ptr'], quiet: true, focus: 'Rigil Kentaurus', name: s('short') },
    { say: s('three'), see: c.star('AlphaCen'), fov: 14, quiet: true, focus: 'Rigil Kentaurus', name: s('short') }] },
  { id: 'clouds', score: 9.2, min: 22, dark: 1, target: c => mean([c.deep('LMC'), c.deep('SMC')]), write: (c, s) => [
    { say: s('find', { where: c.where(mean([c.deep('LMC'), c.deep('SMC')])) }), see: mean([c.deep('LMC'), c.deep('SMC')]), fov: 46, quiet: true, point: c.deep('LMC'), then: c.deep('SMC'), bare: true },
    { say: s('nova'), see: c.deep('LMC'), fov: 16, quiet: true, focus: 'LMC', bare: true }] },
  { id: 'omega', score: 8, min: 28, dark: .8, target: c => c.deep('NGC 5139'), write: (c, s) => [
    { say: s('find', { where: c.where(c.deep('NGC 5139')) }), see: c.deep('NGC 5139'), fov: 34, focus: 'NGC 5139', quiet: true },
    { say: s('ball'), see: c.deep('NGC 5139'), fov: 1.4, focus: 'NGC 5139', close: true, bare: true }] },
  { id: 'carina', score: 7.8, min: 24, dark: .8, target: c => c.deep('NGC 3372'), write: (c, s) => [
    { say: s('find', { where: c.where(c.deep('NGC 3372')) }), see: c.deep('NGC 3372'), fov: 34, focus: 'NGC 3372', quiet: true },
    { say: s('eta'), see: c.deep('NGC 3372'), fov: 3.6, focus: 'NGC 3372', close: true, bare: true }] },
  { id: 'aldebaran', score: 6.3, min: 25, target: c => c.star('Aldebaran'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Aldebaran')) }), see: c.star('Aldebaran'), fov: 40, glow: ['Tau'], sketch: ['Tau'], trace: true, quiet: true, focus: 'Aldebaran' },
    { say: s('hyades'), see: c.star('Aldebaran'), fov: 13, glow: ['VTa'], quiet: true, focus: 'Aldebaran' }] },
  { id: 'gemini', score: 6.2, min: 28, target: c => mean([c.star('Castor'), c.star('Pollux')]), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Pollux')) }), see: c.star('Pollux'), fov: 50, glow: ['Gem'], sketch: ['Gem'], trace: true, quiet: true, point: c.star('Castor'), then: c.star('Pollux') },
    { say: s('six'), see: mean([c.star('Castor'), c.star('Pollux')]), fov: 16, quiet: true, point: c.star('Pollux') }] },
  { id: 'leo', score: 6.6, min: 26, target: c => c.star('Regulus'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Regulus')) }), see: c.star('Regulus'), fov: 50, glow: ['Leo'], sketch: ['Leo'], trace: true, quiet: true, focus: 'Regulus' },
    { say: s('spin'), see: c.star('Regulus'), fov: 20, quiet: true, focus: 'Regulus' }] },
  { id: 'm13', score: 6.4, min: 35, dark: .9, target: c => c.deep('M13'), write: (c, s) => [
    { say: s('find', { where: c.where(c.deep('M13')) }), see: c.deep('M13'), fov: 32, glow: ['KSt'], trace: true, quiet: true, focus: 'M13', name: 'M13' },
    { say: s('message'), see: c.deep('M13'), fov: .7, focus: 'M13', close: true, bare: true }] },
  { id: 'canopus', score: 6.5, min: 16, target: c => c.star('Canopus'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Canopus')) }), see: c.star('Canopus'), fov: 52, quiet: true, focus: 'Canopus' },
    { say: s('oldman'), see: c.star('Canopus'), fov: 26, quiet: true, focus: 'Canopus' }] },
  { id: 'peg51', score: 6.6, min: 35, dark: .7, target: c => c.star('Peg51'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Peg51')) }), see: c.star('Peg51'), fov: 34, glow: ['GSP'], quiet: true, focus: 'peg51', name: s('short') },
    { say: s('planet'), see: c.star('Peg51'), fov: 12, quiet: true, focus: 'peg51', name: s('short') }] },
  { id: 'algol', score: 5.4, min: 35, target: c => c.star('Algol'), write: (c, s) => [{ say: s('find', { where: c.where(c.star('Algol')) }), see: c.star('Algol'), fov: 40, glow: ['Per'], sketch: ['Per'], trace: true, quiet: true, focus: 'Algol' }] },
  { id: 'capella', score: 5.6, min: 30, target: c => c.star('Capella'), write: (c, s) => [{ say: s('find', { where: c.where(c.star('Capella')) }), see: c.star('Capella'), fov: 42, glow: ['Aur'], trace: true, quiet: true, focus: 'Capella' }] },
  { id: 'spica', score: 5.8, min: 22, target: c => c.star('Spica'), write: (c, s) => [{ say: s('find', { where: c.where(c.star('Spica')) }), see: c.star('Spica'), fov: 44, glow: ['Vir'], trace: true, quiet: true, focus: 'Spica' }] },
  { id: 'albireo', score: 5.6, min: 35, target: c => c.star('Albireo'), write: (c, s) => [
    { say: s('find', { where: c.where(c.star('Albireo')) }), see: c.star('Albireo'), fov: 42, glow: ['Cyg'], sketch: ['Cyg'], trace: true, quiet: true, focus: 'Albireo' },
    { say: s('pair'), see: c.star('Albireo'), fov: .12, close: true, bare: true, focus: 'Albireo' }] },
];

/** Nobody lives near enough to spoil the dark. */
const remote = P => POLE.test(P.place.name) || SPOT.test(P.place.name) || (P.place.custom && P.cat.nearest(P.place.lat, P.place.lon).km > 80);

// ---- opening, finding your way, closing -------------------------------------------------------------
function opening(P, ms, next) {
  const c = moment(P, ms), solar = solarSystem(P.place, ms, c.m), city = roundly(starCount(P.cat, c.m, eyeLimit({ solar, day: 1, city: 1 }))), dark = eyeLimit({ solar, day: P.night.kind === 'night' || P.night.kind === 'polar-night' ? 1 : 0, city: 0 }), all = roundly(starCount(P.cat, c.m, dark));
  const [az] = c.at(next), time = c.clock(ms), moonlit = solar.Moon.alt > 5 && solar.Moon.lit > .4, say = (key, vars) => c.say('opening.' + key, vars), kind = P.night.kind, sunny = kind === 'midnight-sun', white = kind === 'white-night';
  // the brightest stretch of the Milky Way that stands well clear of the horizon
  let band = null, best = 0; for (let l = 0; l < 360; l += 6) { const g = galactic(l), h = apply(c.m, g), a = Math.asin(clamp(h[2], -1, 1)) / RAD, glow = (1 + 1.3 * Math.exp(-Math.pow((((l + 180) % 360) - 180) / 45, 2))) * smooth(14, 45, a); if (glow > best) { best = glow; band = g; } }
  const beats = [];
  if (sunny || white) beats.push({ say: say(sunny ? 'midnightSun' : 'whiteNight', { time }), look: () => ({ az: solar.Sun.az, alt: 24, fov: 82 }), scene: { day: 1 }, bare: true }, { say: say(sunny ? 'switchOff' : 'takeAway', { n: all }), look: () => ({ az, alt: 34, fov: 84 }), scene: { day: 0 }, bare: true });
  else if (remote(P)) beats.push({ say: say(P.live ? 'remoteNow' : 'remoteLater', { time, n: all }) + (moonlit ? say('moon') : ''), look: () => ({ az, alt: 32, fov: 84 }), scene: { city: 0 }, bare: true });
  else beats.push({ say: say(P.live ? 'cityNow' : 'cityLater', { time, n: city }), look: () => ({ az, alt: 24, fov: 78 }), scene: { city: 1 }, bare: true }, { say: say('dark', { n: all }) + (moonlit ? say('moonStill') : ''), look: () => ({ az, alt: 32, fov: 84 }), scene: { city: 0 }, bare: true });
  if (Math.abs(P.place.lat) > 89) beats.push({ say: say(P.place.lat < 0 ? 'southPole' : 'northPole'), look: () => ({ az: P.place.lat < 0 ? 0 : 180, alt: 26, fov: 80 }), bare: true });
  if (band && best > .8 && !moonlit) beats.push({ say: say('milkyWay'), see: band, fov: 92, bare: true });
  return { id: 'lights', title: say(sunny ? 'daylightOff' : white ? 'beyondTwilight' : remote(P) ? 'wholeSky' : 'lightsOut'), short: say('lightsOut'), kind: 'open', tag: '', ms, eq: null, beats };
}
const galactic = l => { const a = l * RAD, X = [-.054876, -.873437, -.483835], Y = [.494109, -.444830, .746982]; return X.map((v, i) => v * Math.cos(a) + Y[i] * Math.sin(a)); };

function bearings(P, ms) {
  const c = moment(P, ms), lat = P.place.lat, pole = c.star('Polaris'), say = (key, vars) => c.say('north.' + key, vars);
  if (lat > 7) {
    const still = { say: say('still', { n: Math.round(c.alt(pole)) }), see: pole, fov: 62, focus: 'Polaris', quiet: true }, stop = (outside, beats) => ({ id: 'north', title: say('title'), short: say('short'), kind: 'find', tag: say('tag'), ms, eq: pole, outside: say(outside), beats: [...beats, still] });
    if (Math.min(c.alt(c.star('Merak')), c.alt(c.star('Dubhe'))) > 9) return stop('outsideDipper', [
      { say: say('dipper', { where: c.where(c.star('Alioth')) }), see: mean([c.star('Alioth'), c.star('Merak')]), fov: 56, glow: ['BDr'], trace: true, quiet: true },
      { say: say('pointers'), see: mean([c.star('Merak'), pole]), fov: 56, glow: ['BDr'], trail: [c.star('Merak'), c.star('Dubhe'), pole], point: pole, focus: 'Polaris', quiet: true }]);
    if (c.alt(c.star('Navi')) > 15) return stop('outsideCassiopeia', [
      { say: say('cassiopeia', { where: c.where(c.star('Navi')) }), see: c.star('Navi'), fov: 52, glow: ['WAs'], trace: true, quiet: true },
      { say: say('zigzag'), see: mean([c.star('Navi'), pole]), fov: 56, glow: ['WAs'], trail: [c.star('Navi'), pole], point: pole, focus: 'Polaris', quiet: true }]);
  } else if (lat < -7 && lat > -80 && c.alt(c.star('Acrux')) > 8 && c.alt(c.star('Gacrux')) > 8) {
    const s = texts(c, 'cross');
    return { id: 'south', title: c.say('south.title'), short: s('short'), kind: 'find', tag: s('tag'), ms, eq: c.star('Acrux'), outside: c.say('south.outside'), uses: 'cross', beats: [{ say: s('find', { where: c.where(c.star('Acrux')) }), see: c.star('Acrux'), fov: 48, glow: ['Cru'], trace: true, quiet: true }, southBeat(c)] };
  }
  return null;
}

function closing(P, ms, stops) {
  const { place, night } = P, plain = night.kind === 'night', end = plain ? night.end : Math.min(night.to, ms + 6 * HOUR), dawn = plain ? Math.max(ms + 40 * 60e3, end - 42 * 60e3) : end, c = moment(P, dawn), say = (key, vars) => c.say('closing.' + key, vars);
  const early = PLANETS.filter(n => n !== 'Uranus' && n !== 'Neptune').map(n => ({ n, ...brightness(n, dawn), alt: c.alt(n) })).filter(b => b.alt > (b.n === 'Mercury' ? 5 : 8) && b.mag < 1.2 && !stops.some(s => s.id === b.n)).sort((a, b) => a.mag - b.mag)[0];
  const face = early ? c.at(early.n)[0] : toAzAlt(lifted(apply(c.m, bodyVector('Sun', place, dawn).eq)))[0], look = () => ({ az: face, alt: early ? clamp(early.alt * .6 + 8, 22, 45) : 24, fov: 78 }), sunrise = plain ? night.end : null;
  const ease = stops.find(s => s.kind === 'planet' && s.id !== 'Mercury') || stops.find(s => s.id === 'moon') || stops.find(s => easy(s.id)), rose = early && riseSet(early.n, place, 1, dawn - 8 * HOUR, .34);
  const beats = [];
  if (dawn - ms > 1.2 * HOUR) beats.push({ say: say(Math.abs(place.lat) > 80 ? 'runPole' : 'run'), look: () => ({ az: early || !plain ? face : 90, alt: 30, fov: 92 }), run: dawn, bare: true });
  if (early && night.kind !== 'midnight-sun') beats.push({ say: say((night.kind === 'polar-night' ? 'morning' : 'dawn') + (early.n === 'Venus' ? 'Venus' : ''), { planet: NAMES.bodies[early.n].name, where: c.where(early.n) }) + (rose ? say('rises', { time: c.clock(rose) }) : '') + (sunrise ? say('sun', { time: c.clock(sunrise) }) : ''), look, at: dawn, focus: early.n, point: early.n, quiet: true });
  else if (sunrise) beats.push({ say: say('sunrise', { time: c.clock(sunrise) }), look, at: dawn, quiet: true });
  const sunny = night.kind === 'midnight-sun', white = night.kind === 'white-night', again = sunny || white ? darkAgain(place, ms) : null, date = again && dayMonth(again, place.zone);
  beats.push({ say: sunny ? say('waitSun') + (date ? say('backSun', { date }) : '') : white ? say('waitWhite') + (date ? say('backWhite', { date }) : '')
    : say('outside') + (ease ? say('startWith', { name: easy(ease.id), where: moment(P, ease.ms).where(ease.body || ease.eq), time: c.clock(ease.ms) }) : ''), look: () => ({ az: face, alt: 28, fov: 84 }), at: dawn, quiet: true });
  return { id: 'dawn', title: say(plain ? 'untilDawn' : 'rest'), short: say('untilDawn'), kind: 'close', tag: '', ms, eq: null, beats };
}

function moonStop(c) {
  const b = c.body('Moon'), phase = moonPhase(c.ms), full = Math.abs(phase - 180) < 14, pct = Math.round(b.lit * 100), pal = PLANETS.slice(0, 5).map(n => ({ n, d: near(c, n, 'Moon'), mag: c.body(n).mag })).filter(q => q.d < 9 && q.mag < 1.4).sort((a, z) => a.d - z.d)[0];
  const key = phaseName(phase), planet = pal && NAMES.bodies[pal.n].name, say = (key, vars) => c.say('moon.' + key, vars);
  const beats = [{ say: say(['full', 'first', 'last'].includes(key) ? key : 'other', { phase: c.say('phases.' + key), pct }) + say('where', { where: c.where('Moon') }) + (pal ? say({ Mars: 'besideMars', Saturn: 'besideSaturn' }[pal.n] || 'beside', { beside: c.beside(pal.n, 'Moon'), planet }) : ''), see: 'Moon', fov: pal ? clamp(pal.d * 6, 24, 60) : 58, point: pal ? pal.n : 'Moon' },
    { say: say(full ? 'seasFull' : phase < 180 ? 'seasRising' : 'seasSetting'), see: 'Moon', fov: .78, close: true }];
  if (pal?.n === 'Mars') { const m = PLANET_STOPS.Mars.write(c, texts(c, 'Mars'))[1]; beats.push({ ...m, say: c.say('stops.Mars.rust') + m.say }); }
  return { title: pal ? say('titleWith', { planet }) : c.say('moonTitles.' + key), short: pal ? say('shortWith', { planet }) : say('short'), tag: say('tag'), beats, with: pal?.n };
}

function showerStop(c, s) {
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches, name = c.say('showers.' + s.name), say = (key, vars) => c.say('shower.' + key, { name, ...vars });
  const h = c.alt(s.eq), climbing = altitude(s.eq, c.place, c.ms + HOUR) > h, n = Math.max(5, Math.round(s.rate * Math.sin(Math.max(h, 8) * RAD) / 5) * 5), beat = { see: s.eq, point: s.eq, name: say('point'), bare: true, meteors: s.eq };
  return { title: say('title'), short: name, tag: say('tag'), beats: [
    { ...beat, say: say(s.days === 0 ? 'tonight' : s.days === 1 ? 'tomorrow' : s.days > 0 ? 'soon' : 'past') + say(climbing ? 'climbs' : 'sinks', { n }) + (calm ? '' : say('fast')), fov: 74 },
    { ...beat, say: say('anywhere', { where: c.where(s.eq) }), fov: 100 }] };
}

/** What to call the stops that anybody can find without help. */
const easy = id => get('easy.' + id);

// ---- the planner -------------------------------------------------------------------------------------
/** Chooses about ten stops and gives each a moment when it is well placed. */
export function planTour({ place, night, now, cat, today }) {
  const P = { place, night, cat, words: common({ place, today }) }; const [d0, d1] = night.dark, z = zoned(d0, place.zone), seven = fromZone(z.y, z.m, z.d, 19, 0, place.zone), live = now > d0 - 10 * 60e3 && now < d1 - 50 * 60e3; P.live = live;
  const first = Math.max(d0 + (night.kind === 'night' ? 22 : 5) * 60e3, seven < d1 - 3 * HOUR && seven > d0 ? seven : 0), T0 = live ? now : first, T1 = Math.max(T0 + 40 * 60e3, Math.min(d1 - 10 * 60e3, live ? T0 + 3.2 * HOUR : Math.max(T0 + 2.5 * HOUR, Math.min(T0 + 4.75 * HOUR, fromZone(z.y, z.m, z.d, 23, 50, place.zone)))));
  const n = 24, step = (T1 - T0) / n, frames = Array.from({ length: n + 1 }, (_, i) => ({ t: T0 + i * step, c: moment(P, T0 + i * step) }));
  const lit = brightness('Moon', T0).lit, moonAt = frames.map(f => f.c.alt('Moon')), darkness = night.kind === 'midnight-sun' || night.kind === 'white-night';
  const windows = (alt, min) => { let best = null, open = null; alt.forEach((a, i) => { if (a >= min && open === null) open = i; if (open !== null && (a < min || i === n)) { const end = a < min ? i - 1 : i; if (!best || end - open > best[1] - best[0]) best = [open, end]; open = null; } }); return best; };
  const pool = [];
  const offer = (id, kind, target, spec, extra = {}) => {
    const alt = frames.map(f => f.c.alt(typeof target === 'function' ? target(f.c) : target)), w = windows(alt, spec.min); if (!w) return;
    const top = Math.max(...alt.slice(w[0], w[1] + 1)), late = Math.max(0, (T0 + w[0] * step - T0) / HOUR - 3) * .7; let score = spec.score + 1.8 * smooth(spec.min, 65, top) - late;
    if (spec.dark) { const moonFree = alt.map((a, i) => i >= w[0] && i <= w[1] ? 1 - smooth(-2, 12, moonAt[i]) * smooth(.15, .8, lit) : 0), m = Math.max(...moonFree); score -= spec.dark * 3 * (1 - m); if (!darkness && night.lowest > -14) score -= spec.dark * 2.5; const a = moonFree.findIndex(v => v > .6), b = moonFree.findLastIndex(v => v > .6); if (a >= 0 && m > .6) { w[0] = Math.max(w[0], a); w[1] = Math.min(w[1], b); } }
    pool.push({ id, kind, target, spec, a: T0 + w[0] * step, b: T0 + w[1] * step, score, ...extra });
  };
  for (const name in PLANET_STOPS) { const b = brightness(name, T0); if (b.mag > 1.9 && name !== 'Mercury') continue; const apart = angle(bodyVector(name, place, T0).eq, bodyVector('Sun', place, T0).eq); if (apart < (name === 'Venus' ? 12 : 16)) continue; offer(name, 'planet', name, PLANET_STOPS[name], { score0: PLANET_STOPS[name].score }); }
  if (lit > .015) offer('moon', 'moon', 'Moon', { score: 9.6, min: 8, write: moonStop });
  for (const s of showers(T0, place.zone)) if (Math.abs(s.days) <= s.width && s.rate >= 15) offer('shower', 'event', s.eq, { score: 8.6 + s.rate / 100, min: 12, dark: .9, write: c => showerStop(c, s) });
  for (const s of STOPS) offer(s.id, 'star', s.target, s);

  const find = bearings(P, T0 + 4 * 60e3), taken = new Set(find?.uses ? [find.uses] : []);
  // A planet standing next to the Moon shares its stop.
  const moon = pool.find(p => p.id === 'moon'); if (moon) { const c = moment(P, (moon.a + moon.b) / 2); for (const p of pool) if (p.kind === 'planet' && near(c, p.id, 'Moon') < 9 && c.body(p.id).mag < 1.4) { if (['Mars', 'Mercury', 'Venus'].includes(p.id)) taken.add(p.id); moon.score += 1; } }
  const want = clamp(Math.floor((T1 - T0) / (13 * 60e3)), 3, 7), refused = new Set(); pool.sort((a, b) => b.score - a.score);
  const pick = () => {
    const out = []; let worlds = 0;
    for (const p of pool) {
      if (out.length >= want) break; if (taken.has(p.id) || refused.has(p.id)) continue; const world = p.kind === 'planet' || p.kind === 'moon'; if (world && worlds >= 4) continue;
      const clash = { albireo: 'triangle', triangle: 'albireo', spica: 'arcturus', antares: 'center' }[p.id]; if (clash && out.some(c => c.id === clash) && (p.id !== 'antares' || pool.length > 9)) continue;
      out.push(p); worlds += world;
    }
    return out;
  };
  // Put them in order: nothing sets before we get to it, nothing is called on before it has risen, and the view does not leap about.
  const order = chosen => {
    const stops = [], lost = [], gap = clamp((T1 - T0) / (chosen.length + 1) * .62, 6 * 60e3, 17 * 60e3), left = [...chosen]; let t = T0 + (find ? 9 : 5) * 60e3, last = find ? moment(P, t).hor(find.eq) : null;
    while (left.length) {
      const c = moment(P, t), aim = p => typeof p.target === 'function' ? p.target(c) : p.target;
      const cost = p => { const wait = Math.max(0, p.a - t) / 60e3, slack = (p.b - t) / 60e3, prior = (p.spec.after && left.some(q => q.id === p.spec.after) ? 60 : 0) - (p.spec.after && stops.at(-1)?.id === p.spec.after ? 40 : 0) - (stops.length ? 0 : p.kind === 'planet' ? 30 : easy(p.id) ? 14 : -25); return wait * 1.3 + (last ? angle(c.hor(aim(p)), last) * .45 : 0) + Math.min(slack, 200) * .28 + prior - (slack < 45 ? 40 : 0); };
      left.sort((a, b) => cost(a) - cost(b)); const p = left.shift(), at = Math.round(Math.max(t, p.a) / 60e3) * 60e3; if (at > p.b + 6 * 60e3 || at > T1 + 20 * 60e3) { lost.push(p.id); continue; }
      const m = moment(P, at), target = typeof p.target === 'function' ? p.target(m) : p.target; last = m.hor(target); stops.push({ p, at, m, target }); t = at + gap;
    }
    return { stops, lost };
  };
  let plan = order(pick()); for (let i = 0; i < 6 && plan.lost.length; i++) { plan.lost.forEach(id => refused.add(id)); const next = order(pick()); if (next.stops.length >= plan.stops.length) plan = next; else break; }
  const stops = plan.stops.map(({ p, at, m, target }) => { const s = texts(m, p.id), w = p.spec.write(m, s), { title, short, tag, beats } = Array.isArray(w) ? { title: s('title'), short: get(`stops.${p.id}.short`), tag: s('tag'), beats: w } : w; return { id: p.id, kind: p.kind, short: short || title, title, tag, ms: at, eq: m.eq(target), body: typeof target === 'string' ? target : null, beats }; });
  const lead = stops[0], open = opening(P, T0, lead ? (lead.body || lead.eq) : fromAzAltEq(P, T0)), all = [open, ...(find ? [find] : []), ...stops], end = closing(P, Math.max(T0, stops.at(-1)?.ms ?? T0) + 5 * 60e3, stops);
  all.push(end); let count = 0; for (const s of all) if (s.eq) s.number = ++count; // the numbers on the dome
  for (const s of all) { const c = moment(P, s.ms); if (s.eq) { const [az, alt] = c.at(s.body || s.eq); s.az = az; s.alt = alt; s.lower = c.where(s.body || s.eq); s.where = cap(s.lower); } s.beats.forEach(b => { b.read = reading(b.say); }); }
  return { stops: all, start: T0, live, seconds: all.reduce((q, s) => q + s.beats.reduce((r, b) => r + Math.max(4.2, b.read + 2.4) + (b.run ? 3 : 0), 0), 0), daylightOff: darkness };
}
const fromAzAltEq = (P, ms) => apply(transpose(frame(P.place, ms)), fromAzAlt(P.place.lat < 0 ? 0 : 180, 35));

/** One or two sentences on what is up tonight and when. */
export function tonight({ place, night, today }) {
  const c = ms => clock(ms, place.zone), [d0, d1] = night.dark, out = [], white = night.kind === 'white-night', words = common({ place, today }), say = (key, vars) => text('tonight.' + key, { ...words, ...vars });
  if (night.kind === 'midnight-sun') return say('midnightSun');
  if (white) out.push(say('whiteNight'));
  const eve = [], rises = [], dawn = [];
  for (const n of ['Venus', 'Jupiter', 'Mars', 'Saturn', 'Moon', 'Mercury']) {
    const mid = (d0 + d1) / 2, b = brightness(n, mid), sep = angle(bodyVector(n, place, mid).eq, bodyVector('Sun', place, mid).eq); if (n !== 'Moon' && (sep < 14 || b.mag > 1.9)) continue; if (n === 'Moon' && b.lit < .02) continue;
    const a = altitude(n, place, d0), word = n === 'Moon' ? say('moons.' + phaseName(moonPhase(mid))) : NAMES.bodies[n].name;
    if (a > 6) { const set = riseSet(n, place, -1, d0, .9); eve.push({ word, set: set && set < d1 ? set : null }); } else { const r = riseSet(n, place, 1, d0, 1); if (r && r < d1 - 15 * 60e3) (n === 'Mercury' || ((d1 - r) / HOUR < 4 && r > mid) ? dawn : rises).push({ word, r }); }
  }
  rises.sort((a, b) => a.r - b.r); dawn.sort((a, b) => a.r - b.r);
  if (eve.length) { const set = eve.length === 1 && eve[0].set; out.push(say((white ? 'evening' : 'up') + (eve.length > 1 ? 'Many' : set ? 'Until' : ''), { things: cap(list(eve.map(e => e.word))), time: set ? c(set) : '' })); }
  if (rises.length) { const each = rises.map((r, i) => say(i ? 'riseNext' : 'riseFirst', { thing: r.word, time: c(r.r) })); out.push(say('rises', { list: cap(KO ? each.join(', ') : list(each)) })); }
  if (dawn.length) out.push(say('dawn', { thing: cap(dawn[0].word), time: c(dawn[0].r) }));
  if (!eve.length && !rises.length && !dawn.length) out.push(say(white ? 'noneWhite' : 'none'));
  return out.join(' ');
}
