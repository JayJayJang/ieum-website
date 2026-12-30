// The page around the sky: the opening program, dialogs, layer switches, the object card and the list to take outside.

import { DAY, clock, longDate, shortDate, dayMonth, dayMonthYear, zoned, whereWords, nextPhase, showers, opposition, lunarEclipse, riseSet } from './sky.js';
import { describe } from './facts.js';
import { overPlace } from './tour.js';
import { KO, NAMES, cap, placeName, t } from './words.js';

const $ = id => document.getElementById(id);
const el = (tag, text, attrs = {}) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const k in attrs) k in e ? e[k] = attrs[k] : e.setAttribute(k, attrs[k]); return e; };
const LAYERS = ['lines', 'names', 'figures', 'starNames', 'deep', 'milky', 'land', 'day', 'azgrid', 'eqgrid', 'ecliptic'];
const PLACES = KO ? ['Seoul', 'Busan', 'Jeju', 'Sydney', 'Tromsø', 'Mauna Kea', 'South Pole'] : ['Seoul', 'Boston', 'London', 'Sydney', 'Tromsø', 'Mauna Kea', 'South Pole'];
export const stopped = s => !s || /[.?!]$/.test(s) ? s : s + '.';

export class UI {
  constructor(app) {
    this.app = app; const { S } = app, open = d => { d.showModal(); const q = d.querySelector('input:not([type=date])'); if (q && !matchMedia('(pointer: coarse)').matches) { q.focus(); q.select?.(); } }; // on a touch screen the keyboard would cover the rest
    for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
    $('start-btn').onclick = () => app.player.start(0); $('explore-btn').onclick = () => app.setMode('explore'); $('resume-btn').onclick = () => app.player.start(Math.max(0, app.player.stop), Math.max(0, app.player.beat));
    $('again-btn').onclick = () => app.setMode('intro'); $('copy-btn').onclick = () => this.copy();
    $('find-btn').onclick = () => { this.find(''); $('find-input').value = ''; open($('find')); }; $('find-input').oninput = e => this.find(e.target.value); this.keys($('find-input'), $('find-list'));
    $('place-btn').onclick = $('other-btn').onclick = () => { this.places(''); $('places-input').value = ''; $('lat').value = +S.place.lat.toFixed(2); $('lon').value = +S.place.lon.toFixed(2); open($('places')); }; $('places-input').oninput = e => this.places(e.target.value); this.keys($('places-input'), $('places-list'));
    $('mine-btn').onclick = $('places-mine').onclick = () => this.mine();
    $('coords-btn').onclick = () => { const la = $('lat').valueAsNumber, lo = $('lon').valueAsNumber; if (!(Math.abs(la) <= 90 && Math.abs(lo) <= 180)) { $('places-note').textContent = t('places.range'); return; } app.goCoordinates(la, lo); $('places').close(); };
    $('date-btn').onclick = () => { this.dates(); open($('dates')); }; $('date-input').onchange = e => { const [y, m, d] = e.target.value.split('-').map(Number); if (y >= 1900 && y <= 2100) app.setDate(y, m, d); this.dates(); }; $('day-before').onclick = () => { app.stepNight(-1); this.dates(); }; $('day-after').onclick = () => { app.stepNight(1); this.dates(); }; $('tonight-btn').onclick = () => { app.goTonight(); $('dates').close(); };
    $('layers-btn').onclick = () => this.layers($('layers').hidden); $('credits-btn').onclick = () => { this.layers(false); $('credits').showModal(); };
    $('layer-list').replaceChildren(...LAYERS.map(k => { const l = el('label', null, { className: 'switch' }), i = el('input', null, { type: 'checkbox', id: 'layer-' + k, checked: S.layers[k] }); i.onchange = () => app.setLayer(k, i.checked); l.append(i, el('span', t('layers.' + k))); return l; }));
    $('city').oninput = e => app.setCity(e.target.value / 100); $('red').onchange = e => app.setRed(e.target.checked);
    $('full-btn').onclick = () => { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); p?.catch?.(() => { $('full-btn').hidden = true; }); }; if (!document.fullscreenEnabled) $('full-btn').hidden = true;
    $('card-close').onclick = () => app.select(null); $('card-near').onclick = () => app.near(); $('card-time').onclick = () => this.whenUp?.();
    $('zoom-in').onclick = () => app.zoom(.5); $('zoom-out').onclick = () => app.zoom(2); $('dome-btn').onclick = () => app.dome(); $('now-btn').onclick = () => app.goNow(); $('run-btn').onclick = () => app.run();
    // A list that goes on below its edge fades out there.
    const lists = ['stops', 'end-list', 'tour-beats', 'card'].map($), more = () => { for (const e of lists) { e.classList.toggle('more', e.scrollHeight - e.clientHeight > 6 && e.scrollTop + e.clientHeight < e.scrollHeight - 6); e.classList.toggle('past', e.scrollTop > 6 && e.clientHeight > 150); } }, seen = new ResizeObserver(more); for (const e of lists) { e.addEventListener('scroll', more, { passive: true }); seen.observe(e); } this.more = more;
    document.addEventListener('pointerdown', e => { if (!$('layers').hidden && !e.target.closest('#layers, #layers-btn')) this.layers(false); });
  }
  layers(show) { $('layers').hidden = !show; $('layers-btn').setAttribute('aria-expanded', show); if (show) this.sync(); }
  sync() { const { S } = this.app; for (const k of LAYERS) $('layer-' + k).checked = S.layers[k]; $('city').value = Math.round(S.cityOwn * 100); $('red').checked = S.red; }
  /** Arrow keys and Enter for a search box and its list. */
  keys(input, list) {
    input.addEventListener('keydown', e => {
      if (e.isComposing) return; const all = [...list.querySelectorAll('button')], i = all.findIndex(b => b.classList.contains('on'));
      if (e.key === 'Enter') { e.preventDefault(); (all[i] || all[0])?.click(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[i]?.classList.remove('on'); const n = all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]; n?.classList.add('on'); n?.scrollIntoView({ block: 'nearest' }); }
    });
  }

  // ---- opening and closing
  header() { const { S } = this.app, zone = S.place.zone; $('place-name').textContent = cap(placeName(S.place)); $('date-name').textContent = shortDate(S.night.start, zone, zoned(S.night.start, zone).y !== new Date().getFullYear()); }
  intro() {
    const { S } = this.app, tour = S.tour, zone = S.place.zone;
    $('intro-title').textContent = t('intro.' + (S.today ? 'tonight' : 'night') + (S.place.mine ? 'Mine' : ''), { place: overPlace(S.place), date: dayMonth(S.night.start, zone) }); $('intro-text').textContent = S.summary;
    $('intro-note').textContent = t('intro.length', { n: tour.stops.filter(s => s.number).length, m: Math.round(tour.seconds / 60) });
    this.spot(S.guessed ? t('intro.guess', { place: placeName(S.place) }) : ''); $('mine-btn').hidden = !!S.place.mine;
    $('stops').replaceChildren(...tour.stops.map((s, i) => { const li = el('li'), b = el('button', null, { type: 'button' }); b.append(el('b', s.number || ''), el('time', clock(s.ms, zone)), el('span', s.title)); b.onclick = () => this.app.player.start(i); b.onpointerenter = b.onfocus = () => { if (S.route) S.route.hover = i; }; b.onpointerleave = b.onblur = () => { if (S.route) S.route.hover = -1; }; li.append(b); return li; }));
    $('resume-btn').textContent = t('tour.start');
  }
  leftTour() { $('resume-btn').textContent = t('tour.return'); }
  end() {
    const { S } = this.app, z = S.place.zone, sights = S.tour.stops.filter(s => s.eq); $('end-text').textContent = S.tour.daylightOff ? t('end.daylight') : t('end.text', { date: longDate(S.night.start, z), place: S.place.custom ? t('end.here') : placeName(S.place) });
    $('end-list').replaceChildren(...sights.map(s => { const li = el('li'), d = el('div', s.title); d.append(el('span', [s.where, s.outside || s.tag].map(stopped).filter(Boolean).join(' '))); li.append(el('time', clock(s.ms, z)), d); return li; })); $('copy-btn').textContent = t('end.copy');
  }
  copy() {
    const { S } = this.app, z = S.place.zone, text = [`${longDate(S.night.start, z)}, ${placeName(S.place)}`, S.summary, '', ...S.tour.stops.filter(s => s.eq).map(s => `${clock(s.ms, z)}  ${s.title}: ${[s.lower, s.outside || s.tag].map(stopped).filter(Boolean).join(' ')}`)].join('\n'), b = $('copy-btn');
    const done = ok => { b.textContent = t(ok ? 'end.copied' : 'end.blocked'); setTimeout(() => { b.textContent = t('end.copy'); }, 2500); }; try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch { done(false); }
  }

  // ---- the visitor's own place
  spot(text) { $('spot-note').textContent = text; $('spot-note').hidden = !text; }
  async mine() {
    if (this.asking) return; const buttons = [$('mine-btn'), $('places-mine')], say = key => { this.spot(t('mine.' + key)); $('places-note').textContent = t('mine.' + key); };
    this.asking = true; buttons.forEach(b => b.setAttribute('aria-disabled', true)); say('wait');
    const result = await this.app.locate(); this.asking = false; buttons.forEach(b => b.removeAttribute('aria-disabled'));
    if (result === 'found') { if ($('places').open) $('places').close(); if (this.app.S.mode === 'intro') $('intro-title').focus({ preventScroll: true }); } else if (result !== 'picked') say(result);
  }

  // ---- finding things
  find(q) {
    const { cat } = this.app, list = $('find-list'), found = q.trim() ? cat.find(q, 9) : this.suggestions(); if (!found.length) { list.replaceChildren(el('li', t('find.none', { q: q.trim() }), { className: 'none' })); return; }
    list.replaceChildren(...found.map(r => { const li = el('li'), b = el('button', r.label, { type: 'button' }); b.append(el('span', `${cap(r.sub)}. ${this.status(r.item)}`)); b.onclick = () => { $('find').close(); this.app.select(r.item, true); }; li.append(b); return li; })); if (q.trim()) list.querySelector('button')?.classList.add('on');
  }
  suggestions() { const { S, cat } = this.app, ids = S.tour.stops.map(s => s.body).filter(Boolean), extra = ['Orion', 'Pleiades', 'Andromeda Galaxy', 'Sirius', 'Southern Cross', 'Summer Triangle', 'Scorpius']; return [...new Set([...ids, 'Moon', 'Venus', 'Jupiter', 'Saturn', 'Mars'])].concat(extra).map(n => cat.find(n, 1)[0]).filter(Boolean).filter((r, i, a) => a.findIndex(o => o.item === r.item || o.label === r.label) === i).sort((a, b) => (this.height(b.item) > 0) - (this.height(a.item) > 0)).slice(0, 8); }
  height(o) { return this.app.S.altAz(o.kind === 'body' ? o.name : o.eq)[1]; }
  status(o) { const { S } = this.app, target = o.kind === 'body' ? o.name : o.eq, h = S.altAz(target); if (h[1] > 0) return t('find.now', { where: whereWords(h) }); if (typeof target === 'string') { const r = riseSet(target, S.place, 1, S.ms, 1); if (r) return t('find.rises', { time: clock(r, S.place.zone) }); } return t('find.below'); }

  // ---- places and dates
  places(q) {
    const { cat, S } = this.app, found = q.trim() ? cat.findPlace(q, 8) : PLACES.map(n => cat.places.find(p => p.name === n)).filter(p => p && p.name !== S.place.name).slice(0, 6), list = $('places-list'); $('places-note').textContent = t(S.guessed ? 'places.guess' : 'places.kept');
    list.replaceChildren(...(found.length ? found.map(p => { const li = el('li'), b = el('button', placeName(p), { type: 'button' }); if (p.region !== placeName(p)) b.append(el('span', p.region)); b.onclick = () => { $('places').close(); this.app.setPlace(p); }; li.append(b); return li; }) : [el('li', t('places.none'), { className: 'none' })])); if (q.trim()) list.querySelector('button')?.classList.add('on');
  }
  dates() {
    const { S } = this.app, z = zoned(S.night.start, S.place.zone), two = n => String(n).padStart(2, '0'); $('date-input').value = `${z.y}-${two(z.m)}-${two(z.d)}`; const now = Date.now(), items = [], zone = S.place.zone;
    // What peaks before noon is seen the evening before, except where the calendar date is the usual name of the night.
    const add = (ms, name, asDated) => { if (ms && ms > now - DAY / 2) items.push([ms, name, asDated]); };
    add(nextPhase(0, now), t('dates.newMoon'), true); add(nextPhase(180, now), t('dates.fullMoon')); for (const s of showers(now, zone)) if (s.days >= 0 && s.days < 120) add(now + s.days * DAY, t('dates.shower', { name: t('showers.' + s.name) }), true); for (const p of ['Mars', 'Jupiter', 'Saturn']) { const o = opposition(p, now); if (o && o - now < 420 * DAY) add(o, t('dates.opposition', { planet: NAMES.bodies[p].name })); }
    const e = lunarEclipse(now, now + 400 * DAY); if (e) add(e.peak, t(e.kind === 'total' ? 'dates.total' : 'dates.partial'));
    $('dates-list').replaceChildren(...items.sort((a, b) => a[0] - b[0]).slice(0, 7).map(([ms, name, asDated]) => { const li = el('li'), b = el('button', name, { type: 'button' }); b.append(el('span', dayMonthYear(ms, zone))); b.onclick = () => { const q = zoned(ms, zone); this.app.setDate(q.y, q.m, q.h < 12 && !asDated ? q.d - 1 : q.d); $('dates').close(); }; li.append(b); return li; }));
  }

  // ---- the card
  card(o) {
    $('card').hidden = !o; document.body.classList.toggle('card', !!o); if (!o) return; const { app } = this, { S, cat } = app, d = describe(o, S, cat); $('card-title').textContent = d.title; $('card-kind').textContent = d.kind; $('card-note').textContent = d.note; $('card-note').hidden = !d.note;
    $('card-facts').replaceChildren(...d.facts.flatMap(([k, v]) => [el('dt', k), el('dd', v)])); this.nearText(); this.more(); const b = $('card-time'), hidden = !d.up && S.layers.land; this.whenUp = null; $('card-near').hidden = hidden; b.className = hidden ? 'main' : 'plain'; b.hidden = false;
    if (!d.up && d.when) { b.textContent = t('card.when', { time: clock(d.when, S.place.zone) }); this.whenUp = () => { app.setTime(d.when, 3); app.lookAt(o); }; }
    else if (hidden) { b.textContent = t('card.through'); this.whenUp = () => { app.setLayer('land', false); app.lookAt(o); }; } else b.hidden = true;
  }
  nearText() { $('card-near').textContent = t(this.app.S.closer ? 'card.back' : 'card.closer'); }
}
