// Draws the sky with WebGL 2. The page hands over one `scene` object per frame; nothing here keeps app state.

import * as GLSL from './shaders.js';
import { skyTable, N_ALT, N_AZ, N_SUN } from './atmosphere.js';
import { horizon, LAND } from './land.js';
import { angle, slerp, transpose, lerp, clamp } from './sky.js';
import { asset } from './words.js';

const TINT = [[-.4, 150, 176, 255], [-.2, 164, 188, 255], [0, 200, 215, 255], [.2, 226, 232, 255], [.4, 248, 246, 255], [.6, 255, 243, 228], [.8, 255, 230, 202], [1, 255, 217, 172], [1.2, 255, 204, 146], [1.4, 255, 190, 122], [1.6, 255, 174, 100], [2, 255, 146, 76], [3, 255, 112, 54]];
/** Star color from its B−V index. */
export function starTint(bv) { let i = 0; while (i < TINT.length - 2 && TINT[i + 1][0] < bv) i++; const a = TINT[i], b = TINT[i + 1], t = clamp((bv - a[0]) / (b[0] - a[0]), 0, 1); return [1, 2, 3].map(q => lerp(a[q], b[q], t)); }

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no-webgl2');
    this.canvas = canvas; this.pictures = new Map(); this.programs = {};
    for (const name of ['sky', 'land', 'stars', 'lines', 'pictures', 'globe']) this.programs[name] = this.#program(...GLSL[name], name);
    this.empty = gl.createVertexArray();
    this.air = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.air);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, N_ALT, N_AZ, N_SUN, 0, gl.RGBA, gl.FLOAT, skyTable());
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.ground = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.ground);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, LAND, 1, 0, gl.RGBA, gl.FLOAT, horizon());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.blank = this.#texture(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    this.wander = this.#stars(new Float32Array(16 * 5), 0, gl.DYNAMIC_DRAW);
    const n = 12, grid = []; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) grid.push((x + i) / n, (y + j) / n);
    this.sheet = gl.createVertexArray(); this.sheetSize = grid.length / 2; gl.bindVertexArray(this.sheet); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grid), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.layers = {};
  }
  #program(vs, fs, name) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  #texture(repeat) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t;
  }
  /** Fetches a picture once and returns it when it has arrived; `born` lets it fade in. */
  picture(url, repeat = false) {
    let e = this.pictures.get(url); if (e) return e;
    this.pictures.set(url, e = { ready: false, born: 0, tex: null });
    fetch(asset(url)).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => createImageBitmap(b)).then(img => {
      const gl = this.gl; e.tex = this.#texture(repeat); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (img.width > 16) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      img.close?.(); e.born = performance.now(); e.ready = true; this.onpicture?.();
    }).catch(err => { e.failed = true; console.warn('Picture did not load:', url, err.message || err); });
    return e;
  }
  #stars(data, count, usage = this.gl.STATIC_DRAW) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 20, 16); return { vao, buf, count };
  }
  #pack(list, still) {
    const f = new Float32Array(list.length * 5), b = new Uint8Array(f.buffer);
    list.forEach((s, i) => { f.set(s.eq || s.hor, i * 5); f[i * 5 + 3] = s.mag; const c = s.tint || starTint(s.bv); b.set([c[0], c[1], c[2], still ? 0 : 1 + (i * 73 + 41) % 254], i * 20 + 16); });
    return f;
  }
  addStars(name, list) { this.layers[name] = this.#stars(this.#pack(list), list.length); }
  /** Lines as [from, to, start, end, group] with start and end running 0 to 1 along each group. */
  addLines(name, segments) {
    const gl = this.gl, f = [];
    for (const [a, b, s, e, g] of segments) { const n = Math.max(1, Math.ceil(angle(a, b) / 4)); let p = a; for (let i = 1; i <= n; i++) { const q = i === n ? b : slerp(a, b, i / n); f.push(...p, ...q, lerp(s, e, (i - 1) / n), lerp(s, e, i / n), g); p = q; } }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(f), gl.STATIC_DRAW);
    [0, 12, 24].forEach((o, i) => { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 3, gl.FLOAT, false, 36, o); gl.vertexAttribDivisor(i + 1, 1); });
    this.layers[name] = { vao, count: f.length / 9 };
  }

  resize(w, h, dpr) { const W = Math.round(w * dpr), H = Math.round(h * dpr); if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; } }
  #use(name, cam, from) {
    const gl = this.gl, { p, u } = this.programs[name], d = cam.dpr; gl.useProgram(p);
    gl.uniform4f(u.uCam, cam.cx * d, (cam.h - cam.cy) * d, cam.k * d, d); gl.uniform2f(u.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (u.uView) { gl.uniformMatrix3fv(u.uView, false, cam.view); gl.uniform3f(u.uUp, cam.r[2], cam.u[2], cam.f[2]); }
    if (u.uBack) gl.uniformMatrix3fv(u.uBack, false, cam.back);
    if (from && u.uFrom) gl.uniformMatrix3fv(u.uFrom, false, from); return u;
  }
  #bind(unit, tex, where, target = this.gl.TEXTURE_2D) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); gl.uniform1i(where, unit); }

  draw(scene, red) {
    const gl = this.gl, { cam, m } = scene, I = [1, 0, 0, 0, 1, 0, 0, 0, 1]; let u;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    gl.colorMask(true, true, true, true); if (red) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, false, false, true); } // the red light, see red.js

    u = this.#use('sky', cam); const mw = this.picture('img/milkyway.webp', true);
    this.#bind(0, this.air, u.uAir, gl.TEXTURE_3D); this.#bind(1, mw.ready ? mw.tex : this.blank, u.uMilky);
    gl.uniformMatrix3fv(u.uToEq, false, transpose(m)); gl.uniform3f(u.uGrid, N_ALT, N_AZ, N_SUN); gl.uniform3fv(u.uSun, scene.sun); gl.uniform3fv(u.uMoon, scene.moon);
    gl.uniform4fv(u.uLight, scene.light); gl.uniform4f(u.uMix, mw.ready ? scene.milky : 0, scene.town, scene.moonGlare, scene.sunGlare); gl.uniform1f(u.uDim, scene.dim); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    if (scene.pictures.length) {
      u = this.#use('pictures', cam, m); gl.bindVertexArray(this.sheet); gl.uniform1f(u.uHide, scene.hide);
      for (const p of scene.pictures) {
        const t = this.picture(p.url); if (!t.ready) continue; const k = clamp((performance.now() - t.born) / 700, 0, 1);
        this.#bind(0, t.tex, u.uPic); gl.uniform4f(u.uInk, ...p.ink, p.alpha * k); gl.uniform1f(u.uFlat, p.corners ? 1 : 0);
        if (p.corners) gl.uniform3fv(u.uCorner, p.corners.flat()); else gl.uniformMatrix3fv(u.uFit, false, p.fit); gl.drawArrays(gl.TRIANGLES, 0, this.sheetSize);
      }
    }
    u = this.#use('lines', cam, m); gl.uniform1f(u.uHide, scene.hide); gl.uniform2f(u.uThick, ...scene.thick);
    for (const l of scene.lines) { const L = this.layers[l.layer]; if (!L) continue; gl.uniformMatrix3fv(u.uFrom, false, l.from || m); gl.uniform4fv(u.uGroup, l.groups); gl.uniform4fv(u.uTint, l.tint); gl.uniform4fv(u.uTintHi, l.hi || l.tint); gl.bindVertexArray(L.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.count); }

    u = this.#use('stars', cam, m); gl.uniform4fv(u.uSee, scene.see); gl.uniform3f(u.uAir2, scene.extinction, scene.hide, scene.lift); const M = scene.disc; gl.uniform3f(u.uDisc, M[0] * cam.dpr, (cam.h - M[1]) * cam.dpr, M[2] * cam.dpr);
    if (scene.see[0] > -2) for (const name of scene.see[0] > 6.5 ? ['stars', 'faint'] : ['stars']) { const L = this.layers[name]; if (L) { gl.bindVertexArray(L.vao); gl.drawArrays(gl.POINTS, 0, L.count); } }
    if (scene.wanderers.length) { // planets as points of light
      gl.bindVertexArray(this.wander.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.wander.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.#pack(scene.wanderers, true));
      gl.uniformMatrix3fv(u.uFrom, false, I); gl.uniform4f(u.uSee, Math.max(scene.see[0], scene.planetLimit), scene.see[1], 0, 0); gl.drawArrays(gl.POINTS, 0, scene.wanderers.length);
    }
    if (scene.globes.length) {
      u = this.#use('globe', cam); gl.bindVertexArray(this.empty); const rings = this.picture('img/bodies/saturn-rings.png');
      for (const g of scene.globes) {
        const t = g.skin ? this.picture(g.skin, true) : { ready: true, tex: this.blank }; if (!t.ready) continue; const d = cam.dpr;
        gl.uniform4f(u.uAt, g.x * d, (cam.h - g.y) * d, g.r * d, g.rings ? 2.36 : 1.02); gl.uniformMatrix3fv(u.uBody, false, g.body); gl.uniform3fv(u.uSunward, g.light);
        gl.uniform4f(u.uLook, g.squash || 1, g.kind, g.rings && rings.ready ? 1 : 0, g.level); gl.uniform4fv(u.uShadow, g.shadow || [0, 0, 0, 0]); gl.uniform1f(u.uSolid, g.solid);
        this.#bind(0, t.tex, u.uSkin); this.#bind(1, rings.ready ? rings.tex : this.blank, u.uRings); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    if (scene.land > 0) {
      u = this.#use('land', cam); gl.bindVertexArray(this.empty); this.#bind(0, this.ground, u.uLand);
      gl.uniform4f(u.uShape, scene.skyline, scene.windows, scene.land, 0); gl.uniform3fv(u.uNear, scene.near); gl.uniform3fv(u.uFar, scene.far); gl.uniform3fv(u.uHaze, scene.haze); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
}
