// Everything written or pointed at on the sky: names, compass, selection ring, the lecturer's arrow and the tour's route.
// Drawn on a 2D canvas above the WebGL one. Also answers "what is at this point?".

import { RAD, clamp, lerp, smooth, apply, lifted, fromAzAlt, toAzAlt, angle, dot, constellationAt, transpose, slerp } from './sky.js';
import { discRadius } from './scene.js';
import { KO, NAMES, cap, get } from './words.js';
import { ink } from './red.js';

export const FONT = '"IEUM Sans", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';
const GOLD = '242,169,0', CHART = '150,203,211', PAPER = '240,246,246', WARM = '255,230,196';
const SHORT = get('compass').split(' ').filter((_, i) => i % 2 === 0), WINDS = get('sides').map((side, i) => [KO ? SHORT[i] : cap(side), SHORT[i]]);

export class Labels {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.shown = new Map(); this.widths = new Map(); this.boxes = []; }
  resize(w, h, dpr) { const W = Math.round(w * dpr), H = Math.round(h * dpr); if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; } this.dpr = dpr; }
  forget() { this.widths.clear(); }
  #width(font, text) { const k = font + text; let w = this.widths.get(k); if (w === undefined) { this.ctx.font = font; w = this.ctx.measureText(text).width; this.widths.set(k, w); } return w; }
  #free(b) { for (const o of this.boxes) if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) return false; return true; }

  /** True if a box crosses no line of a highlighted figure or star-hop. */
  #offLines([x0, y0, x1, y1]) {
    for (const [ax, ay, bx, by] of this.strokes) {
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
      const side = (x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax) > 0, a = side(x0, y0); if (side(x1, y0) !== a || side(x0, y1) !== a || side(x1, y1) !== a) return false;
    }
    return true;
  }

  /** Puts one label down if there is room for it, and lets it fade in or out instead of popping. */
  #put(key, text, x, y, o) {
    const font = o.font, w = this.#width(font, text), h = o.size, gap = o.gap ?? 8, spots = o.center ? [[x - w / 2, y]] : [[x + gap, y], [x - gap - w, y], [x - w / 2, y + gap + h * .6], [x - w / 2, y - gap - h * .6]];
    const e = this.shown.get(key) || { a: 0, spot: 0 }; let ok = false, order = e.a > .05 ? [e.spot, ...spots.keys()] : [...spots.keys()];
    for (let strict = this.strokes.length && !o.center ? 1 : 0; strict >= 0 && !ok; strict--) for (const i of order) {
      const [px, py] = spots[i] || spots[0], b = [px - 3, py - h * .62, px + w + 3, py + h * .62]; if (b[0] < 2 || b[2] > this.w - 2 || !this.#free(b) || (strict && !this.#offLines(b))) continue; this.boxes.push(b); e.spot = i; ok = true; break;
    }
    if (!ok && o.must) { ok = true; e.spot = 0; }
    e.want = ok ? o.alpha : 0; e.seen = this.frame; e.draw = { text, font, color: o.color, x: x, y: y, spots, turn: o.turn, w }; this.shown.set(key, e);
  }

  /** The name of a highlighted figure goes where its own lines leave room: inside, or else below, above or beside it. */
  #figure(key, name, c, at, o) {
    const w = this.#width(o.font, name) / 2 + 5, h = o.size * .62 + 3, p = at(c.eq), ends = c.pairs.map(q => q.map(at)).filter(q => q[0][2] > .2 && q[1][2] > .2), xs = ends.flat().map(q => q[0]), ys = ends.flat().map(q => q[1]); if (!xs.length) return;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, spots = [[p[0], p[1]], [mx, y1 + 20], [mx, y0 - 20], [x1 + w + 14, my], [x0 - w - 14, my]];
    const clear = ([x, y]) => x > w + 4 && x < this.w - w - 4 && y > 20 && y < this.h - 20 && this.#free([x - w, y - h, x + w, y + h]) && this.#offLines([x - w, y - h, x + w, y + h]);
    this.sides ||= new Map(); const old = this.sides.get(key), i = old !== undefined && clear(spots[old]) ? old : spots.findIndex(clear); if (i < 0) return; this.sides.set(key, i); this.#put(key, name, ...spots[i], { ...o, center: true });
  }

  draw(sc, S, cat, dt) {
    const { ctx } = this, { cam, m } = sc; this.w = cam.w; this.h = cam.h; this.boxes = (S.keepOut || []).map(b => b.slice()); this.frame = (this.frame || 0) + 1;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); ctx.clearRect(0, 0, cam.w, cam.h); ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const { fade, solar } = S, small = cam.w < 560, dome = smooth(120, 160, cam.fov) * smooth(60, 80, cam.alt), ppd = sc.ppd, landOn = fade.land > .5;
    const at = eq => { const h = lifted(apply(m, eq)); return [...cam.project(h), h[2]]; };
    const inView = (p, pad = 0) => p[2] > .16 && p[0] > -pad && p[0] < cam.w + pad && p[1] > -pad && p[1] < cam.h + pad;
    const above = z => !landOn || z > .006;

    this.strokes = []; const stroke = ([a, b]) => { const p = at(a), q = at(b); if (p[2] > .2 && q[2] > .2) this.strokes.push([p[0], p[1], q[0], q[1]]); };
    for (const [id, v] of S.glow) if (v > .3) (cat.byId.get(id) || cat.asterisms.find(a => a.id === id))?.pairs.forEach(stroke); if (S.trail?.alpha > .3) S.trail.pts.slice(1).forEach((p, i) => stroke([S.trail.pts[i], p]));
    this.#compass(cam, dome, small);
    if (S.route && S.route.alpha > .01) this.#route(sc, S, at);

    // The object chosen or being talked about always gets its name.
    const picked = S.focus && this.spot(S.focus, sc, S, cat);
    const room = Math.min(cam.free.w, cam.free.h), plain = picked ? 1 - smooth(.08, .16, (picked.r || 0) / room) : 0, inside = picked && S.focus.kind === 'deep' && plain < .5 ? p => Math.hypot(p[0] - picked[0], p[1] - picked[1]) < picked.r * 1.15 : () => false; this.plain = plain; if (picked && picked.up !== false && S.focusName && plain > .05 && inView(picked)) this.#put('focus', S.focusName, picked[0], picked[1], { font: `500 ${small ? 16 : 17}px ${FONT}`, size: 18, color: PAPER, alpha: plain, gap: Math.max(17, (picked.r || 0) + 11), must: true });

    const hideOther = clamp(Math.max(S.quiet, S.bare || 0) * 1.25, 0, 1);
    for (const n in solar) {
      const b = solar[n], p = cam.project(b.dir); if (!inView(p) || !above(b.dir[2]) || S.focus?.name === n) continue;
      const faint = n === 'Uranus' || n === 'Neptune'; if (faint && b.mag > sc.limit - .3) continue; if (b.mag > sc.limit + 1 && n !== 'Sun' && n !== 'Moon') continue; const R = discRadius(cam, b); if (R > 46) continue;
      this.#put('b' + n, NAMES.bodies[n].name, p[0], p[1], { font: `500 ${small ? 14 : 15}px ${FONT}`, size: 16, color: WARM, alpha: fade.names * (1 - hideOther * .3) * (faint ? .7 : 1), gap: Math.max(9, R * (n === 'Saturn' && R > 3 ? 2.3 : 1) + 7) });
    }
    if (sc.moons) for (const q of sc.moons) if (!q.hidden && !q.front && ppd > 260) { const p = cam.project(lifted(q.hor)); if (inView(p)) this.#put('g' + q.name, NAMES.moons[q.name], p[0], p[1], { font: `400 14px ${FONT}`, size: 14, color: WARM, alpha: .85, gap: 9 }); }

    for (const a of cat.asterisms) { const hi = S.glow.get(a.id) || 0; if (hi < .05 || S.focus === a) continue; const p = at(a.eq); if (above(p[3])) this.#figure('a' + a.id, a.name, a, at, { font: `500 ${small ? 15 : 17}px ${FONT}`, size: 17, color: GOLD, alpha: hi }); }

    // Star names appear as you zoom in; a highlighted figure shows its own first.
    const depth = 1.5 + clamp(2.6 * Math.log2(ppd / 9), -1.1, 9), plainFont = `400 ${small ? 14 : 15}px ${FONT}`;
    if (fade.starNames > .02) { const spot = S.focus?.kind === 'spot' && S.focus.eq && S.focusName ? S.focus.eq : null, hotter = 1.72 + clamp(1.5 * Math.log2(ppd / 14), 0, 1.7), lit = new Set(cat.asterisms.filter(a => S.glow.get(a.id) > .3).flatMap(a => a.stars)); for (const s of cat.stars) {
      if (s.mag > 6.5) break; const hot = (S.glow.get(s.con) > .3 || lit.has(s)) && s.name && s.mag < hotter; if (!hot && s.mag > depth + (s.name ? .6 : -2.2)) { if (s.mag > depth + .6 && !S.glow.size) break; continue; }
      if ((s.en.endsWith(' B') && ppd < 400) || s.mag > sc.limit - .4 || (!s.name && !s.designation) || S.focus === s || (spot && angle(spot, s.eq) < 3)) continue; const p = at(s.eq); if (!inView(p) || !above(p[3]) || (!s.name && inside(p))) continue;
      this.#put('s' + s.index, s.name || s.designation, p[0], p[1], { font: plainFont, size: 15, color: '222,231,234', alpha: fade.starNames * lerp(.92, .6, smooth(1, 5, s.mag)) * (hot ? 1 : 1 - hideOther), gap: 9 });
    } }
    for (const c of cat.constellations) {
      const hi = S.glow.get(c.id) || 0; if (fade.names < .02 && hi < .02) continue; if (S.focus === c) continue;
      const p = at(c.eq); if (!inView(p) || !above(p[3] - .03)) continue; const wide = c.span * ppd * (2 / Math.max(p[2], .4)) * .5; if (wide < (small ? 20 : 24) && hi < .1) continue;
      const fadeOut = 1 - smooth(900, 2600, c.span * ppd), look = { font: `${hi > .3 ? 500 : 400} ${hi > .3 ? 17 : small ? 14 : 15}px ${FONT}`, size: 16, color: CHART, alpha: Math.max(hi, fade.names * (1 - hideOther) * smooth(-.5, 2.6, sc.base) * lerp(.55, .86, smooth(8, 25, c.span))) * fadeOut };
      hi > .3 ? this.#figure('c' + c.id, c.name, c, at, look) : this.#put('c' + c.id, c.name, p[0], p[1], { ...look, center: true });
    }

    if (fade.deep > .02) for (const d of cat.deep) {
      const big = Math.max(d.maj || 4, 3) / 60 * ppd / 2, m2 = d.mag ?? 9, p0 = m2 - (d.name ? .9 : 0) < sc.limit - 2.4 + Math.log2(Math.max(ppd, 4) / 9) * .8 || big > 26; if (!p0 || S.focus === d) continue;
      const p = at(d.eq); if (!inView(p, big) || !above(p[3]) || inside(p)) continue; const a = fade.deep * (1 - hideOther) * (1 - smooth(500, 1100, big)); if (a < .03) continue; this.#mark(d, p, Math.max(big, 5), a * smooth(3.4, 5.4, sc.base + 1));
      if (ppd > 14 || (m2 < 4.2 && ppd > 8)) this.#put('d' + d.id, d.name || d.id, p[0], p[1], { font: `400 14px ${FONT}`, size: 14, color: '170,214,206', alpha: a * .9, gap: Math.min(big, 90) + 7 });
    }

    // Ease every label toward where it should be, and draw.
    const k = 1 - Math.exp(-dt / 140);
    for (const [key, e] of this.shown) {
      if (e.seen !== this.frame) e.want = 0; e.a += (e.want - e.a) * k; if (e.a < .015 && e.want === 0) { this.shown.delete(key); continue; }
      const d = e.draw, [x, y] = d.spots[e.spot] || d.spots[0]; ctx.font = d.font; ctx.lineWidth = 3.5; ctx.strokeStyle = ink(`rgba(6,9,17,${.55 * e.a})`); ctx.strokeText(d.text, x, y); ctx.fillStyle = ink(`rgba(${d.color},${e.a})`); ctx.fillText(d.text, x, y);
    }
    if (fade.azgrid > .1 && dome < .5) { ctx.font = `400 13px ${FONT}`; for (let h = 10; h <= 80; h += 10) { const p = cam.project(fromAzAlt(cam.az, h)); if (inView(p, -10) && h * ppd > 1) { ctx.fillStyle = ink(`rgba(160,205,185,${.8 * fade.azgrid})`); ctx.fillText(`${h}°`, p[0] + 6, p[1] - 9); } } }
    if (S.trail && S.trail.alpha > .01) this.#trail(sc, S, at);
    if (S.showers) this.#meteors(sc, S, dt);
    if (picked) this.#ring(picked, S);
    if (S.pointer && S.pointer.alpha > .01) this.#arrow(sc, S);
  }

  /** The points of the compass stand just below the horizon, and give way to the panel and the buttons. */
  #compass(cam, dome, small) {
    for (let i = 0; i < 8; i++) {
      const main = i % 2 === 0; if (!main && dome > .5 && small) continue; const drop = lerp(clamp(cam.fov * .035, .1, 3.4), small ? 5 : 3.6, dome), p = cam.project(fromAzAlt(i * 45, -drop)); if (p[2] < .16 || p[0] < 8 || p[0] > cam.w - 8 || p[1] < 0 || p[1] > cam.h) continue;
      const word = WINDS[i][dome > .5 ? (main ? 0 : 1) : 0], font = `${main ? 500 : 400} ${main ? (small ? 15 : 17) : 14}px ${FONT}`, w = this.#width(font, word), d = Math.hypot(p[0] - cam.cx, p[1] - cam.cy) || 1;
      let x = p[0], y = p[1]; if (dome > .01) { x += (p[0] - cam.cx) / d * w * .5 * dome; y += (p[1] - cam.cy) / d * 7 * dome; } x = clamp(x, w / 2 + 6, cam.w - w / 2 - 6);
      this.#put('w' + i, word, x, y, { font, size: 16, color: main ? PAPER : '160,184,196', alpha: main ? .92 : .85, center: true, must: dome > .5 });
    }
  }

  /** Chart symbols: dashed ring for a cluster, tilted oval for a galaxy, square for a nebula. */
  #mark(d, p, r, a) {
    const { ctx } = this; if (r > 46 && d.img) a *= .35; if (a < .02) return; ctx.save(); ctx.translate(p[0], p[1]); ctx.strokeStyle = ink(`rgba(150,206,196,${.75 * a})`); ctx.lineWidth = 1.1; ctx.beginPath();
    if (/cluster/.test(d.type)) { ctx.setLineDash(/globular/.test(d.type) ? [] : [2.5, 2.5]); ctx.arc(0, 0, r, 0, 7); if (/globular/.test(d.type) && r < 14) { ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); } }
    else if (/galaxy/.test(d.type)) ctx.ellipse(0, 0, r, r * .5, -.5, 0, 7); else { r *= .9; ctx.roundRect(-r, -r, r * 2, r * 2, Math.min(4, r * .3)); }
    ctx.stroke(); ctx.restore();
  }

  #ring(p, S) {
    const { ctx } = this; if (p.up === false || p[2] < .16 || S.ring < .02) return; const r = Math.max(p.r || 0, 5) + 8; ctx.strokeStyle = ink(`rgba(${GOLD},${.95 * S.ring * this.plain})`); ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; ctx.moveTo(p[0] + Math.cos(a - .5) * r, p[1] + Math.sin(a - .5) * r); ctx.arc(p[0], p[1], r, a - .5, a + .5); } ctx.stroke();
  }

  /** The lecturer's arrow: a small arrow of light that glides across the dome. */
  #arrow(sc, S) {
    const { ctx } = this, P = S.pointer, p = sc.cam.project(P.dir); if (p[2] < .16) return;
    const side = p[0] > sc.cam.free.x + sc.cam.free.w * .74 ? 1 : p[0] < sc.cam.free.x + sc.cam.free.w * .26 ? -1 : P.side, sway = S.still ? 0 : Math.sin(S.now / 620) * 2; P.lean = lerp(P.lean ?? side, side, .08);
    const a = -Math.PI / 2 - P.lean * .56, gap = (P.gap || 13) + S.ring * 6 + sway; ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(a); ctx.translate(-gap, 0); ctx.globalAlpha = P.alpha;
    ctx.shadowColor = ink(`rgba(${GOLD},.9)`); ctx.shadowBlur = 14 * this.dpr; ctx.fillStyle = ink('rgb(255,226,158)'); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-15, 7.5); ctx.lineTo(-12.2, 2.1); ctx.lineTo(-40, 1); ctx.lineTo(-40, -1); ctx.lineTo(-12.2, -2.1); ctx.lineTo(-15, -7.5); ctx.closePath(); ctx.fill(); ctx.restore();
  }

  /** A dashed line from star to star: how to find something. */
  #trail(sc, S, at) {
    const { ctx } = this, T = S.trail, pts = []; let total = 0;
    for (let i = 0; i < T.pts.length - 1; i++) { const a = lifted(apply(sc.m, T.pts[i])), b = lifted(apply(sc.m, T.pts[i + 1])), w = angle(a, b), n = Math.max(2, Math.ceil(w / 2)); for (let k = i ? 1 : 0; k <= n; k++) pts.push([slerp(a, b, k / n), total + w * k / n]); total += w; }
    const end = total * T.drawn; ctx.save(); ctx.strokeStyle = ink(`rgba(${GOLD},${T.alpha})`); ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.setLineDash([6, 7]); ctx.beginPath(); let on = false;
    for (const [d, far] of pts) { if (far > end) break; const p = sc.cam.project(d); if (p[2] < .16) { on = false; continue; } on ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); on = true; } ctx.stroke(); ctx.restore();
  }

  /** Meteors streaming away from a shower's radiant. */
  #meteors(sc, S, dt) {
    const { ctx } = this, from = lifted(apply(sc.m, S.showers)); this.streaks ||= []; this.wait = (this.wait ?? 500) - dt;
    if (this.wait < 0 && !S.still) { this.wait = 500 + Math.random() * 1500; const d = Math.random() * 360, away = 16 + Math.random() * 42, end = fromAzAlt(sc.cam.az + (Math.random() - .5) * sc.cam.fov * 1.3, clamp(sc.cam.alt + (Math.random() - .4) * sc.cam.fov * .9, 8, 88)); this.streaks.push({ a: slerp(from, end, Math.min(1, away / Math.max(angle(from, end), 1))), t: 0, long: 5 + Math.random() * 10, life: 380 + Math.random() * 420, bright: .5 + Math.random() * .5, d }); }
    if (S.still) { const [az, alt] = toAzAlt(from); this.streaks = [20, 75, 130, 170, 215, 265, 320].map((turn, i) => { const far = 13 + i * 11 % 24; return { a: fromAzAlt(az + Math.cos(turn * RAD) * far / Math.max(Math.cos(alt * RAD), .2), clamp(alt + Math.sin(turn * RAD) * far, 6, 88)), t: 300, life: 600, long: 8 + i % 3 * 3, bright: .7 }; }); } // no motion: a few trails, held still
    this.streaks = this.streaks.filter(q => (q.t += S.still ? 0 : dt) < q.life);
    for (const q of this.streaks) {
      const w = Math.max(angle(from, q.a), .5), f = q.t / q.life, head = slerp(from, q.a, 1 + q.long * f / w), tail = slerp(from, q.a, 1 + q.long * Math.max(0, f - .38) / w), p = sc.cam.project(head), t = sc.cam.project(tail); if (p[2] < .16 || head[2] < .01) continue;
      const g = ctx.createLinearGradient(t[0], t[1], p[0], p[1]), k = q.bright * Math.sin(Math.PI * Math.min(1, f * 1.05)); g.addColorStop(0, ink('rgba(255,255,255,0)')); g.addColorStop(1, ink(`rgba(255,250,240,${k})`)); ctx.strokeStyle = g; ctx.lineWidth = 2.1; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(t[0], t[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
    }
  }

  /** The night's program drawn on the dome: numbered stops joined in order. */
  #route(sc, S, at) {
    const { ctx } = this, { cam, m } = sc, A = S.route.alpha, pts = [];
    for (const [i, s] of S.route.stops.entries()) {
      if (!s.eq) continue; let h = lifted(typeof s.eq === 'function' ? s.eq(S) : apply(m, s.eq)), rim = false; if (h[2] < .015) { h = fromAzAlt(toAzAlt(h)[0], 0); rim = true; }
      const p = cam.project(h); pts.push({ i, x: p[0], y: p[1], h, rim, n: s.number, on: i === S.route.hover, name: s.short });
    }
    this.numbers = pts; const drawn = S.route.drawn * (pts.length - 1); ctx.setLineDash([1, 5]); ctx.lineCap = 'round'; ctx.lineWidth = 1.7; ctx.strokeStyle = ink(`rgba(${GOLD},${.8 * A})`); ctx.beginPath();
    for (let i = 0; i < pts.length - 1 && i < drawn; i++) { const part = Math.min(1, drawn - i), a = pts[i], b = pts[i + 1], n = 16; for (let k = 0; k <= n * part; k++) { const p = cam.project(slerp(a.h, b.h, k / n)); k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } }
    ctx.stroke(); ctx.setLineDash([]); ctx.textAlign = 'center';
    pts.forEach((p, i) => { const a = A * clamp(drawn - i + 1, 0, 1), r = p.on ? 13 : 10.5; if (a <= 0) return; ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fillStyle = ink(p.on ? `rgb(${GOLD})` : 'rgba(6,21,35,.88)'); ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = ink(`rgb(${GOLD})`); ctx.stroke(); ctx.fillStyle = ink(p.on ? '#061523' : `rgb(${GOLD})`); ctx.font = `500 13px ${FONT}`; ctx.fillText(p.n, p.x, p.y + .8); this.boxes.push([p.x - r, p.y - r, p.x + r, p.y + r]); ctx.globalAlpha = 1; });
    ctx.textAlign = 'left';
    for (const p of pts) if (p.name && A > .5 && S.route.drawn > .95 && (cam.w > 560 || p.on)) this.#put('r' + p.n, p.name, p.x, p.y, { font: `500 14px ${FONT}`, size: 15, color: GOLD, alpha: A, gap: 15 });
  }

  /** The tour stop whose number is under the pointer, or -1. */
  stopAt(x, y, S) { if (!(S.route?.alpha > .5)) return -1; const n = (this.numbers || []).filter(p => Math.hypot(p.x - x, p.y - y) < 20).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]; return n ? n.i : -1; }

  /** Screen position of anything selectable: [x, y, depth] with its radius and whether it is up. */
  spot(o, sc, S, cat) {
    const { cam, m } = sc; let dir, r = 0;
    if (o.kind === 'body') { const b = S.solar[o.name]; dir = b.dir; r = discRadius(cam, b); if (o.name === 'Saturn' && r > 3) r *= 2.3; } else { dir = lifted(apply(m, o.eq)); if (o.kind === 'deep') r = Math.min((o.maj || 0) / 120 * sc.ppd, 220); }
    const p = cam.project(dir); p.r = r; p.up = !(S.fade.land > .5) || dir[2] > -.004; p.dir = dir; return p;
  }
  /** A name can be clicked as well as the thing it names. */
  #named(x, y, cat) {
    for (const [key, e] of this.shown) if (e.a > .4) {
      const [px, py] = e.draw.spots[e.spot] || e.draw.spots[0]; if (x < px - 4 || x > px + e.draw.w + 4 || Math.abs(y - py) > 12) continue; const id = key.slice(1);
      const o = { s: () => cat.stars[+id], c: () => cat.byId.get(id), a: () => cat.asterisms.find(a => a.id === id), d: () => cat.deepById.get(id), b: () => ({ kind: 'body', name: id, title: NAMES.bodies[id].name }) }[key[0]]?.(); if (o && key !== 'focus') return o;
    }
    return null;
  }
  /** What is under a tap: planets first, then deep-sky objects and stars, then the constellation. */
  pick(x, y, sc, S, cat, reach = 20) {
    const { cam, m } = sc, landOn = S.fade.land > .5, dir = cam.unproject(x, y); let best = null, score = 1e9;
    if (landOn && dir[2] < -.01) return null;
    const offer = (o, p, r, bias) => { if (p[2] < .16) return; const d = Math.max(0, Math.hypot(p[0] - x, p[1] - y) - r); if (d > reach) return; const s = d + bias; if (s < score) { score = s; best = o; } };
    for (const n in S.solar) { const b = S.solar[n]; if ((landOn && b.dir[2] < 0) || (b.mag > sc.limit && n !== 'Sun' && n !== 'Moon')) continue; offer({ kind: 'body', name: n, title: NAMES.bodies[n].name }, cam.project(b.dir), discRadius(cam, b), -8); }
    const named = this.#named(x, y, cat); if (named) return named;
    if (S.fade.deep > .3) for (const d of cat.deep) { const big = Math.max(d.maj || 4, 3) / 60 * sc.ppd / 2; if ((d.mag ?? 9) - 1 > sc.limit && big < 14) continue; const h = lifted(apply(m, d.eq)); if (landOn && h[2] < 0) continue; offer(d, cam.project(h), Math.min(big, 30) * .6, d.mag > 5 && big < 10 ? 9 : 1); }
    for (const s of cat.stars) { if (s.mag > sc.limit) break; const h = lifted(apply(m, s.eq)); if (dot(h, dir) < .9 && sc.ppd > 6) continue; if (landOn && h[2] < 0) continue; const p = cam.project(h); if (Math.hypot(p[0] - x, p[1] - y) > reach * clamp(1.05 - (s.mag - Math.max(0, sc.limit - 6.6) - 2) * .22, .34, 1.05)) continue; offer(s, p, 0, clamp(s.mag * 2.1, -2, 14)); }
    if (best) return best;
    const c = constellationAt(apply(transpose(m), dir)); return cat.byId.get(c.symbol) || null;
  }
}
