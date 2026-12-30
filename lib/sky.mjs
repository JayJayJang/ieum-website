// The planetarium behind the icon in the bottom right corner: content/sky*.json + src/sky/* + assets/sky/* -> sky/ and ko/sky/
// Both pages run the same program, and each carries its texts in one language. "show": false in content/sky.json takes the icon and the pages off the site.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { buildFonts } from './fonts.mjs'

const LANGS = ['en', 'ko'], esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const links = s => esc(s).replace(/\[([^\]]+)\]\((https:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')

/* The icon: a ringed planet in a porthole of night. The small moon shows today's true phase (src/sky-icon.js), the motion is in src/sky/planet.css. */
const star = (x, y, r) => `<path class="sk-star" fill="#fff" d="M${x} ${y - r}q${r * .16} ${r * .84} ${r} ${r}q${-r * .84} ${r * .16} ${-r} ${r}q${-r * .16} ${-r * .84} ${-r} ${-r}q${r * .84} ${-r * .16} ${r} ${-r}z"/>`
const planet = (id, moons = true) => {
  const ring = near => `<path d="M3 35a28 7.6 0 0 ${near ? 0 : 1} 56 0" fill="none" stroke="#F2A900" stroke-width="3.4" stroke-linecap="round"/>`
  const tilt = inner => `<g class="sk-tilt" transform="rotate(-20 31 35)">${inner}</g>`, halo = '<g fill="#fff" stroke="#fff"><circle cx="32" cy="32" r="28.6" stroke="none"/><g class="sk-orb"><path class="sk-tilt" transform="rotate(-20 31 35)" d="M3 35a28 7.6 0 0 1 56 0a28 7.6 0 0 1-56 0" fill="none" stroke-width="6.6"/></g></g>'
  const moon = side => `<g class="sk-moon sk-${side}"><circle cx="46" cy="16.5" r="5" fill="#46697F"/><path class="sk-lit" fill="#FFFAF0" d="M46 11.5a5 5 0 0 1 0 10a5 5 0 0 1 0-10z"/></g>`
  return `<svg class="sk" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs><radialGradient id="${id}n" cx=".36" cy=".26" r=".9"><stop stop-color="#1D5C7E"/><stop offset=".5" stop-color="#0E3454"/><stop offset="1" stop-color="#071A2C"/></radialGradient><radialGradient id="${id}p" cx=".34" cy=".28" r=".95"><stop stop-color="#FBEBC9"/><stop offset=".5" stop-color="#E3C48F"/><stop offset="1" stop-color="#8F6B42"/></radialGradient><clipPath id="${id}c"><circle cx="31" cy="35" r="13"/></clipPath></defs>
${halo}<circle cx="32" cy="32" r="27" fill="url(#${id}n)"/><path class="sk-fall" d="M51 8.500l-9 5" stroke="#fff" stroke-width="1.300" stroke-linecap="round"/>${star(16, 17.5, 4.2)}${star(20, 50, 2.6)}<g fill="#fff"><circle cx="25" cy="11.500" r="1.100"/><circle cx="47" cy="49.500" r="1.100"/><circle cx="38.500" cy="53.500" r=".8" opacity=".7"/><circle cx="11.500" cy="27" r=".8" opacity=".7"/></g>
${moons ? moon('away') : ''}<g class="sk-orb">${tilt(ring(false))}<circle cx="31" cy="35" r="13" fill="url(#${id}p)"/><g clip-path="url(#${id}c)">${tilt('<path d="M14 29.500h34M14 33h34" stroke="#AC8B61" stroke-width="1.700" opacity=".55"/><path d="M14 41.500h34" stroke="#755B41" stroke-width="2.600" opacity=".35"/>')}</g>${tilt(ring(true))}</g>${moons ? moon('near') : ''}</svg>`
}

export function readSky({ at, stop }) {
  const read = f => { try { return JSON.parse(fs.readFileSync(at('content', f), 'utf8')) } catch (e) { stop(`content/${f} is not valid JSON: ${e.message}`) } }
  const { show, ...SKY } = read('sky.json'), TOUR = read('sky-tour.json'), { stars, regions, ...NAMES } = read('sky-names.json')
  if (show === false) return null
  /* one language of a file; only "also", the other names to search by, may be empty */
  const pick = (v, L, f, p = '') => {
    if (!v || typeof v !== 'object') return v
    if (Array.isArray(v)) return v.map((x, i) => pick(x, L, f, `${p} > ${i + 1}`))
    if ('en' in v || 'ko' in v) { const t = v[L]; if (!t && !p.endsWith(' > also')) stop(`content/${f}:${p.slice(2)} has no ${L === 'ko' ? 'Korean' : 'English'} text.`); return t || undefined }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pick(x, L, f, `${p} > ${k}`)]))
  }
  const T = Object.fromEntries(LANGS.map(L => [L, { ...pick(SKY, L, 'sky.json'), ...pick(TOUR, L, 'sky-tour.json'), names: { ...pick(NAMES, L, 'sky-names.json'), ...(L === 'ko' && { stars, regions }) } }]))

  /* every star, region, town and time zone that can be shown needs its Korean name */
  const table = f => fs.readFileSync(at('assets/sky/data', f), 'utf8').trim().split('\n').slice(1).map(l => [...l.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map(m => m[1] ?? m[2]))
  const places = table('places.csv'), zones = JSON.parse(fs.readFileSync(at('assets/sky/data/zones.json'), 'utf8'))
  for (const s of table('stars.csv')) if (s[9] && !stars[s[9]]) stop(`content/sky-names.json: the star ${s[9]} has no Korean name.`)
  for (const [name, region, , , , ko] of places) if (!ko || !regions[region]) stop(`assets/sky/data/places.csv: ${name}, ${region} needs a Korean name, and its region one in content/sky-names.json.`)
  const shown = { en: places.map(p => p[0] + p[1]).join('') + Object.values(zones).map(z => z[2]).join(''), ko: places.map(p => p[5]).join('') + Object.values(zones).map(z => z[3] ?? '').join('') + '′″¹²³⁴⁵⁶⁷⁸⁹' }   // for the font, with the signs of view widths and star names

  const modules = fs.readdirSync(at('src/sky')).filter(f => f.endsWith('.js'))

  function page({ L, head, b, home, other }) {                              // b leads to the site's root, home and other to the home page and to this page in the other language
    const t = T[L], O = L === 'en' ? 'ko' : 'en', { icon, page: P, credits: C, ...words } = t, base = `${b}sky/`
    const i = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`
    const tongue = `<a class="tongue" href="${other}" hreflang="${O}" lang="${O}">${O === 'ko' ? '한국어' : 'English'}</a>`
    const shut = `<button class="round close" type="submit" aria-label="${esc(t.card.close)}" formnovalidate>${i('close')}</button>`
    return `<!doctype html>
<html lang="${L}">
<head>
${head}
<link rel="preload" href="${base}fonts/ieum-sky-${L === 'en' ? 'latin' : 'korean'}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}css/sky.css">
${modules.map(f => `<link rel="modulepreload" href="${base}js/${f}">`).join('\n')}
</head>
<body data-mode="loading">
<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs>
<symbol id="i-find" viewBox="0 0 20 20"><circle cx="8.6" cy="8.6" r="5.4"/><path d="m12.8 12.8 4.4 4.4"/></symbol>
<symbol id="i-sky" viewBox="0 0 20 20"><path d="M3 6h7m4 0h3M3 14h3m4 0h7"/><circle cx="12" cy="6" r="2"/><circle cx="8" cy="14" r="2"/></symbol>
<symbol id="i-full" viewBox="0 0 20 20"><path d="M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4"/></symbol>
<symbol id="i-mine" viewBox="0 0 20 20"><circle cx="10" cy="10" r="5.4"/><path d="M10 1.8v2.8m0 10.800v2.800M1.8 10h2.800m10.800 0h2.800"/><circle class="solid" cx="10" cy="10" r="1.2"/></symbol>
<symbol id="i-play" viewBox="0 0 20 20"><path class="solid" d="M6.5 3.8v12.4L16.4 10z"/></symbol>
<symbol id="i-pause" viewBox="0 0 20 20"><path d="M7 4.5v11m6-11v11" stroke-width="2.4"/></symbol>
<symbol id="i-next" viewBox="0 0 20 20"><path d="m7.5 4 6 6-6 6"/></symbol>
<symbol id="i-back" viewBox="0 0 20 20"><path d="m12.5 4-6 6 6 6"/></symbol>
<symbol id="i-close" viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></symbol>
<symbol id="i-plus" viewBox="0 0 20 20"><path d="M10 4v12M4 10h12"/></symbol>
<symbol id="i-minus" viewBox="0 0 20 20"><path d="M4 10h12"/></symbol>
<symbol id="i-dome" viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.6"/><circle class="solid" cx="10" cy="10" r="1.3"/></symbol>
<symbol id="i-down" viewBox="0 0 20 20"><path d="m6 8.500 4 4 4-4"/></symbol>
</defs></svg>

<main id="app">
<canvas id="sky" tabindex="0" role="application" aria-label="${esc(t.head.canvas)}"></canvas>
<canvas id="overlay" aria-hidden="true"></canvas>
<div id="scrim" aria-hidden="true"></div>

<header>
<div class="where">
<button id="place-btn" type="button" title="${esc(t.head.place)}"><span id="place-name">${esc(t.head.finding)}</span>${i('down')}</button>
<button id="date-btn" type="button" title="${esc(t.head.date)}"><span id="date-name"></span>${i('down')}</button>
</div>
<nav aria-label="${esc(t.head.tools)}">
<button id="find-btn" type="button">${i('find')}<span>${esc(t.head.find)}</span></button>
<button id="layers-btn" type="button" aria-expanded="false" aria-controls="layers">${i('sky')}<span>${esc(t.head.sky)}</span></button>
<button id="full-btn" type="button" aria-label="${esc(t.head.full)}" title="${esc(t.head.full)}">${i('full')}</button>
${tongue}
<a id="leave" class="round" href="${home}" target="_top" aria-label="${esc(icon.close)}" title="${esc(icon.close)}">${i('close')}</a>
</nav>
</header>

<div id="side">
<section id="loading" class="panel alive" aria-live="polite">
${planet('sl', false)}
<h1>${esc(t.loading.h1)}</h1>
<p id="loading-text" data-failed="${esc(t.loading.failed)}">${esc(t.loading.stars)}</p>
<div class="bar"><i id="loading-bar"></i></div>
</section>

<section id="intro" class="panel" hidden>
<h1 id="intro-title" tabindex="-1"></h1>
<div class="spot">
<p id="spot-note" class="small" role="status"></p>
<button id="mine-btn" class="line" type="button">${i('mine')}${esc(t.mine.use)}</button>
<button id="other-btn" class="line" type="button">${esc(t.intro.other)}</button>
</div>
<p id="intro-text"></p>
<div class="go"><button id="start-btn" class="main" type="button">${esc(t.intro.start)}</button><button id="explore-btn" class="plain" type="button">${esc(t.intro.explore)}</button></div>
<p id="intro-note" class="small"></p>
<ol id="stops"></ol>
</section>

<section id="tour" class="panel" hidden aria-label="${esc(t.tour.label)}">
<p id="tour-when" class="small"></p>
<h2 id="tour-title" tabindex="-1"></h2>
<p id="tour-where" class="small"></p>
<div id="tour-beats" aria-live="polite"></div>
<div class="controls">
<button id="tour-back" class="round" type="button" aria-label="${esc(t.tour.back)}">${i('back')}</button>
<button id="tour-play" class="round main" type="button" aria-label="${esc(t.tour.pause)}">${i('pause')}</button>
<button id="tour-next" class="round" type="button" aria-label="${esc(t.tour.next)}">${i('next')}</button>
<button id="tour-leave" class="plain" type="button">${esc(t.tour.leave)}</button>
</div>
<div id="tour-dots" role="group" aria-label="${esc(t.tour.stops)}"></div>
</section>

<section id="card" class="panel" hidden aria-label="${esc(t.card.label)}">
<button id="card-close" class="round" type="button" aria-label="${esc(t.card.close)}">${i('close')}</button>
<h2 id="card-title" tabindex="-1"></h2>
<p id="card-kind" class="small"></p>
<p id="card-note"></p>
<div class="go"><button id="card-near" class="main" type="button">${esc(t.card.closer)}</button><button id="card-time" class="plain" type="button" hidden></button></div>
<dl id="card-facts"></dl>
</section>

<section id="end" class="panel" hidden>
<h2 id="end-title" tabindex="-1">${esc(t.end.h2)}</h2>
<p id="end-text"></p>
<ol id="end-list" tabindex="0" aria-labelledby="end-title"></ol>
<div class="go"><button id="copy-btn" class="main" type="button">${esc(t.end.copy)}</button><button id="again-btn" class="plain" type="button">${esc(t.end.again)}</button></div>
</section>
</div>

<div id="layers" hidden>
<h2>${esc(t.layers.h2)}</h2>
<div id="layer-list"></div>
<label class="slide" for="city">${esc(t.layers.city)} <input id="city" type="range" min="0" max="100" step="5" value="0"></label>
<label class="switch"><input id="red" type="checkbox"><span>${esc(t.layers.red)}</span></label>
<button id="credits-btn" class="plain" type="button">${esc(t.layers.credits)}</button>
${tongue}
</div>

<div id="view">
<p id="hint" hidden></p>
<button id="resume-btn" class="main" type="button" hidden>${esc(t.tour.start)}</button>
<p id="facing"></p>
<div class="zoom"><button id="zoom-in" class="round" type="button" aria-label="${esc(t.view.zoomIn)}" title="${esc(t.view.zoomIn)}">${i('plus')}</button><button id="zoom-out" class="round" type="button" aria-label="${esc(t.view.zoomOut)}" title="${esc(t.view.zoomOut)}">${i('minus')}</button><button id="dome-btn" class="round" type="button" aria-label="${esc(t.view.dome)}" title="${esc(t.view.dome)}">${i('dome')}</button></div>
</div>

<footer>
<button id="run-btn" class="round" type="button" aria-label="${esc(t.view.run)}" title="${esc(t.view.run)}">${i('play')}</button>
<div id="strip"><canvas id="strip-sky" aria-hidden="true"></canvas><input id="time" type="range" min="0" max="840" step="1" value="0" aria-label="${esc(t.view.time)}"><output id="time-now" for="time"></output><div id="hours" aria-hidden="true"></div></div>
<button id="now-btn" class="plain" type="button">${esc(t.view.now)}</button>
</footer>
</main>

<dialog id="find" aria-labelledby="find-title"><form method="dialog">
<h2 id="find-title">${esc(t.find.h2)}</h2>
<input id="find-input" type="search" autocomplete="off" placeholder="${esc(t.find.hint)}" aria-label="${esc(t.find.label)}">
<ul id="find-list"></ul>
${shut}
</form></dialog>

<dialog id="places" aria-labelledby="places-title"><form method="dialog">
<h2 id="places-title">${esc(t.places.h2)}</h2>
<button id="places-mine" class="line" type="button">${i('mine')}${esc(t.mine.use)}</button>
<input id="places-input" type="search" autocomplete="off" placeholder="${esc(t.places.label)}" aria-label="${esc(t.places.label)}">
<ul id="places-list"></ul>
<fieldset><legend>${esc(t.places.coordinates)}</legend><label>${esc(t.places.latitude)} <input id="lat" type="number" inputmode="decimal" step="any" min="-90" max="90" placeholder="37.57"></label><label>${esc(t.places.longitude)} <input id="lon" type="number" inputmode="decimal" step="any" min="-180" max="180" placeholder="127.0"></label><button id="coords-btn" class="plain" type="button">${esc(t.places.go)}</button></fieldset>
<p id="places-note" class="small" role="status"></p>
${shut}
</form></dialog>

<dialog id="dates" aria-labelledby="dates-title"><form method="dialog">
<h2 id="dates-title">${esc(t.dates.h2)}</h2>
<div class="step"><button id="day-before" class="round" type="button" aria-label="${esc(t.dates.before)}">${i('back')}</button><input id="date-input" type="date" min="1900-01-01" max="2100-12-31" aria-label="${esc(t.dates.label)}"><button id="day-after" class="round" type="button" aria-label="${esc(t.dates.after)}">${i('next')}</button></div>
<button id="tonight-btn" class="plain" type="button">${esc(t.dates.tonight)}</button>
<h3>${esc(t.dates.coming)}</h3>
<ul id="dates-list"></ul>
${shut}
</form></dialog>

<dialog id="credits" aria-labelledby="credits-title"><form method="dialog">
<h2 id="credits-title">${esc(C.h2)}</h2>
<p>${links(C.how)}</p>
<h3>${esc(C.starsH)}</h3>
<p>${links(C.stars)}</p>
<h3>${esc(C.planetsH)}</h3>
<p>${links(C.planets)}</p>
<h3>${esc(C.photosH)}</h3>
<p>${links(C.photos)}</p>
${shut}
</form></dialog>

<noscript><style>#loading,header{display:none}</style><p style="position:fixed;inset:0;margin:0;padding:24px;background:#061523">${esc(P.script)} <a href="${home}">${esc(icon.close)}</a></p></noscript>
<script type="application/json" id="words">${JSON.stringify(words).replace(/</g, '\\u003c')}</script>
<script>function late(){const p=document.getElementById('loading-text');p.textContent=p.dataset.failed}</script>
<script src="${base}lib/astronomy.browser.min.js" onerror="late()"></script>
<script type="module" src="${base}js/main.js" onerror="late()"></script>
</body>
</html>
`
  }

  /* the icon at the end of every other page, and the window it opens (src/sky-icon.js) */
  function corner(L, href) {
    const t = T[L].icon
    return `<nav class="sky-menu" aria-label="${esc(t.nav)}"><a href="${href}" aria-label="${esc(t.label)}">${planet('sk')}<span aria-hidden="true">${esc(t.label)}</span></a></nav>
<template id="sky-box"><dialog class="sky-box" aria-label="${esc(t.dialog)}"><i class="sky-night"></i><button type="button" class="sky-shut" aria-label="${esc(t.close)}" title="${esc(t.close)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button><div class="sky-wait alive">${planet('sw')}<p role="status">${esc(t.opening)}</p><p class="sky-late" hidden>${esc(t.failed)} <a href="${href}">${esc(t.page)}</a></p></div></dialog></template>`
  }

  /* Writes the program, its pictures and tables, and the two fonts. The link of every file carries one mark for the whole planetarium,
     so that a browser never mixes files from before and after a change. Returns a function that puts the mark into a page. */
  async function write({ root, out, pages, preview }) {
    const dir = (...p) => path.join(out, 'sky', ...p), hash = (...parts) => parts.reduce((h, p) => h.update(p), crypto.createHash('sha256')).digest('hex').slice(0, 8)
    for (const d of ['js', 'css', 'data', 'fonts']) fs.mkdirSync(dir(d), { recursive: true })
    const small = await buildFonts({ root, out: dir(), pages: Object.fromEntries(Object.entries(pages).map(([f, h]) => [f, h + shown[f.startsWith('ko/') ? 'ko' : 'en']])), name: 'ieum-sky' })
    const fonts = Object.fromEntries(['latin', 'korean'].map(n => { const f = `ieum-sky-${n}.woff2`; return [f, preview ? f : `${f}?v=${hash(fs.readFileSync(dir('fonts', f)))}`] }))
    const font = s => s.replace(/ieum-sky-\w+\.woff2/g, f => fonts[f])
    const css = font(['sky.css', 'planet.css'].map(f => fs.readFileSync(at('src/sky', f), 'utf8')).join('\n').replace('/*SMALL*/', small)), code = modules.map(f => [f, fs.readFileSync(at('src/sky', f), 'utf8')])
    const files = fs.readdirSync(at('assets/sky'), { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(at('assets/sky'), path.join(e.parentPath, e.name))).sort()
    const v = preview ? '' : `?v=${hash(css, ...code.flat(), ...files.flatMap(f => [f, fs.readFileSync(at('assets/sky', f))]))}`
    fs.writeFileSync(dir('css/sky.css'), css)
    for (const [f, text] of code) fs.writeFileSync(dir('js', f), text.replace(/(from '\.\/[\w-]+\.js)'/g, `$1${v}'`))
    for (const f of files) { const to = dir(f.replace(/\.csv$/, '.txt')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(at('assets/sky', f), to) }   // GitHub Pages sends .txt compressed, .csv in full
    return html => font(html).replace(/(\/sky\/(?:js|css|lib)\/[\w.-]+)"/g, `$1${v}"`)
  }

  return { T, page, corner, write }
}
