// Plays the tour: one beat of words at a time, each with its own view, highlights and pointer, on a reading timer.

import { clock } from './sky.js';
import { t } from './words.js';
import { stopped } from './ui.js';

const $ = id => document.getElementById(id);

export class Player {
  constructor(app) {
    this.app = app; this.stop = -1; this.beat = 0; this.playing = false;
    $('tour-play').onclick = () => this.toggle(); $('tour-next').onclick = () => this.next(); $('tour-back').onclick = () => this.back(); $('tour-leave').onclick = () => app.setMode('explore');
  }
  get tour() { return this.app.S.tour; }
  get active() { return this.app.S.mode === 'tour'; }

  start(stop = 0, beat = 0) { this.app.setMode('tour'); this.playing = true; this.#dots(); this.go(stop, beat); $('tour-title').focus({ preventScroll: true }); }
  quit() { this.playing = false; this.app.light({}); }

  go(stop, beat = 0) {
    const s = this.tour.stops[stop]; if (!s) return; const fresh = stop !== this.stop || !$('tour-beats').children.length; this.stop = stop; this.beat = beat = Math.min(beat, s.beats.length - 1); this.t = 0; this.turned = false; const b = s.beats[beat];
    if (fresh) {
      $('tour-title').textContent = s.title; $('tour-where').textContent = [s.where, s.tag].map(stopped).filter(Boolean).join(' '); $('tour-where').hidden = !$('tour-where').textContent;
      $('tour-when').textContent = s.number ? t('tour.stop', { n: s.number, m: this.tour.stops.filter(q => q.number).length, time: clock(s.ms, this.app.S.place.zone) }) : t(stop ? 'tour.last' : 'tour.first'); $('tour-beats').replaceChildren(...s.beats.map(q => { const p = document.createElement('p'); p.textContent = q.say; return p; }));
    }
    [...$('tour-beats').children].forEach((p, i) => p.classList.toggle('on', i === beat)); const box = $('tour-beats'), now = box.children[beat], y = now.offsetTop - box.offsetTop; const room = box.clientHeight, lead = room > 150 && now.offsetHeight + 62 < room ? 28 : 4; if (y - lead < box.scrollTop || y + now.offsetHeight > box.scrollTop + room - 34) box.scrollTo({ top: Math.max(0, y - lead), behavior: fresh || this.app.S.still ? 'auto' : 'smooth' }); this.app.ui.more();
    this.length = Math.max(4200, b.read * 1000 + 2400) + (b.run ? 3000 : 0); this.app.show(s, b, this.length); this.#buttons(); this.#progress(); this.app.layout();
  }
  next() {
    const s = this.tour.stops[this.stop]; if (this.beat < s.beats.length - 1) return this.go(this.stop, this.beat + 1); if (this.stop < this.tour.stops.length - 1) return this.go(this.stop + 1);
    this.quit(); this.app.setMode('end');
  }
  back() { if (this.beat > 0) this.go(this.stop, this.beat - 1); else if (this.stop > 0) this.go(this.stop - 1); else this.app.setMode('intro'); }
  toggle(on = !this.playing) { if (on === this.playing) return; this.playing = on; this.#buttons(); if (on) this.app.resumeView(); }
  tick(dt) {
    if (!this.active || !this.playing) return; const b = this.tour.stops[this.stop].beats[this.beat]; this.t += dt; if (b.then && !this.turned && this.t > this.length * .5) { this.turned = true; this.app.point(b.then); }
    this.#progress(); if (this.t > this.length) this.next();
  }
  #buttons() { $('tour-play').querySelector('use').setAttribute('href', this.playing ? '#i-pause' : '#i-play'); $('tour-play').setAttribute('aria-label', t(this.playing ? 'tour.pause' : 'tour.carryOn')); }
  #dots() {
    $('tour-dots').replaceChildren(...this.tour.stops.map((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.title = s.title; b.setAttribute('aria-label', t('tour.goTo', { title: s.title })); b.append(document.createElement('i')); b.onclick = () => { this.playing = true; this.go(i); }; return b; }));
  }
  #progress() {
    const s = this.tour.stops[this.stop], done = (this.beat + Math.min(1, this.t / this.length)) / s.beats.length;
    [...$('tour-dots').children].forEach((b, i) => { b.firstChild.style.setProperty('--p', (i < this.stop ? 100 : i > this.stop ? 0 : Math.round(done * 100)) + '%'); i === this.stop ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
  }
}
