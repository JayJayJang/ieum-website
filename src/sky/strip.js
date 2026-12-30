// The night strip: the color of the sky from sunset to sunrise, with the Moon's path, the chosen object's path,
// and the tour's stops. It is also the time control.

import { HOUR, clamp, clock, hourLabel, zoned, fromZone, passes, brightness, moonPhase } from './sky.js';
import { skyGlow, daylight } from './atmosphere.js';
import { KO } from './words.js';
import { ink } from './red.js';

const $ = id => document.getElementById(id), tone = c => Math.round(255 * Math.pow(1 - Math.exp(-c), 1 / 2.2));
const GOLD = '#F2A900', ROWS = [[0, 25], [.35, 15], [.62, 9], [.85, 5], [1, 2]], DARK = [.0030, .0062, .0160], LOW = [.0052, .0105, .0230];

export class NightStrip {
  constructor({ onScrub, onEnd }) {
    this.canvas = $('strip-sky'); this.input = $('time'); this.now = $('time-now'); this.hours = $('hours'); this.stops = []; this.path = null;
    this.input.addEventListener('input', () => onScrub(this.from + this.input.value * 60e3)); this.input.addEventListener('change', onEnd);
    this.watch = new ResizeObserver(() => this.draw()); this.watch.observe(this.canvas);
  }
  set(night, place) {
    this.night = night; this.place = place; this.from = night.from; this.to = night.to; this.input.max = Math.round((night.to - night.from) / 60e3); this.moon = passes('Moon', place, night.from, night.to).curve; this.draw();
  }
  mark(stops) { this.stops = stops; this.draw(); }
  follow(target) { this.path = target && this.night ? passes(target, this.place, this.from, this.to).curve : null; this.draw(); }
  tick(ms) {
    if (!this.night) return; const v = clamp((ms - this.from) / (this.to - this.from), 0, 1), text = clock(ms, this.place.zone), w = this.canvas.clientWidth; if (document.activeElement !== this.input || Math.abs(this.input.value * 60e3 + this.from - ms) > 90e3) this.input.value = Math.round((ms - this.from) / 60e3);
    if (this.now.textContent !== text) { this.now.textContent = text; this.input.setAttribute('aria-valuetext', text); this.half = this.now.offsetWidth / 2; } this.now.style.left = clamp(13 + v * (w - 26), this.half || 30, w - (this.half || 30)) + 'px';
  }
  x(ms) { return 13 + (ms - this.from) / (this.to - this.from) * (this.canvas.clientWidth - 26); }
  draw() {
    if (!this.night) return; const c = this.canvas, w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w) return; c.width = w * d; c.height = h * d; const g = c.getContext('2d'); g.scale(d, d);
    const at = x => this.from + clamp((x - 13) / (w - 26), 0, 1) * (this.to - this.from), y = alt => h - 3 - Math.max(alt, 0) / 90 * (h - 9);
    for (let x = 0; x < w; x += 2) { const a = this.night.sunAt(at(x)), k = daylight(a), f = g.createLinearGradient(0, 0, 0, h); for (const [s, row] of ROWS) { const q = skyGlow(a, row); f.addColorStop(s, ink(`rgb(${[0, 1, 2].map(i => tone(q[i] * k + DARK[i] * (1 - s) + LOW[i] * s)).join()})`)); } g.fillStyle = f; g.fillRect(x, 0, 2.5, h); }
    const curve = (a, color, width) => { g.beginPath(); let on = false; a.forEach((v, i) => { const X = 13 + i / (a.length - 1) * (w - 26); if (v < 0) { on = false; return; } on ? g.lineTo(X, y(v)) : g.moveTo(X, y(v)); on = true; }); g.strokeStyle = ink(color); g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); };
    curve(this.moon, 'rgba(240,246,246,.55)', 1.3);
    const top = this.moon.reduce((b, v, i, a) => v > a[b] ? i : b, 0); if (this.moon[top] > 3) this.#phase(g, clamp(13 + top / 96 * (w - 26), 14, w - 14), clamp(y(this.moon[top]), 9, h - 9), 6);
    if (this.path) curve(this.path, GOLD, 2.2);
    g.fillStyle = ink(GOLD); for (const s of this.stops) { g.beginPath(); g.arc(this.x(s), h - 6, 2.4, 0, 7); g.fill(); }
    const z = zoned(this.from, this.place.zone), span = (this.to - this.from) / HOUR, step = [1, 2, 3, 4, 6].find(n => (w - 26) / span * n > (KO ? 66 : 54)) || 6, edge = KO ? 27 : 18; this.hours.replaceChildren();
    for (let k = 0, t = fromZone(z.y, z.m, z.d, z.h + 1, 0, this.place.zone); t < this.to && k < 48; t += HOUR, k++) { if (zoned(t, this.place.zone).h % step) continue; const x = this.x(t); if (x < edge || x > w - edge) continue; const e = document.createElement('span'); e.textContent = hourLabel(t, this.place.zone); e.style.left = x + 'px'; this.hours.append(e); }
  }
  #phase(g, x, y, r) { // a little Moon, lit from the correct side
    const p = moonPhase((this.from + this.to) / 2) * Math.PI / 180, south = this.place.lat < 0 ? -1 : 1, side = (p < Math.PI ? 1 : -1) * south; g.fillStyle = ink('#1D3B57'); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = ink('#F0F6F6'); g.beginPath(); g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, side < 0); const k = Math.cos(p); g.ellipse(x, y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === (side > 0)); g.fill();
  }
}
