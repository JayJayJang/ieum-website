// The planetarium itself: holds the state, runs the clock and the camera, listens to the viewer, draws the frames.

import { HOUR, DAY, clamp, lerp, smooth, unit, apply, transpose, frame, solarSystem, equatorOfDate, nightAt, toAzAlt, lifted, dropped, slerp, angle, zoned, fromZone, wind } from './sky.js';
import { Camera, flight, flightTime } from './camera.js';
import { Renderer } from './render.js';
import { compose, gridSegments, circleSegments } from './scene.js';
import { loadCatalog, loadFaint } from './catalog.js';
import { Labels, FONT } from './labels.js';
import { planTour, tonight } from './tour.js';
import { NightStrip } from './strip.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { targetOf, closeUp } from './facts.js';
import { KO, NAMES, t as say } from './words.js';
import { setInk } from './red.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)'), SPEED = 720; // time-lapse: twelve minutes a second
const TURN = 86164090.5; // one turn of the sky, in milliseconds
const LEVEL = 12; // degrees: a view narrower than this follows the turning sky, a wider one stays with the ground
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const store = { get() { try { return JSON.parse(localStorage.getItem('ieum-sky')) || {}; } catch { return {}; } }, set(v) { try { localStorage.setItem('ieum-sky', JSON.stringify(v)); } catch { /* private window: nothing is kept */ } } };
const known = zone => { try { return !!new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { return false; } };
/** A time zone by longitude alone, for the open sea. */
const roughZone = lon => { const h = Math.round(lon / 15); return h ? `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}` : 'Etc/GMT'; };
/** The site opens the planetarium in a window of its own over the page. That window waits with a loading picture until it hears "shown", and closes on "close". */
const host = (() => { try { return window.frameElement?.closest('dialog') ? window.parent : null; } catch { return null; } })();
const tell = what => host?.postMessage('sky:' + what, location.origin);

class Planetarium {
  constructor(cat, saved) {
    this.cat = cat; this.cam = new Camera(); this.labels = new Labels($('overlay')); this.want = {}; this.quality = 1; this.slow = 0; this.last = 0; this.active = 0; this.fingers = new Map(); this.app = $('app');
    const S = this.S = {
      mode: 'loading', place: null, ms: Date.now(), now: 0, live: false, running: false, still: calm.matches, starSize: 1, twinkle: 1, day: 1, city: 0, cityOwn: saved.city ?? 0, red: false, quiet: 0, bare: 0, ring: 0,
      layers: { lines: true, names: true, figures: false, starNames: true, deep: true, milky: true, land: true, day: true, azgrid: false, eqgrid: false, ecliptic: false, ...saved.layers },
      fade: { lines: 0, names: 0, figures: 0, starNames: 0, deep: 0, milky: 1, land: 1, azgrid: 0, eqgrid: 0, ecliptic: 0 }, glow: new Map(), sketch: new Map(), trace: new Map(), focus: null, focusName: '', pointer: { dir: [0, 0, 1], alpha: 0, side: 1, gap: 13 }, route: null, trail: null, showers: null, keepOut: [],
      altAz: t => typeof t === 'string' ? [S.solar[t].az, S.solar[t].alt] : toAzAlt(lifted(apply(S.m, t))),
    };
    try { this.#build(); } catch (e) { console.warn('No WebGL 2 here, so the tour is shown as text.', e.message); document.body.classList.add('flat'); }
    this.strip = new NightStrip({ onScrub: ms => this.scrub(ms), onEnd: () => {} }); this.player = new Player(this); this.ui = new UI(this);
    this.#listen(); calm.addEventListener('change', () => { S.still = calm.matches; });
  }
  #build() {
    const R = new Renderer($('sky')), { cat } = this; R.addStars('stars', cat.stars); R.addLines('figures', cat.lines); R.addLines('shapes', cat.shapes); R.addLines('grid', gridSegments()); R.addLines('circle', circleSegments());
    R.onpicture = () => this.wake(900); this.R = R; this.faint = null;
  }

  // ---- place and night
  setPlace(place, { guessed = false } = {}) { const { S } = this; S.place = known(place.zone) ? place : { ...place, zone: roughZone(place.lon) }; S.guessed = guessed; this.ui.sync(); this.setNight(this.tonight(true)); if (!guessed) this.save(); }
  goCoordinates(lat, lon) {
    const { place, km } = this.cat.nearest(lat, lon);
    this.setPlace(km < 12 ? { ...place, lat, lon } : { name: '', lat, lon, zone: km < 500 ? place.zone : roughZone(lon), custom: true });
  }
  /** The visitor's own spot, from their browser and only when they ask. Kept to about a kilometer, in this browser alone. Whoever picks a town while the browser still asks keeps the town. */
  locate() {
    const before = this.S.place, same = () => this.S.place === before;
    const ask = new Promise(done => navigator.geolocation ? navigator.geolocation.getCurrentPosition(at => { if (same()) { this.#mine(at.coords); done('found'); } else done('picked'); }, e => done(!same() ? 'picked' : e.code === 1 ? 'denied' : 'failed'), { timeout: 12e3, maximumAge: 6e5 }) : done('failed'));
    return Promise.race([ask, new Promise(done => setTimeout(() => done(same() ? 'failed' : 'picked'), 45e3))]); // some browsers never answer when their question is waved away
  }
  #mine({ latitude, longitude }) {
    const lat = +latitude.toFixed(2), lon = +longitude.toFixed(2), { place, km } = this.cat.nearest(lat, lon); let zone = ''; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { }
    this.setPlace({ name: '', lat, lon, zone: zone && zone !== 'UTC' ? zone : km < 500 ? place.zone : roughZone(lon), custom: true, mine: true, near: km < 25 ? { name: place.name, ko: place.ko } : null });
  }
  /** On a later visit, follow the visitor without asking again, if their browser already lets us. A place they picked themselves stays. */
  async follow() {
    const { S } = this; if (!S.guessed && !S.place.mine) return; try { if ((await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') return; } catch { return; }
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { const far = Math.hypot(c.latitude - S.place.lat, (c.longitude - S.place.lon) * Math.cos(c.latitude * Math.PI / 180)) * 111; if (S.mode === 'intro' && (S.guessed || S.place.mine) && (S.guessed || far > 15)) this.#mine(c); }, () => {}, { timeout: 12e3, maximumAge: 6e5 });
  }
  tonight(fresh) { if (fresh || !this.today || Date.now() > this.today.to || this.todayPlace !== this.S.place) { this.today = nightAt(this.S.place, Date.now()); this.todayPlace = this.S.place; } return this.today; }
  setDate(y, m, d) { const noon = fromZone(y, m, d, 12, 0, this.S.place.zone), year = zoned(noon, this.S.place.zone).y; if (year < 1900 || year > 2100) return; this.setNight(nightAt(this.S.place, noon)); }
  stepNight(n) { const z = zoned(this.S.night.start, this.S.place.zone); this.setDate(z.y, z.m, z.d + n); }
  goTonight() { this.setNight(this.tonight(true)); }
  setNight(night) {
    const { S, cat } = this, today = Math.abs(night.start - this.tonight().start) < DAY / 2; S.night = night; S.today = today; S.tour = planTour({ place: S.place, night, now: Date.now(), cat, today }); S.summary = tonight({ place: S.place, night, today }); S.live = false; S.running = false; this.player.stop = -1;
    this.#place(); this.strip.set(night, S.place); this.strip.mark(S.tour.stops.filter(s => s.eq).map(s => s.ms)); this.ui.header(); this.ui.intro(); this.ui.end(); S.route = { alpha: 0, drawn: 0, hover: -1, stops: S.tour.stops };
    if (S.mode === 'explore') { this.setTime(this.#sameHour(S.ms), S.still ? 0 : .8); if (S.chosen) this.ui.card(S.chosen); } else this.setMode('intro'); this.wake(1500);
  }
  /** The same clock time on the newly chosen night, or the start of its tour if that was not in the dark. */
  #sameHour(ms) { const { night, place, tour } = this.S, z = zoned(ms, place.zone), a = zoned(night.start, place.zone); let t = fromZone(a.y, a.m, a.d, z.h, z.min, place.zone); if (t < night.from) t += DAY; return t >= night.from && t <= night.to ? t : tour.start; }

  // ---- time
  setTime(ms, seconds = 0) { const { S } = this; S.live = false; if (!seconds || S.still || Math.abs(ms - S.ms) < 45e3) { S.ms = ms; this.glide = null; this.#place(); } else { const by = ms - S.ms; this.glide = { from: Math.abs(by) > 1.2 * DAY ? ms - (by - Math.round(by / TURN) * TURN) : S.ms, to: ms, t: 0, dur: seconds * 1000 }; } this.wake(1200); } // another date: the sky turns the short way, not once for every day between
  scrub(ms) { if (this.S.mode === 'tour') this.player.toggle(false); else if (this.S.mode !== 'explore') this.setMode('explore', { stay: true }); this.stopRun(); this.setTime(ms); }
  goNow() { const { S } = this, n = this.tonight(true); if (S.mode !== 'explore') this.setMode('explore', { stay: S.mode === 'tour' }); if (Math.abs(n.start - S.night.start) > HOUR) this.setNight(n); this.stopRun(); this.setTime(Date.now(), 1.6); this.toLive = true; }
  run(on = !this.S.running) {
    const { S } = this; if (on && S.mode !== 'explore') this.setMode('explore', { stay: S.mode === 'tour' || this.isDome() }); S.running = on; S.live = false; this.glide = null; if (on && (S.ms > S.night.to - 60e3 || S.ms < S.night.from)) S.ms = S.night.from;
    $('run-btn').querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play'); $('run-btn').title = say(on ? 'view.stop' : 'view.run'); $('run-btn').setAttribute('aria-label', $('run-btn').title); this.wake(1000);
  }
  stopRun() { if (this.S.running) this.run(false); this.toLive = false; }
  #time(dt) {
    const { S } = this, g = this.glide;
    if (g) { g.t = Math.min(1, g.t + dt / g.dur); S.ms = lerp(g.from, g.to, g.linear ? lerp(g.t, ease(g.t), .35) : ease(g.t)); if (g.t >= 1) { S.ms = g.to; this.glide = null; if (this.toLive) { this.toLive = false; S.live = true; } } this.wake(300); }
    else if (S.running) { S.ms += dt * SPEED; this.wake(300); if (S.ms >= S.night.to) { S.ms = S.night.to; this.run(false); } }
    else if (S.live) S.ms = Date.now(); else S.ms += dt;
    this.#place();
  }
  /** Puts everything where it belongs at this place and moment. */
  #place() { const { S } = this; S.m = frame(S.place, S.ms); S.solar = solarSystem(S.place, S.ms, S.m); if (S.fade.eqgrid > .005 || !S.eqd) S.eqd = equatorOfDate(S.place, S.ms); }

  // ---- the camera
  /** The view that puts a target in frame: wide shots leave room for the horizon, close ones center it. */
  viewOf(target, fov, off) {
    const { S } = this; let v = typeof target === 'string' ? S.solar[target].eq : target; if (off) v = unit([v[0] + off[0], v[1] + off[1], v[2] + off[2]]);
    const [az, alt] = toAzAlt(lifted(apply(S.m, v))), shift = off ? 0 : clamp(alt - fov * .36, -fov * .2, fov * .22) * smooth(18, 36, fov); return { az, alt: clamp(alt - shift, -89, 90), fov };
  }
  flyTo(to, { seconds, then, anchor = null } = {}) {
    const { cam, S } = this, view = typeof to === 'function' ? to : () => to, from = { az: cam.az, alt: cam.alt, fov: cam.fov }; this.zooming = null; this.coast = null; this.anchor = null;
    if (S.still) { Object.assign(cam, view()); this.anchor = anchor; then?.(); this.wake(600); return 0; }
    const s = seconds ?? flightTime(from, view()); this.trip = { path: flight(from, view), t: 0, dur: s * 1000, then, anchor }; this.wake(s * 1000 + 300); return s;
  }
  domeView() { const { S, free } = this, tight = free.w < 520; return { az: S.place.lat < 0 ? 0 : 180, alt: 90, fov: tight ? 194 : 199 }; }
  isDome() { return this.cam.fov > 170 && this.cam.alt > 80; }
  dome() { if (this.S.mode !== 'explore') this.setMode('explore', { stay: true }); if (this.isDome() || this.toDome) { this.toDome = false; this.flyTo(this.#ground(this.cam.az)); } else { this.toDome = true; this.flyTo(this.domeView(), { then: () => { this.toDome = false; } }); } }
  #ground(az) { return { az, alt: 27, fov: 76 }; }
  zoom(f) { if (this.S.mode === 'tour') this.player.toggle(false); this.#zoomBy(f, null); this.#used(); }
  #zoomBy(f, at) {
    const { cam } = this; this.trip = null; this.coast = null; const from = this.zooming ? this.zooming.fov : cam.fov, anchored = this.anchor && this.anchor.target; if (anchored) at = null;
    const down = this.zooming?.down || (f < 1 ? this.#descent(at) : null); this.zooming = { fov: clamp(from * f, .004, 200), at, dir: at && !down && cam.unproject(...at), down }; this.wake(800);
  }
  /** From the whole-sky dome, zooming in sinks toward whatever is under the pointer and turns to face it. */
  #descent(at) { const { cam } = this, q = smooth(112, 192, cam.fov); if (cam.alt < 62 || q < .1) return null; const [az, alt] = at ? toAzAlt(cam.unproject(...at)) : [cam.az, 40]; return { q, az: cam.az, alt: cam.alt, turn: ((az - cam.az + 540) % 360) - 180, to: clamp(alt, 18, 86) }; }
  #sink(d) { const { cam } = this, s = clamp(smooth(112, 192, cam.fov) / d.q, 0, 1); cam.alt = lerp(d.to, d.alt, s); cam.az = d.az + d.turn * (1 - s); cam.update(); return s > 0; }
  /** How far down you may look: the wider the view, the higher it has to point, until the whole sky is a dome. */
  #level() { const { cam, S } = this; if (S.layers.land) { const lo = lerp(-12, 90, smooth(112, 192, cam.fov)); if (cam.alt < lo) cam.alt = lo; } cam.update(); }
  /** After the viewer has moved the camera: a narrow view stays on its patch of sky. */
  #settle() {
    const { S, cam } = this; if (cam.fov > LEVEL) { this.anchor = null; return; } const eq = apply(transpose(S.m), dropped(cam.f)); let target = eq, off = null;
    if (S.chosen?.kind === 'body') { const b = S.solar[S.chosen.name].eq; if (angle(b, eq) < cam.fov * 1.5) { target = S.chosen.name; off = eq.map((v, i) => v - b[i]); } } this.anchor = { target, off, held: true };
  }
  #move(dt) {
    const { cam, S } = this;
    if (this.trip) { const q = this.trip; q.t = Math.min(1, q.t + dt / q.dur); Object.assign(cam, q.path(q.t)); if (q.t >= 1) { this.trip = null; this.anchor = q.anchor; q.then?.(); } }
    else if (this.zooming) {
      const z = this.zooming, k = 1 - Math.exp(-dt / 95); cam.fov = Math.exp(lerp(Math.log(cam.fov), Math.log(z.fov), k)); if (Math.abs(Math.log(cam.fov / z.fov)) < .002) { cam.fov = z.fov; this.zooming = null; } cam.update();
      if (z.down) { if (!this.#sink(z.down)) { z.down = null; if (z.at) z.dir = cam.unproject(...z.at); } } else if (z.dir) cam.hold(z.dir, ...z.at); if (!this.anchor || this.anchor.held) { this.#level(); this.#settle(); } this.wake(200); if (S.chosen) this.#closer();
    } else if (this.coast) { const c = this.coast, f = Math.exp(-dt / 210); cam.az += c.az * dt; cam.alt += c.alt * dt; this.#level(); c.az *= f; c.alt *= f; if (Math.hypot(c.az, c.alt) < cam.fov * 2e-5) this.coast = null; this.#settle(); this.wake(200); }
    if (this.anchor && !this.trip && !this.grab) { const a = this.anchor; Object.assign(cam, this.viewOf(a.target, cam.fov, a.held ? a.off || [0, 0, 0] : null)); }
    const F = cam.free, T = this.free, k = this.snap ? 1 : 1 - Math.exp(-dt / 170); for (const q of ['x', 'y', 'w', 'h']) { if (Math.abs(F[q] - T[q]) > .4) { F[q] += (T[q] - F[q]) * k; this.wake(150); } else F[q] = T[q]; } this.snap = false; cam.update();
  }
  /** Works out which part of the window is free for the sky, and where labels must not go. */
  layout() {
    const w = this.app.clientWidth, h = this.app.clientHeight; if (!w || !h) return; const wide = w >= 1000, head = wide ? 60 : 54, foot = wide ? 88 : 80, box = id => { const e = $(id); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
    const panel = ['intro', 'tour', 'card', 'end'].map(box).find(Boolean); let f = { x: 0, y: wide ? 0 : 20, w, h: h - foot - (wide ? 14 : 60) };
    if (panel && panel.width < w * .72) { const low = h < 520 ? 14 : -22; f = { x: panel.right + 8, y: head + low, w: w - panel.right - 8, h: h - foot - head - low - 20 }; } else if (panel) { f = { x: 0, y: head, w, h: Math.max(120, panel.top - head - 6) }; document.documentElement.style.setProperty('--sheet', Math.round(h - foot - panel.top) + 'px'); }
    this.free = f; const keep = []; for (const r of [panel, ...['.where', 'nav', 'footer', '.zoom', '#facing', '#resume-btn', '#hint', '#layers'].map(q => { const e = document.querySelector(q); return e && !e.hidden ? e.getBoundingClientRect() : null; })]) if (r && r.width) keep.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]); if (panel && f.x) keep.push([0, 0, panel.right + 10, h]); this.S.keepOut = keep; this.wake(400);
  }
  resize() {
    const w = this.app.clientWidth, h = this.app.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2); Object.assign(this.cam, { w, h, dpr: dpr * this.quality }); this.layout(); this.R?.resize(w, h, this.cam.dpr); this.labels.resize(w, h, dpr); this.snap = this.S.mode === 'loading'; this.wake(400);
  }

  // ---- what is lit up and pointed at
  light({ glow = [], sketch = [], trace = false, quiet = 0, bare = 0, trail = null, focus = null, name = '', meteors = null, scene = null, point = null, delay = 0, ring = true }) {
    const { S, cat } = this, cue = S.now + delay * 1000; let item = null;
    if (focus) item = typeof focus === 'object' ? focus : S.solar[focus] ? { kind: 'body', name: focus, title: NAMES.bodies[focus].name } : focus === 'peg51' ? cat.star(113357) : cat.deepById.get(focus) || cat.byId.get(focus) || cat.named(focus);
    this.want = { glow: new Set(glow), sketch: new Set(sketch), quiet: quiet ? 1 : 0, bare: bare ? 1 : 0, scene, cue, trace, ring: item && ring ? 1 : 0 };
    for (const id of glow) S.trace.set(id, trace ? 0 : 1);
    if (name && !item) item = { kind: 'spot', eq: null, name }; if (item?.kind === 'spot') this.want.ring = 0;
    S.focus = item; S.focusName = name || item?.title || item?.name || ''; S.ring = 0; if (trail) S.trail = { pts: trail, alpha: 0, drawn: 0 }; this.want.trail = !!trail; S.showers = meteors; this.aim = point; this.wake(1500);
  }
  point(target) { this.aim = target; this.want.cue = Math.min(this.want.cue ?? 0, this.S.now); this.wake(1500); }
  dirOf(t) { return typeof t === 'string' ? this.S.solar[t].dir : lifted(apply(this.S.m, t)); }
  #ease(dt) {
    const { S, want: W } = this, F = S.fade, L = S.layers, tour = S.mode === 'tour', round = S.mode === 'intro' || S.mode === 'end', cued = S.now >= (W.cue || 0);
    const go = (v, to, tau) => { const d = to - v; if (Math.abs(d) < .004) return to; this.wake(120); return S.still ? to : v + d * (1 - Math.exp(-dt / tau)); };
    const off = S.tour?.daylightOff && (tour || round) ? 0 : 1;
    S.day = go(S.day, W.scene?.day ?? (L.day ? off : 0), 620); S.city = go(S.city, W.scene?.city ?? (round ? 0 : S.cityOwn), 620); S.quiet = go(S.quiet, round ? .85 : W.quiet || 0, 380); S.bare = go(S.bare, W.bare || 0, 380);
    for (const k in F) F[k] = go(F[k], k === 'eqgrid' && W.scene?.eqgrid ? W.scene.eqgrid : round && (k === 'names' || k === 'starNames' || k === 'deep') ? 0 : L[k] ? 1 : 0, 320);
    const map = (m, set, tau, ready) => { for (const id of set) if (ready && !m.has(id)) m.set(id, 0); for (const [id, v] of m) { const n = go(v, set.has(id) && ready ? 1 : 0, tau); n <= 0 && !set.has(id) ? m.delete(id) : m.set(id, n); } };
    map(S.glow, W.glow || new Set(), 300, true); map(S.sketch, W.sketch || new Set(), 900, S.now > (W.cue || 0) + (W.trace ? 1500 : 200));
    if (W.trace && cued) for (const id of W.glow) { const t = S.still ? 1 : clamp((S.now - W.cue) / 2300, 0, 1); if (S.trace.get(id) !== 1) { S.trace.set(id, t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2); this.wake(120); } }
    S.ring = go(S.ring, cued ? W.ring || 0 : 0, 260);
    if (S.trail) { const T = S.trail; T.alpha = go(T.alpha, W.trail && cued ? 1 : 0, 260); if (W.trail && cued) { T.drawn = S.still ? 1 : Math.min(1, T.drawn + dt / 2400); if (T.drawn < 1) this.wake(120); } if (!W.trail && T.alpha <= 0) S.trail = null; }
    if (S.route) { const R = S.route; R.alpha = go(R.alpha, round ? 1 : 0, 340); R.drawn = round ? (S.still ? 1 : Math.min(1, R.drawn + (R.alpha > .3 ? dt / 2600 : 0))) : R.alpha <= .02 ? 0 : R.drawn; if (round && R.drawn < 1) this.wake(120); }
    const P = S.pointer; if (this.aim && cued) {
      const to = this.dirOf(this.aim); if (P.alpha < .03) { const far = angle(to, this.cam.f); P.dir = S.still || far < .01 ? to : slerp(to, this.cam.f, Math.min(1, this.cam.fov * .32 / Math.max(far, this.cam.fov * .32))); } P.alpha = go(P.alpha, 1, 260);
      if (angle(P.dir, to) > this.cam.fov * 2e-4) { P.dir = S.still ? to : slerp(P.dir, to, 1 - Math.exp(-dt / 330)); this.wake(120); } else P.dir = to;
    } else P.alpha = go(P.alpha, 0, 180);
    if (S.focus?.kind === 'spot') S.focus.eq = typeof this.spotAt === 'string' ? S.solar[this.spotAt].eq : this.spotAt;
  }

  // ---- the tour
  show(stop, b, length) {
    const { S } = this, first = this.shown !== stop; this.shown = stop; this.beat = b; this.stopRun(); this.strip.follow(stop.eq ? stop.body || stop.eq : null); if (first) this.#preload(stop); const fly = this.#go(b, stop);
    if (b.run) { S.live = false; if (S.still) S.ms = b.run; else { if (Math.abs(S.ms - stop.ms) > 20 * 60e3) S.ms = stop.ms; this.glide = { from: S.ms, to: b.run, t: 0, dur: Math.max(5000, length - 1200), linear: true }; } }
    this.spotAt = b.point || b.see; this.light({ glow: b.glow, sketch: b.sketch, trace: b.trace, quiet: b.quiet, bare: b.bare, trail: b.trail, focus: b.close ? null : b.focus, name: b.close ? '' : b.name, meteors: b.meteors, scene: b.scene, point: b.point, delay: fly * .72 });
  }
  /** Flies to a beat's view while the clock moves to its time. Both arrive together, or the view would miss a sky that is still turning. */
  #go(b, stop) {
    const { S, cam } = this, view = this.#beatView(b), when = b.at ?? stop.ms, s = S.still ? 0 : Math.max(flightTime(cam, view()), !b.run && Math.abs(when - S.ms) > 45e3 ? 2.2 : 0);
    this.flyTo(view, { seconds: s, anchor: b.see && b.fov < LEVEL ? { target: b.see } : null }); if (!b.run) { this.setTime(when, s); if (S.still) Object.assign(cam, view()); } return s;
  }
  #beatView(b) {
    if (b.look) return b.look; if (!b.trail) return () => this.viewOf(b.see, b.fov);
    if (b.scene?.eqgrid) return () => { const at = b.trail.map(p => this.S.altAz(p)), top = Math.max(...at.map(p => p[1])) + 7, turn = ((at[0][0] - at.at(-1)[0] + 540) % 360) - 180; return { az: at.at(-1)[0] + turn * .4, alt: top / 2 - 3, fov: clamp(top + 9, 50, 100) }; }; // the way down to the horizon belongs in this one
    // A hop from star to star has to fit in the picture as a whole.
    const all = [...b.trail, ...(b.glow || []).flatMap(id => (this.cat.byId.get(id) || this.cat.asterisms.find(q => q.id === id)).stars.map(s => s.eq))]; let a = all[0], z = a, far = 0;
    for (const p of all) for (const q of all) { const w = angle(p, q); if (w > far) { far = w; a = p; z = q; } } const mid = slerp(a, z, .5), half = Math.max(...all.map(p => angle(p, mid)));
    return () => { const [az, alt] = toAzAlt(lifted(apply(this.S.m, mid))); return { az, alt, fov: clamp(half * 2.4, 40, 84) }; };
  }
  resumeView() { if (this.beat && this.S.mode === 'tour') this.#go(this.beat, this.shown); }
  /** Fetches the pictures of a stop and of the one after it, so that they are there when the view arrives. */
  #preload(stop) {
    if (!this.R) return; const { S, cat, R } = this, all = S.tour.stops, near = [stop, all[all.indexOf(stop) + 1]].filter(Boolean);
    for (const s of near) for (const b of s.beats) { for (const id of b.sketch || []) { const a = cat.byId.get(id)?.art; if (a) R.picture(a.url); } if (!b.close) continue; if (typeof b.see === 'string') { R.picture(`img/bodies/${b.see.toLowerCase()}.webp`, true); if (b.see === 'Saturn') R.picture('img/bodies/saturn-rings.png'); } else { const d = cat.deep.find(q => q.img && angle(q.eq, b.see) < .2); if (d) R.picture(`img/deep/${d.img}.webp`); } }
  }

  setMode(mode, { stay = false } = {}) {
    const { S } = this, was = S.mode; S.mode = mode; document.body.dataset.mode = mode; if (was === 'tour' && mode !== 'tour') { this.player.quit(); this.ui.leftTour(); } if (mode !== 'explore' && S.chosen) this.select(null);
    for (const id of ['loading', 'intro', 'tour', 'end']) $(id).hidden = id !== mode; $('resume-btn').hidden = mode !== 'explore'; if (mode !== 'explore') $('hint').hidden = true;
    if (mode === 'intro' || mode === 'end') { this.stopRun(); this.light({}); S.route = { alpha: S.route?.alpha || 0, drawn: mode === 'end' ? 1 : 0, hover: -1, stops: S.tour.stops }; this.setTime(S.tour.start, was === 'loading' ? 0 : 2.4); if (was === 'loading') { this.anchor = null; Object.assign(this.cam, this.domeView()); } else this.flyTo(this.domeView()); this.strip.follow(null); if (mode === 'end') $('end-title').focus({ preventScroll: true }); $(mode).scrollTop = 0; }
    if (mode === 'explore') { if (!stay && (this.isDome() || was === 'intro' || was === 'end')) { const s = S.tour.stops.find(q => q.eq); this.flyTo(this.#ground(s ? S.altAz(s.body || s.eq)[0] : 180)); } if (!this.hinted) { this.hinted = true; $('hint').textContent = say(matchMedia('(pointer: coarse)').matches ? 'view.hintTouch' : 'view.hint'); $('hint').hidden = false; this.hintEnds = S.now + 11000; } }
    this.layout();
  }

  // ---- choosing something
  select(o, fly = false) {
    const { S } = this; if (o && S.mode !== 'explore') this.setMode('explore', { stay: true }); S.chosen = o; S.closer = false; if (o && !$('hint').hidden) $('hint').hidden = true; const figure = o && (o.kind === 'constellation' || o.kind === 'asterism');
    this.light(o ? { focus: o, name: o.title || o.name, glow: figure ? [o.id] : [], sketch: o.kind === 'constellation' ? [o.id] : [], ring: !figure } : {}); this.ui.card(o); this.cardAt = S.ms; this.strip.follow(o ? targetOf(o) : null); this.layout(); if (o && fly) this.lookAt(o); if (o) $('card-title').focus({ preventScroll: true });
  }
  lookAt(o) {
    const { S, cam } = this, t = targetOf(o), soon = this.glide ? this.glide.to : S.ms, at = () => S.altAz(t), figure = o.kind === 'constellation' || o.kind === 'asterism', fov = figure ? clamp(o.span * 2.9, 34, 84) : cam.fov > 100 || cam.fov < 25 ? 58 : cam.fov;
    if (S.layers.land && at()[1] < 1 && Math.abs(soon - S.ms) < 60e3) { this.flyTo({ az: at()[0], alt: 20, fov: 70 }); return; } this.flyTo(() => this.viewOf(t, fov), { anchor: { target: t } });
  }
  near() { const { S, cam } = this, o = S.chosen; if (!o) return; const t = targetOf(o); if (S.closer) { S.closer = false; const fov = Math.max(this.before || 58, 40); this.flyTo(() => this.viewOf(t, fov), { anchor: { target: t } }); } else { S.closer = true; this.before = Math.min(cam.fov, 100); const fov = closeUp(o, S); this.flyTo(() => this.viewOf(t, fov), { anchor: { target: t } }); } this.ui.nearText(); }
  #closer() { const { S, cam } = this, close = cam.fov < closeUp(S.chosen, S) * 2.2; if (close !== S.closer) { S.closer = close; this.ui.nearText(); } }

  // ---- switches
  setLayer(k, on) { this.S.layers[k] = on; this.save(); this.wake(900); this.ui.sync(); } setCity(v) { this.S.cityOwn = v; this.save(); this.wake(900); } setRed(on) { this.S.red = on; setInk(on); document.documentElement.classList.toggle('red', on); this.strip.draw(); this.wake(400); }
  save() { const { S } = this, { name, ko, lat, lon, zone, custom, mine, near } = S.place; store.set({ place: S.guessed ? undefined : { name, ko, lat, lon, zone, custom, mine, near }, layers: S.layers, city: S.cityOwn }); }

  // ---- the viewer's hands
  #used() { if (!$('hint').hidden) this.hintEnds = Math.min(this.hintEnds, this.S.now + 1800); }
  #take() { this.trip = null; this.zooming = null; this.coast = null; if (this.S.mode === 'tour') this.player.toggle(false); }
  #listen() {
    const c = $('sky'), { cam, fingers, S } = this, place = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, mid = () => { const p = [...fingers.values()]; return [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])]; };
    let from = null, track = [], pinch = null;
    c.addEventListener('pointerdown', e => {
      if (e.button) return; const p = place(e); try { c.setPointerCapture(e.pointerId); } catch { } fingers.set(e.pointerId, p); this.coast = null; track = [];
      if (fingers.size === 1) from = { p, t: e.timeStamp, touch: e.pointerType !== 'mouse', moved: false }; if (fingers.size === 2) { this.#take(); from && (from.moved = true); const [x, y, d] = mid(); pinch = { d, fov: cam.fov, down: this.#descent([x, y]) }; this.grab = cam.unproject(x, y); }
    });
    c.addEventListener('pointermove', e => {
      const p = place(e); if (!fingers.has(e.pointerId)) { if (e.pointerType === 'mouse') this.#hover(p); return; } fingers.set(e.pointerId, p);
      if (fingers.size === 2 && pinch) { const [x, y, d] = mid(); cam.fov = clamp(pinch.fov * pinch.d / Math.max(d, 20), .004, 200); cam.update(); if (pinch.down) { if (!this.#sink(pinch.down)) { pinch = { d, fov: cam.fov, down: null }; this.grab = cam.unproject(x, y); } } else cam.hold(this.grab, x, y); this.#level(); if (S.chosen) this.#closer(); this.#used(); this.wake(300); return; }
      if (fingers.size !== 1 || !from) return; if (!from.moved) { if (Math.hypot(p[0] - from.p[0], p[1] - from.p[1]) < (from.touch ? 9 : 4)) return; from.moved = true; this.#take(); this.anchor = null; this.grab = cam.unproject(...p); this.#used(); }
      cam.hold(this.grab, ...p); this.#level(); track.push([e.timeStamp, cam.az, cam.alt, ...p]); while (track.length > 2 && e.timeStamp - track[0][0] > 90) track.shift(); this.wake(300);
    });
    const up = e => {
      if (!fingers.has(e.pointerId)) return; const p = fingers.get(e.pointerId); fingers.delete(e.pointerId); pinch = null;
      if (fingers.size === 1) { this.grab = cam.unproject(...[...fingers.values()][0]); track = []; return; } this.grab = null; if (!from) return;
      if (!from.moved) { if (e.type === 'pointerup') this.#click(...p, from.touch); } else { this.#settle(); const a = track[0], b = track.at(-1); if (a && b && b[0] > a[0] && e.timeStamp - b[0] < 60 && !S.still) { const cap = cam.fov * .0032, v = [((b[1] - a[1] + 540) % 360 - 180) / (b[0] - a[0]), (b[2] - a[2]) / (b[0] - a[0])], dx = Math.abs(b[3] - a[3]), dy = Math.abs(b[4] - a[4]); if (dx > dy * 3) v[1] = 0; else if (dy > dx * 3) v[0] = 0; if (Math.hypot(...v) > cam.fov * 1.2e-4) this.coast = { az: clamp(v[0], -cap, cap), alt: clamp(v[1], -cap, cap) }; } } from = null; this.wake(500);
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); if (S.mode === 'tour') this.player.toggle(false); this.#zoomBy(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 30 : 1), -140, 140) * (e.ctrlKey ? .009 : .0021)), place(e)); this.#used(); }, { passive: false });
    c.addEventListener('webglcontextlost', e => { e.preventDefault(); this.R = null; }); c.addEventListener('webglcontextrestored', () => { try { this.#build(); this.resize(); } catch (err) { console.warn(err); } });
    document.addEventListener('keydown', e => this.#key(e)); new ResizeObserver(() => this.resize()).observe(this.app); const seen = new ResizeObserver(() => this.layout()); for (const id of ['intro', 'tour', 'card', 'end']) seen.observe($(id));
    document.fonts?.addEventListener?.('loadingdone', () => { this.labels.forget(); this.wake(300); }); document.addEventListener('visibilitychange', () => { this.last = performance.now(); this.wake(600); });
  }
  #hover(p) { const { S } = this; const i = this.labels.stopAt(...p, S); if (S.route && i !== this.over) { this.over = i; S.route.hover = i; $('sky').style.cursor = i >= 0 ? 'pointer' : ''; this.wake(200); } }
  #click(x, y, touch) {
    const { S } = this; if (!this.scene) return; const i = this.labels.stopAt(x, y, S); if (i >= 0) return this.player.start(i);
    const o = this.labels.pick(x, y, this.scene, S, this.cat, touch ? 26 : 18); if (!o && S.mode !== 'explore') return; this.select(o);
  }
  #key(e) {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return; const { S, cam } = this, sky = e.target === $('sky') || e.target === document.body, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName), k = e.key; let used = true;
    if (k === 'Escape') { if (!$('layers').hidden) this.ui.layers(false); else if (S.chosen) this.select(null); else if (S.mode === 'tour') this.setMode('explore'); else if (host) tell('close'); else used = false; }
    else if (typing) return; else if (k === '/' || k === 'f') $('find-btn').click(); else if (S.mode === 'tour' && (k === 'n' || k === 'PageDown')) this.player.next(); else if (S.mode === 'tour' && (k === 'p' || k === 'PageUp')) this.player.back();
    else if (!sky) return; else if (k === ' ') S.mode === 'tour' ? this.player.toggle() : this.run(); else if (k === '+' || k === '=') this.zoom(.7); else if (k === '-' || k === '_') this.zoom(1 / .7);
    else if (/^Arrow/.test(k)) { this.#take(); this.anchor = null; const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k]; this.coast = { az: x * cam.fov * 6e-4 / Math.max(Math.cos(cam.alt * Math.PI / 180), .25), alt: y * cam.fov * 6e-4 }; this.#used(); this.wake(900); } else used = false;
    if (used) e.preventDefault();
  }

  // ---- frames
  /** Keeps the picture at full speed for a while; at rest it needs only enough frames for the stars to twinkle. */
  wake(ms) { this.active = Math.max(this.active, performance.now() + ms); }
  start() { this.last = performance.now(); const loop = t => { requestAnimationFrame(loop); this.frame(t); }; requestAnimationFrame(loop); }
  frame(t) {
    const { S } = this, gap = t - this.last, awake = t < this.active; if (gap < 1 || (!awake && gap < (S.still ? 480 : 31))) return; this.last = t; this.tick(clamp(gap, 1, 90)); this.draw(clamp(gap, 1, 200)); if (awake && this.wasAwake && !this.locked) this.#pace(gap); this.wasAwake = awake;
  }
  /** On a slow machine, draw fewer pixels rather than fewer frames. */
  #pace(gap) { this.slow = lerp(this.slow, clamp(gap, 4, 200), .06); this.paced = (this.paced || 0) + 1; if (this.paced > 45 && this.slow > 30 && this.quality > .5) { this.quality = Math.max(.5, this.quality * .8); this.paced = 0; this.slow = 16; this.resize(); } }
  tick(dt) {
    const { S } = this; S.now += dt; S.twinkle = S.still ? 0 : 1; this.#time(dt); this.#move(dt); this.#ease(dt); this.player.tick(dt); this.strip.tick(S.ms);
    if (!$('hint').hidden && S.now > this.hintEnds) { $('hint').hidden = true; this.layout(); }
    if (S.chosen && Math.abs(S.ms - this.cardAt) > 60e3 && S.now - (this.cardDrawn || 0) > 400) { this.cardAt = S.ms; this.cardDrawn = S.now; this.ui.card(S.chosen); }
    if (S.now - (this.told || 0) > 160) { this.told = S.now; this.#facing(); }
  }
  #facing() {
    const { cam } = this, f = cam.fov, w = f >= 10 ? Math.round(f) + '°' : f >= 1 ? f.toFixed(1) + '°' : f * 60 >= 1.95 ? Math.round(f * 60) + '′' : Math.round(f * 3600) + '″', glass = f > 14 ? '' : say(f > 1.6 ? 'view.binoculars' : 'view.telescope');
    const text = this.isDome() ? say('view.whole') : (cam.alt > 78 ? say('view.up', { w }) : say('view.looking', { side: wind(cam.az), w })) + glass; if ($('facing').textContent !== text) $('facing').textContent = text;
  }
  draw(dt) {
    const { S, cat, cam, R } = this; if (!R) return; const sc = this.scene = compose(S, cat, cam); R.draw(sc, S.red); this.labels.draw(sc, S, cat, dt);
    if (!this.faint && sc.limit > 6.1 && S.mode !== 'loading') { this.faint = loadFaint().then(list => { this.R?.addStars('faint', list); this.wake(400); }).catch(() => { setTimeout(() => { this.faint = null; }, 15000); }); }
  }
}

/** A first guess at where the viewer is, from the browser's time zone alone. */
function guessPlace(cat) {
  let zone = ''; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { } const hit = cat.zones[zone];
  if (hit) { const [lat, lon, name, ko] = hit, near = cat.nearest(lat, lon), same = cat.places.find(p => p.name === name && Math.abs(p.lat - lat) < 1 && Math.abs(p.lon - lon) < 1); return same || (near.km < 60 ? near.place : { name, ko, region: '', lat, lon, zone }); }
  const off = new Date().getTimezoneOffset(), town = name => cat.places.find(p => p.name === name); if (!off) return town(KO ? 'Seoul' : 'London'); // a browser that keeps its time zone to itself says UTC
  return cat.nearest(40, clamp(-off / 4, -180, 180)).place;
}

async function start() {
  const bar = v => { $('loading-bar').style.width = Math.round(v * 100) + '%'; }, now = key => { $('loading-text').textContent = say('loading.' + key); }, pause = () => new Promise(r => setTimeout(r));
  try {
    const cat = await loadCatalog(v => bar(v * .7)); now('dome'); await pause(); const kept = store.get();
    const app = new Planetarium(cat, kept); bar(.85); now('sky'); await Promise.race([Promise.all([500, 400].map(w => document.fonts.load(`${w} 15px ${FONT}`, KO ? '별 A' : 'A').catch(() => 0))), new Promise(r => setTimeout(r, 1500))]);
    app.free = { ...app.cam.free }; app.resize(); const own = kept.place && Number.isFinite(kept.place.lat) && Number.isFinite(kept.place.lon) && kept.place.zone ? kept.place : null; app.setPlace(own || guessPlace(cat), { guessed: !own }); bar(1);
    app.snap = true; app.layout(); app.start(); app.follow(); globalThis.planetarium = app; tell('shown');
  } catch (e) {
    console.error(e); now('failed'); $('loading-bar').parentElement.hidden = true; if (!$('retry')) { const b = document.createElement('button'); b.id = 'retry'; b.className = 'main'; b.type = 'button'; b.textContent = say('loading.again'); b.onclick = () => { b.remove(); $('loading-bar').parentElement.hidden = false; now('stars'); start(); }; $('loading').append(b); }
    tell('shown');
  }
}
if (host) { document.documentElement.classList.add('boxed'); $('leave').addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); tell('close'); }); }
start();
