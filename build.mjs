// Builds the static site: content/*.json + src/* + assets/* -> dist/
//   node build.mjs            the site as it is hosted
//   node build.mjs --preview  the same pages with links that name index.html, for viewers that do not open folders
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from 'sharp'
import { buildMap, FRAME } from './lib/map.mjs'
import { buildFonts } from './lib/fonts.mjs'
import { sealer, gate } from './lib/lock.mjs'
import { readSky } from './lib/sky.mjs'

const PREVIEW = process.argv.includes('--preview')
const root = path.dirname(new URL(import.meta.url).pathname)
const at = (...p) => path.join(root, ...p)
const OUT = at(PREVIEW ? 'dist-preview' : 'dist')

/* ---------- content ---------- */
const stop = m => { console.error('\nThe site was not built. ' + m + '\n'); process.exit(1) }
function json(f) {
  let o; try { o = JSON.parse(fs.readFileSync(at('content', f), 'utf8')) } catch (e) { stop(`content/${f} is not valid JSON: ${e.message}`) }
  const walk = (v, p) => {
    if (!v || typeof v !== 'object') return
    const en = v.en ? 1 : 0, ko = v.ko ? 1 : 0
    if (('en' in v || 'ko' in v) && !(en && ko)) stop(`content/${f}: ${p} has ${en ? 'English but no Korean' : ko ? 'Korean but no English' : 'no'} text.`)
    for (const [k, x] of Object.entries(v)) walk(x, p ? `${p} > ${k}` : k)
  }
  walk(o, ''); return o
}
const SITE = json('site.json'), HOME = json('home.json'), SERV = json('services.json'), APPR = json('approach.json'), REC = json('record.json'), INS = json('insights.json'), CONT = json('contact.json')
const C = json('conferences.json'), CT = json('conferences-text.json')
const LANGS = ['en', 'ko']
const CLOSED = SITE.open === false && !PREVIEW                            // closed to the public: every page asks for the password
const PASSWORD = (process.env.SITE_PASSWORD ?? '').normalize('NFC').trim()
if (CLOSED && PASSWORD && [...PASSWORD].length < 8) stop('The password in SITE_PASSWORD needs at least 8 characters.')
const SKY = readSky({ at, stop })                                         // the planetarium behind the icon in the corner, or null while it is switched off
const PAGES = { home: '', services: 'services/', approach: 'approach/', record: 'record/', insights: 'insights/', contact: 'contact/', ...(SKY && { sky: 'sky/' }) }
const TEXT = { home: HOME, services: SERV, approach: APPR, record: REC, insights: INS, contact: CONT }

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const plain = s => String(s).replace(/<[^>]+>/g, '')
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? stop(`a text uses {${k}}, which has no value here: "${s}"`))
// words that must not part at a line end: Korean pairs, and dates in both languages
const TOGETHER = /전 세계|\d+개 도시|첫 100일|첫 상담|세 가지|네 곳|장지웅 대표|임상 1|LinkedIn 프로필|Confidential 덱|Managing Director|Growth Portfolio|(?:\d{4}년 )?\d{1,2}월 \d{1,2}일|\d{4}년 \d{1,2}월|(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}(?!\d)|Korea Regulatory/g
const whole = h => h.replace(/(<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>|<[^>]+>)|([^<]+)/g, (_, tag, t) => tag ?? t.replace(TOGETHER, m => m.replace(/ /g, '\u00a0')).replace(/[\w가-힣]+(?:[-·][\w가-힣]+)+|\d–\d상|Wisconsin–Madison/g, '<span class="nb">$&</span>'))
const amp = s => s.replace(/&(?!\w+;|#)/g, '&amp;')
const out = 'target="_blank" rel="noopener"'
const newTab = h => h.replace(/<a href="http/g, `<a ${out} href="http`)

/* ---------- addresses ---------- */
const dir = (p, L) => (L === 'ko' ? 'ko/' : '') + PAGES[p]
const up = d => '../'.repeat(d.split('/').length - 1)
function link(from, to, hash = '', query = '') {                          // from and to are folders such as "ko/services/"
  let r = path.posix.relative('/' + from, '/' + to); r = r ? r + '/' : './'
  if (PREVIEW) r = (r === './' ? '' : r) + 'index.html'
  return r + query + (hash ? '#' + hash : '')
}
const full = (p, L) => SITE.url + '/' + dir(p, L)

/* ---------- dates ---------- */
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const ML = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const split = d => d.split('-').map(Number)
function range(e, L) {
  const [, m1, d1] = split(e.start), [, m2, d2] = split(e.end)
  if (L === 'ko') return m1 === m2 ? (d1 === d2 ? `${m1}월 ${d1}일` : `${m1}월 ${d1}–${d2}일`) : `${m1}월 ${d1}일–${m2}월 ${d2}일`
  return m1 === m2 ? (d1 === d2 ? `${M[m1 - 1]} ${d1}` : `${M[m1 - 1]} ${d1}–${d2}`) : `${M[m1 - 1]} ${d1}–${M[m2 - 1]} ${d2}`
}
const rangeY = (e, L) => L === 'ko' ? `${e.start.slice(0, 4)}년 ${range(e, L)}` : `${range(e, L)}, ${e.start.slice(0, 4)}`
const monthY = (d, L) => { const [y, m] = split(d); return L === 'ko' ? `${y}년 ${m}월` : `${ML[m - 1]} ${y}` }
const fullDate = (d, L) => { const [y, m, k] = split(d); return L === 'ko' ? `${y}년 ${m}월 ${k}일` : `${ML[m - 1]} ${k}, ${y}` }
const spoken = (a, b, L) => {                                             // "November 16 to December 15, 2026"
  const [y1, m1, d1] = split(a), [y2, m2, d2] = split(b)
  return L === 'ko' ? `${y1}년 ${m1}월 ${d1}일–${y2 === y1 ? '' : y2 + '년 '}${m2}월 ${d2}일` : `${ML[m1 - 1]} ${d1}${y2 === y1 ? '' : ', ' + y1} to ${ML[m2 - 1]} ${d2}, ${y2}`
}
const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
const months = d => { const [y, m] = split(d); return y * 12 + m }

/* ---------- conferences: facts and map ---------- */
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, TYPES = ['partnering', 'trade', 'scientific']
for (const [id, c] of Object.entries(C.cities)) {
  if (!['eu', 'as', 'na'].includes(c.region)) stop(`content/conferences.json: the city ${id} needs a region: eu, as or na.`)
  if (typeof c.lon !== 'number' || typeof c.lat !== 'number') stop(`content/conferences.json: the city ${id} needs its lon and lat as numbers.`)
}
for (const e of C.events) {
  const who = `content/conferences.json: the event "${e.name}" of ${e.start}`
  if (!C.names[e.name]) stop(`${who} is not listed under "names".`)
  if (!C.cities[e.city]) stop(`${who} is in "${e.city}", which is not listed under "cities".`)
  if (!DAY.test(e.start) || !DAY.test(e.end) || e.end < e.start) stop(`${who} needs a start and an end written like 2027-01-31.`)
  if (!TYPES.includes(e.type)) stop(`${who} needs a type: ${TYPES.join(', ')}.`)
  if (e.role && (e.role !== 'speaker' || !e.link)) stop(`${who} has a role that the list cannot show. Use "role": "speaker" with a "link" to the organizer's page, or leave it out.`)
}
if (!DAY.test(SITE.updated)) stop('content/site.json: "updated" needs a date written like 2027-01-31.')
for (const i of INS.monthly.issues) if (!DAY.test(i.from) || !DAY.test(i.to) || !/^\d{4}-\d{2}$/.test(i.month) || !i.url) stop(`content/insights.json: the issue ${i.month} needs its month like 2027-01, its from and to like 2027-01-15, and its url.`)
const type2 = t => t === 'scientific' ? 'scientific' : 'business'
const attended = C.events.filter(e => !e.planned)
const planned = C.events.filter(e => e.planned).sort((a, b) => a.start < b.start ? -1 : 1)
const cityIds = [...new Set(attended.map(e => e.city))]
const count = (list, f) => list.filter(f).length
const facts = {
  n: attended.length, c: cityIds.length, y: Math.min(...attended.map(e => +e.start.slice(0, 4))), z: Math.max(...attended.map(e => +e.start.slice(0, 4))),
  p: count(attended, e => e.type !== 'scientific'), s: count(attended, e => e.type === 'scientific'),
}
const RECENT = 3            // years shown in the list; older ones wait behind a button
const years = [...new Set(attended.map(e => e.start.slice(0, 4)))].sort().reverse()
const recentYears = years.slice(0, RECENT)
const map = buildMap(C.cities)
/* Every route starts in Seoul, so Seoul has its own mark and no route. That mark covers the other Korean cities at every size of the map,
   so they share it, and their names show when they are pointed at or chosen in the list. */
const SEOUL = 'seoul'
const beside = id => id !== SEOUL && C.cities[id].country.en === 'South Korea'
const routed = id => id !== SEOUL && !beside(id)
facts.r = cityIds.filter(routed).length
const LABEL = { 'san-diego': 'down', 'san-francisco': 'left', boston: 'up', chicago: 'left', philadelphia: 'down', basel: 'left', cologne: 'up', leipzig: 'right', lisbon: 'down', london: 'left', milan: 'left', munich: 'down', stockholm: 'up', vienna: 'right', riyadh: 'down', shanghai: 'left', singapore: 'left', yokohama: 'right' }
// cities whose names fit on the whole map, and cities whose names also fit on a phone after zooming in
const WIDE = new Set(['san-diego', 'san-francisco', 'boston', 'chicago', 'philadelphia', 'lisbon', 'london', 'stockholm', 'riyadh', 'shanghai', 'singapore', 'yokohama'])
const NARROW = new Set(['san-diego', 'san-francisco', 'boston', 'chicago', 'philadelphia', 'lisbon', 'london', 'stockholm', 'vienna', 'basel', 'riyadh', 'shanghai', 'singapore', 'yokohama'])
const SIZE = n => ({ 0: 9, 1: 9, 2: 12, 3: 14, 4: 16 })[n] ?? 18
const VIEW = {}   // center and least width/height of each region view, in map units
for (const id of ['eu', 'as', 'na']) {
  const p = Object.entries(C.cities).filter(([, c]) => c.region === id).map(([k]) => map.pts[k])
  if (id === 'as') p.push(map.seoul)
  const xs = p.map(q => q[0]), ys = p.map(q => q[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  VIEW[id] = [Math.round((x0 + x1) / 2 + (id === 'as' ? 80 : 0)), Math.round((y0 + y1) / 2), Math.round((x1 - x0) * 1.3), Math.round(Math.max((y1 - y0) * 1.42 + 60, 470))]
}

/* The names of the first 18 cities were placed by hand, in the three lists above. A new city takes the first side where its name meets
   no other name, dot or edge. Without a free side, the name shows when the city is pointed at or chosen. */
function placeNames(ids, name, visits, seoulName) {
  const out = Object.fromEntries(ids.filter(id => LABEL[id]).map(id => [id, { side: LABEL[id], also: [WIDE.has(id) && 'wide', NARROW.has(id) && 'narrow'].filter(Boolean) }]))
  const width = t => [...t].reduce((w, c) => w + (c >= '가' ? 14 : 8.5), 0)
  const frame = (W, asp, k, view) => {                                    // screen width, shape and dot scale as in site.css
    const vw = view ? Math.max(view[2], view[3] * asp) : FRAME.w, s = W / vw, [ox, oy] = view ? [view[0] - vw / 2, view[1] - vw / asp / 2] : [FRAME.x, FRAME.y]
    return { W, H: W / asp, k, at: p => [(p[0] - ox) * s, (p[1] - oy) * s] }
  }
  const dot = (id, f) => { const [x, y] = f.at(map.pts[id]), r = SIZE(visits(id)) * f.k / 2; return [x - r, y - r, x + r, y + r] }
  const label = (id, side, f) => {
    const [x0, y0, x1, y1] = dot(id, f), x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = width(name(id))
    return { right: [x1 + 6, y - 9, x1 + 6 + w, y + 9], left: [x0 - 6 - w, y - 9, x0 - 6, y + 9], up: [x - w / 2, y0 - 22, x + w / 2, y0 - 4], down: [x - w / 2, y1 + 4, x + w / 2, y1 + 22] }[side]
  }
  const seoul = f => { const [x, y] = f.at(map.seoul); return [[x - 17, y - 12, x + 17, y + 12], [x - 3, y + 14, x - 3 + width(seoulName), y + 32]] }
  const meet = (a, b) => a[0] < b[2] + 3 && b[0] < a[2] + 3 && a[1] < b[3] + 1 && b[1] < a[3] + 1
  const free = (id, side, f, shown) => {
    const a = label(id, side, f); if (a[0] < 4 || a[1] < 2 || a[2] > f.W - 4 || a[3] > f.H - 2) return false
    return ![...seoul(f), ...ids.filter(o => o !== id).map(o => dot(o, f)), ...shown.map(o => label(o, near(o) && f.near ? near(o) : out[o].side, f))].some(b => meet(a, b))
  }
  const near = o => o === 'san-francisco' && 'right'
  const whole = [960, 1024, 1200, 1440, 1920].map(W => frame(W, 3.02, 1))
  const fresh = ids.filter(id => !LABEL[id])
  const covered = Object.keys(out).filter(o => {                          // a name placed by hand moves only if it would now cover a new dot
    const news = fresh.filter(n => C.cities[n].region === C.cities[o].region), v = VIEW[C.cities[o].region]
    return [frame(704, 2.8, .8, v), frame(1440, 3.02, 1, v)].some(f => news.some(n => meet(label(o, near(o) || out[o].side, f), dot(n, f))))
      || out[o].also.includes('wide') && whole.some(f => fresh.some(n => meet(label(o, out[o].side, f), dot(n, f))))
  })
  covered.forEach(o => delete out[o])
  for (const id of [...covered, ...fresh]) {
    const region = C.cities[id].region, placed = Object.keys(out), same = placed.filter(o => C.cities[o].region === region), has = c => placed.filter(o => out[o].also.includes(c))
    const zoom = (W, asp, k) => ({ ...frame(W, asp, k, VIEW[region]), near: true })
    const side = f => ['right', 'left', 'up', 'down'].find(s => free(id, s, f, same)), tablet = side(zoom(704, 2.8, .8)), desk = tablet || side(zoom(1200, 3.02, 1))
    out[id] = { side: desk || 'right', also: tablet ? [] : [desk ? 'late' : 'tight'] }
    if (desk && whole.every(f => free(id, desk, f, has('wide')))) out[id].also.push('wide')
    if (desk && free(id, desk, zoom(360, 2.6, .62), has('narrow').filter(o => same.includes(o)))) out[id].also.push('narrow')
  }
  return out
}

/* ---------- shared parts ---------- */
const logoSvg = fs.readFileSync(at('assets/logo.svg'), 'utf8')
const logo = id => logoSvg.replace(/\blr\b/g, id)                         // one gradient id per use
const boxes = JSON.parse(fs.readFileSync(at('assets/joint/boxes.json')))
const beams = JSON.parse(fs.readFileSync(at('assets/beam/beams.json')))
const src = (s, L, many) => `<p class="small src">${newTab(fill(SITE.ui[many ? 'sources' : 'source'][L], { s: s[L] }))}</p>`
const bookBtn = (L, long, cls = '') => `<a class="btn${cls}" href="${SITE.bookUrl}" ${out}>${SITE.ui[long ? 'bookLong' : 'book'][L]}</a>`

const both = (o, L) => [L, L === 'en' ? 'ko' : 'en'].map(l => [l, o[l]])         // a name in the language of the page, then in the other one

function header(p, L, lead) {
  const u = k => SITE.ui[k][L], here = dir(p, L), other = L === 'en' ? 'ko' : 'en'
  const items = ['services', 'approach', 'record', 'insights'].map(n => `<li><a href="${link(here, dir(n, L))}"${n === p ? ' aria-current="page"' : ''}>${SITE.nav[n][L]}</a></li>`).join('')
  return `<header class="bar${lead ? ' on-lead' : ''}"><div class="wrap bar-in">
<a class="logo" href="${link(here, dir('home', L))}" aria-label="${u('home')}"${p === 'home' ? ' aria-current="page"' : ''}>${logo('lr')}</a>
<button class="menu-btn" type="button" aria-expanded="false" aria-controls="menu"><i aria-hidden="true"></i><span class="vh">${u('menu')}</span></button>
<nav id="menu" aria-label="${u('menuLabel')}"><ul>${items}</ul></nav>
<a class="lang" href="${link(here, dir(p, other))}" hreflang="${other}" lang="${other}">${other === 'ko' ? '한국어' : 'English'}</a>
${bookBtn(L)}
</div></header>`
}

function footer(p, L) {
  const here = dir(p, L), t = SITE.close
  const call = p === 'contact' ? '' : `<div class="wrap call"><h2>${t.h2[L]}</h2><div><p>${t.p[L]}</p><p class="cta">${bookBtn(L, true)}<span>${fill(SITE.ui.write[L], { e: `<a href="mailto:${SITE.email}">${SITE.email}</a>` })}</span></p></div></div>`
  const pages = ['services', 'approach', 'record', 'insights', 'contact'].map(n => `<li><a href="${link(here, dir(n, L))}"${n === p ? ' aria-current="page"' : ''}>${SITE.nav[n][L]}</a></li>`).join('')
  const else_ = ['linkedin', 'monthly', 'daily'].map(k => `<li><a href="${SITE[k]}" ${out}>${amp(SITE.links[k][L])}</a></li>`).join('')
  return `<footer class="foot on-lead">${call}
<div class="wrap foot-in">
<address>${both(SITE.legal, L).map(([l, n]) => `<b lang="${l}">${n}</b>`).join('')}<a href="mailto:${SITE.email}">${SITE.email}</a></address>
<nav aria-label="${SITE.ui.footLabel[L]}"><ul>${pages}</ul></nav>
<nav aria-label="${SITE.ui.elsewhere[L]}"><ul>${else_}</ul></nav>
</div></footer>`
}

const top = (h1, lead, more = '') => `<div class="wrap top"><h1>${h1}</h1><p class="lead">${lead}</p>${more}</div>`

/* the joint: four layers that close once on the home page and when the visitor turns to the booking button on the contact page */
const LONG = '(min-width:60rem) and (min-aspect-ratio:1601/1000),(min-width:60rem) and (max-height:42.5rem)'   // windows wider than the picture; site.css uses the same condition
function joint(L, b, alt) {
  const set = (n, frac) => [960, 1440, 2160].map(v => `${b}img/joint/${n}-${v}.webp ${Math.round(v * frac)}w`).join(', ')
  const span = frac => `min(${Math.round(100 * frac)}vw,${Math.round(220 * frac)}svh - ${Math.round(25 * frac)}rem)`
  const img = (n, frac, extra = '') => {
    const [pw, ph] = boxes[n].px
    return `<img src="${b}img/joint/${n}-1440.webp" srcset="${set(n, frac)}" sizes="(min-width:60rem) ${span(frac)}, (min-width:44rem) ${Math.round(158 * frac)}vw, ${Math.round(113 * frac)}vw" width="${pw}" height="${ph}" alt="" decoding="async"${extra}>`
  }
  const half = (n, frac) => `<picture><source media="${LONG}" srcset="${set(n + '-wide', frac)}" sizes="${span(frac)}">${img(n, 1, ' fetchpriority="high"')}</picture>`
  const H = HOME.hero
  return `<div class="stage"><div class="joint" role="img" aria-label="${esc(alt)}">
<div class="half r">${half('right', 1.65)}<span class="mark">${H.right[L]}</span></div>
<div class="half l">${half('left', 1)}<span class="mark">${H.left[L]}</span></div>
<div class="lock">${img('lock', boxes.lock.width / 100)}</div>
<div class="keyclip"><div class="key">${img('key', boxes.key.width / 100)}</div></div>
</div></div>`
}
const beamVars = n => Object.entries(beams[n]).filter(([, v]) => typeof v === 'number').map(([k, v]) => `--${k}:${v}`).join(';')
const beamImg = (n, b, sizes, first) => { const m = beams[n]; return `<img src="${b}img/beam/${n}-${m.widths[1]}.webp" srcset="${m.widths.map(w => `${b}img/beam/${n}-${w}.webp ${w}w`).join(', ')}" sizes="${sizes}" width="${m.w}" height="${m.h}" alt="" decoding="sync"${first ? ' fetchpriority="high"' : ' loading="lazy"'}>` }

/* ---------- home ---------- */
function home(L, b) {
  const H = HOME.hero, P = HOME.proof, Q = HOME.questions, here = dir('home', L)
  const hero = `<section class="hero on-lead">
<div class="wrap hero-text">
<h1><span class="brand">${both(SITE.name, L).map(([l, n]) => `<span lang="${l}">${n}</span>`).join(' · ')}</span><span class="vh">: </span><span class="motto" lang="en">${H.key[L].split(/(?<=,) /).map(x => `<span>${amp(x)}</span>`).join(' ')}</span><span class="vh">: </span><span class="what">${H.h1[L]}</span></h1>
<p class="lead">${H.sub[L]}</p>
<p class="cta">${bookBtn(L, true)} <a class="more" href="${link(here, dir('record', L))}">${H.more[L]}</a></p>
</div>
${joint(L, b, H.picture[L])}
<div class="wrap note"><p>${H.note[L]} <a href="${H.noteUrl}" ${out}>${H.noteSource[L]}</a></p></div>
</section>`
  const way = '<svg viewBox="0 0 20 12" aria-hidden="true" focusable="false"><path d="M19 6H2M7 1 2 6l5 5"/></svg>'   // a license runs either way: one arrow to each side
  const proof = `<section class="proof" id="license" aria-labelledby="license-h">
<div class="wrap"><h2 id="license-h">${P.h2[L]}</h2></div>
<div class="beam two pair" style="${beamVars('two')}" role="img" aria-label="${esc(P.picture[L])}"><div class="track">${beamImg('two', b, '(min-width:44rem) 143vw, 960px')}</div><p class="on l"><b>${P.left.name[L]}</b><span>${P.left.place[L]}</span></p><p class="on k"><b>${way}${P.key[L]}${way}</b></p><p class="on r"><b>${P.right.name[L]}</b><span>${P.right.place[L]}</span></p></div>
<div class="wrap proof-in"><div>${P.p.map(x => `<p>${x[L]}</p>`).join('')}<p><a class="go" href="${link(here, dir('record', L), 'career')}">${P.go[L]}</a></p>${src(P.source, L)}</div></div>
</section>`
  const asks = `<section class="asks" id="questions" aria-labelledby="questions-h"><div class="wrap">
<h2 id="questions-h">${Q.h2[L]}</h2>
${Q.items.map(i => `<div class="ask"><h3>${i.q[L]}</h3><div><p>${i.a[L]}</p><p><a class="go" href="${link(here, dir(i.page, L), i.hash)}">${i.go[L]}</a></p></div></div>`).join('\n')}
</div></section>`
  return [hero, whole(proof), whole(asks)].join('\n')
}

/* ---------- services ---------- */
function services(L, b) {
  const F = SERV.finder, list = SERV.services, n = list.length
  for (const s of list) for (const g of F.groups) for (const v of s[g.id] ?? stop(`content/services.json: service "${s.id}" has no ${g.id}.`)) if (!g.options.some(o => o.id === v)) stop(`content/services.json: service "${s.id}" uses the unknown ${g.id} "${v}".`)
  const groups = F.groups.map(g => `<div class="fg g-${g.id}" role="group" aria-labelledby="f-${g.id}"><p id="f-${g.id}">${g.label[L]}</p><div class="opts">${g.options.map(o => `<div class="opt"><button type="button" class="pick" data-g="${g.id}" data-v="${o.id}" aria-pressed="false"${o.note ? ` aria-describedby="n-${o.id}"` : ''}><span class="t">${o.name[L]}</span> <em>${count(list, s => s[g.id].includes(o.id))}</em></button>${o.note ? `<p class="small" id="n-${o.id}">${amp(o.note[L])}</p>` : ''}</div>`).join('')}</div></div>`).join('\n')
  const rows = list.map(s => `<tr role="row" data-id="${s.id}"${F.groups.map(g => ` data-${g.id}="${s[g.id].join(' ')}"`).join('')}><th role="rowheader" scope="row">${amp(s.name[L])}</th><td role="cell">${amp(s.get[L])}</td></tr>`).join('\n')
  const text = {
    left: F.fit.left[L], right: F.fit.right[L], key: F.fit.key[L], one: F.fit.one[L],
    showing: F.showing[L], all: fill(F.all[L], { n }), subject: F.mail.subject[L], about: F.mail.about[L], list: F.mail.list[L], email: SITE.email,
    groups: Object.fromEntries(F.groups.map(g => [g.id, { label: g.label[L], options: Object.fromEntries(g.options.map(o => [o.id, o.name[L]])) }])),
  }
  const N = SERV.newco
  return whole(`${top(SERV.h1[L], SERV.lead[L])}
<section class="finder" id="finder" aria-labelledby="finder-h"><div class="wrap">
<h2 id="finder-h">${F.h2[L]}</h2>
<div class="controls">${groups}</div>
</div>
<div class="beam two fit" style="${beamVars('two')}" aria-hidden="true"><div class="track">${beamImg('two', b, '(min-width:44rem) 100vw, 960px')}</div><p class="on l"><b data-fit="field">${F.fit.left[L]}</b><span data-fit="stage"></span></p><p class="on k"><b data-fit="key">${fill(F.fit.key[L], { k: n })}</b></p><p class="on r"><b data-fit="need">${F.fit.right[L]}</b></p></div>
<div class="wrap">
<div class="status"><p aria-live="polite">${fill(F.all[L], { n })}</p><button type="button" class="link" data-clear hidden>${fill(F.clear[L], { n })}</button><a class="link" data-send href="mailto:${SITE.email}?subject=${encodeURIComponent(F.mail.subject[L])}" hidden>${F.send[L]}</a></div>
<div class="empty" hidden><p>${F.empty[L]}</p><a class="link" href="mailto:${SITE.email}?subject=${encodeURIComponent(F.mail.subject[L])}">${F.emptyAsk[L]}</a></div>
<table class="svc" role="table" aria-labelledby="finder-h"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">${F.th.service[L]}</th><th role="columnheader" scope="col">${F.th.get[L]}</th></tr></thead><tbody role="rowgroup">
${rows}
</tbody></table>
${src(SERV.servicesSource, L, true)}
</div>
<script type="application/json" id="finder-text">${JSON.stringify(text).replace(/</g, '\\u003c')}</script>
</section>
<section class="quiet" id="newco" aria-labelledby="newco-h"><div class="wrap"><h2 id="newco-h">${N.h2[L]}</h2><div><p>${N.p[L]}</p>${src(N.source, L)}</div></div></section>`)
}

/* ---------- approach ---------- */
function approach(L, b) {
  const S = APPR.steps, A = APPR.after, items = S.items
  const o = i => ({ s: items[i].name[L], a: items[i].from, b: items[i].to })
  const tabs = items.map((s, i) => `<button type="button" class="pick" role="tab" id="tab-${s.id}" aria-controls="${s.id}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}><span class="t">${fill(S.days[L], o(i))}</span></button>`).join('')
  const marks = items.map((s, i) => `<b class="on" data-i="${i}" style="--d:${s.from - 1}">${s.name[L]}</b>`).join('')
  const panels = items.map((s, i) => `<div class="step" id="${s.id}" role="tabpanel" aria-labelledby="tab-${s.id}" tabindex="-1">
<h2><span class="vh">${fill(S.days[L], o(i))}: </span>${s.name[L]}</h2>
<div class="do"><h3>${S.do[L]}</h3><ul>${s.do.map(d => `<li>${amp(d[L])}</li>`).join('')}</ul></div>
<div class="have"><h3>${fill(S.have[L], o(i))}</h3><p>${s.have[L]}</p>${items[i + 1] ? `<button type="button" class="btn line" data-next="${i + 1}">${fill(S.next[L], o(i + 1))}</button>` : ''}</div>
</div>`).join('\n')
  return whole(`${top(APPR.h1[L], APPR.lead[L])}
<section class="steps" id="days" aria-label="${S.label[L]}">
<div class="wrap"><div class="tabs" role="tablist" aria-label="${S.label[L]}">${tabs}</div></div>
<div class="beam hundred" data-at="0" style="${beamVars('hundred')}" role="img" aria-label="${esc(S.picture[L])}"><div class="track">${beamImg('hundred', b, '(min-width:120rem) 3264px, (min-width:45rem) 170vw, 1210px', true)}${marks}</div></div>
<div class="wrap panels">
${panels}
${src(S.source, L)}
</div>
</section>
<section class="quiet" id="after" aria-labelledby="after-h"><div class="wrap"><h2 id="after-h">${A.h2[L]}</h2><div><p>${A.p[L]}</p>${src(A.source, L)}</div></div></section>`)
}

/* ---------- record ---------- */
const aside = n => n.replace(/\([^)]*\)$/, m => `<wbr><span class="nb">${m}</span>`)      // a name in brackets moves to the next line as one piece
const nextRows = `style="--rows:${Math.ceil(planned.length / 2)}"`                       // rows of the list when it runs in two columns
const nextEvents = L => planned.map(e => {
  const name = C.names[e.name][L]
  const subj = fill(CT.askSubject[L], { e: name, m: monthY(e.start, L) })
  return `<li data-end="${e.end}"><p><b>${aside(amp(name))}</b><span>${C.cities[e.city][L]}, <span class="nb">${rangeY(e, L)}</span></span></p><a href="mailto:${SITE.email}?subject=${encodeURIComponent(subj)}">${CT.ask[L]}<span class="vh"> (${amp(name)})</span></a></li>`
}).join('')

function conferences(L) {
  const R = CT, t = (k, o = {}) => fill(R[k][L], { ...facts, ...o })
  const cname = id => C.cities[id][L]
  const ename = e => amp(C.names[e.name][L])
  const inCity = id => count(attended, e => e.city === id)
  const inRegion = r => count(attended, e => C.cities[e.city].region === r)
  const close = id => cityIds.some(k => routed(k) && Math.hypot(map.pts[k][0] - map.pts[id][0], map.pts[k][1] - map.pts[id][1]) < 25)   // Suzhou next to Shanghai: its line would lie on the other one
  const plan = Object.values(Object.fromEntries(planned.filter(e => !inCity(e.city) && routed(e.city) && !close(e.city)).map(e => [e.city, e])))       // planned cities JayJay has not been to for an event yet
  const pick = (attr, id, label, n, cls = '') => `<button type="button" class="pick${cls}" data-${attr}="${id}" aria-pressed="false"><span class="t">${label}</span> <em>${n}</em></button>`
  const types = [['all', facts.n], ['business', facts.p], ['scientific', facts.s]].map(([id, n]) => pick('type', id, R.types[id][L], n)).join('')

  const all = cityIds.filter(routed).concat(plan.map(e => e.city)), place = placeNames(all, cname, inCity, R.seoul?.[L] ?? '')
  const routes = all.map(id => `<path class="route${inCity(id) ? '' : ' plan'}" data-c="${id}" data-r="${C.cities[id].region}"${inCity(id) ? '' : ` data-end="${plan.find(e => e.city === id).end}"`} d="${map.routes[id]}"/>`).join('')
  const pts = all.map(id => {
    const [x, y] = map.pts[id], n = inCity(id)
    return `<span class="pt${n ? '' : ' plan'}${place[id].also.map(c => ' ' + c).join('')}" data-c="${id}" data-r="${C.cities[id].region}"${n ? '' : ` data-end="${plan.find(e => e.city === id).end}"`} style="--x:${x};--y:${y};--n:${SIZE(n)}px"><i></i><b class="${place[id].side}${id === 'san-francisco' ? ' n-right' : ''}">${cname(id)}</b></span>`
  }).join('') + cityIds.filter(beside).map(id => `<span class="pt beside tight" data-c="${id}" data-r="${C.cities[id].region}" style="--x:${map.seoul[0]};--y:${map.seoul[1]};--n:34px"><b class="left">${cname(id)}</b></span>`).join('')
  const seoul = `<span class="pt seoul"${inCity(SEOUL) ? ` data-c="${SEOUL}" data-r="${C.cities[SEOUL].region}"` : ''} style="--x:${map.seoul[0]};--y:${map.seoul[1]}"><i></i><b>${t('seoul')}</b></span>`
  const regions = ['eu', 'as', 'na'].map(r => {
    const cities = cityIds.filter(id => C.cities[id].region === r).sort((a, b) => inCity(b) - inCity(a) || (cname(a) < cname(b) ? -1 : 1))
    return `<div class="region" data-view="${VIEW[r].join(' ')}">${pick('place', r, R.regions[r][L], inRegion(r), ' r')}<ul hidden>${cities.map(id => `<li>${pick('place', id, cname(id), inCity(id))}</li>`).join('')}</ul></div>`
  }).join('')

  const row = e => {
    const role = e.role === 'speaker' ? `<span class="sp"> </span><small>${R.role.speaker[L]}, <a href="${e.link}" ${out}>${R.rolePage[L]}</a></small>` : ''
    const country = C.cities[e.city].country[L], named = country !== cname(e.city) && country !== '한국'   // Korean readers know where Seoul is
    const y = e.start.slice(0, 4)
    return `<tr class="row" role="row" data-k="${type2(e.type)}" data-c="${e.city}" data-r="${C.cities[e.city].region}"${recentYears.includes(y) ? '' : ' data-old'}><td class="d" role="cell"><time datetime="${e.start}">${range(e, L)}</time></td><td class="n" role="cell">${aside(ename(e))}${role}</td><td class="c" role="cell">${cname(e.city)}${named ? `<span class="ctry">, ${country}</span>` : ''}</td><td class="k" role="cell">${R.typeCell[e.type][L]}</td></tr>`
  }
  const groups = years.map(y => `<tbody role="rowgroup"><tr class="year" role="row"><th role="rowheader" scope="rowgroup" colspan="4">${L === 'ko' ? y + '년' : y}</th></tr>${attended.filter(e => e.start.startsWith(y)).map(row).join('')}</tbody>`).join('\n')
  const older = count(attended, e => !recentYears.includes(e.start.slice(0, 4)))
  const text = { showing: R.showing[L], clear: t('clear'), empty: R.empty[L], emptyAct: R.emptyAct[L], types: { business: R.emptyType.business[L], scientific: R.emptyType.scientific[L] } }
  const planNote = plan.map(e => `<span data-end="${e.end}" data-r="${C.cities[e.city].region}"> ${fill(R.mapPlan[L], { c: cname(e.city), m: monthY(e.start, L) })}</span>`).join('')

  return `<section class="conf" id="conferences" aria-labelledby="conferences-h">
<div class="wrap">
<div class="conf-top">
${whole(`<div class="conf-head"><h2 id="conferences-h">${t('h2')}</h2><p>${t('intro')} <small>${t('total')}</small></p><p>${t('contacts')} <small>${t('contactsSource')}</small></p></div>`)}
<div class="next"><h3>${t('next')}</h3><ul ${nextRows}>${nextEvents(L)}</ul><p class="small">${fill(R.write[L], { e: `<a href="mailto:${SITE.email}">${SITE.email}</a>` })}</p></div>
</div>
</div>
<div class="map" role="img" aria-label="${esc(t('mapLabel'))}"><svg viewBox="${FRAME.x} ${FRAME.y} ${FRAME.w} ${FRAME.h}" aria-hidden="true" focusable="false"><g><path class="land" d="${map.land}"/>${routes}</g></svg>${pts}${seoul}</div>
<div class="wrap">
<p class="small map-note">${t('mapNote')}${planNote}</p>
<div class="regions" role="group" aria-label="${t('placeLabel')}">${pick('place', '', R.regions.all[L], facts.n, ' r')}${regions}</div>
<div class="list">
<div class="filter"><div class="types" role="group" aria-label="${t('typeLabel')}">${types}</div><div class="status"><p aria-live="polite"></p><button type="button" class="link" data-clear hidden>${t('clear')}</button></div></div>
<div class="empty" hidden><p></p><button type="button" class="link" data-widen></button></div>
<table role="table" aria-labelledby="conferences-h"><thead role="rowgroup"><tr role="row">${['date', 'name', 'city', 'type'].map(k => `<th role="columnheader" scope="col">${R.th[k][L]}</th>`).join('')}</tr></thead>
${groups}</table>
${older ? `<button type="button" class="btn line older" data-older>${fill(R.older[L], { k: older })}</button>
` : ''}<p class="small source">${t('source', { d: fullDate(C.checked, L) })}</p>
</div>
</div>
<script type="application/json" id="record-text">${JSON.stringify(text).replace(/</g, '\\u003c')}</script>
</section>`
}

function record(L, b) {
  const K = REC.career, X = REC.license, T = REC.talks
  const start = Math.min(...K.items.map(i => months(i.from))), end = months(SITE.checked) + 1, span = end - start
  const pc = v => (v / span * 100).toFixed(2) + '%'
  const career = K.items.map(i => {
    const a = months(i.from) - start, z = (i.to ? months(i.to) : end) - start
    const mark = i.mark ? `<i class="deal" style="left:${pc(months(i.mark.at) - start)}"></i><small style="left:${pc(months(i.mark.at) - start)}">${i.mark.label[L]}</small>` : ''
    return `<li><p class="y">${i.years[L]}</p><div class="o"><h3>${i.org[L]}</h3><p>${i.role[L]}</p></div><p class="w">${amp(i.did[L])}</p><div class="span${i.mark ? ' marked' : ''}" aria-hidden="true"><i class="run" style="left:${pc(a)};width:${pc(z - a)}"></i>${mark}</div></li>`
  }).join('\n')
  const ref = r => { const x = X.refs[r]; return `<a href="${x.url}" ${out}>${x.text[L]}</a>` }
  const terms = X && X.rows.map(r => `<tr role="row"><th role="rowheader" scope="row">${r.term[L]}</th><td role="cell">${r.meaning[L]}</td><td role="cell">${r.refs.map(ref).join('<br>')}</td></tr>`).join('\n')
  const talks = T.items.map(i => `<li><p class="y">${i.when[L]}</p><div><h3>${i.what[L]}</h3><p>${i.where[L]}</p></div><p class="s">${i.url ? `<a href="${i.url}" ${out}>${i.source[L]}</a>` : i.source[L]}</p></li>`).join('\n')
  const toc = Object.entries(REC.toc).map(([id, t]) => `<li><a href="#${id}">${t[L]}</a></li>`).join('')
  return whole(`<section class="who" id="career" aria-labelledby="career-h">
<div class="wrap who-top">
<div class="who-text"><h1>${REC.h1[L]}</h1><p class="lead">${REC.lead[L]}</p><nav class="toc" aria-label="${SITE.ui.tocLabel[L]}"><p>${SITE.ui.tocLabel[L]}</p><ul>${toc}</ul></nav></div>
${portrait(L, b)}
</div>
<div class="wrap"><h2 class="vh" id="career-h">${K.h2[L]}</h2>
<ol class="career">${career}</ol>
<p class="axis small" aria-hidden="true"><span>${K.items.map(i => i.from.slice(0, 4)).sort()[0]}</span><span>${K.now[L]}</span></p>
<p class="study">${K.study[L]}</p>
${src(K.source, L)}
</div></section>
${X ? `<section class="license" id="license" aria-labelledby="license-h"><div class="wrap"><h2 id="license-h">${X.h2[L]}</h2>
<table class="terms" role="table" aria-labelledby="license-h"><thead role="rowgroup"><tr role="row">${['term', 'meaning', 'source'].map(k => `<th role="columnheader" scope="col">${X.th[k][L]}</th>`).join('')}</tr></thead><tbody role="rowgroup">
${terms}
</tbody></table>
</div></section>
` : ''}<section class="talks" id="talks" aria-labelledby="talks-h"><div class="wrap"><h2 id="talks-h">${T.h2[L]}</h2><ol>${talks}</ol></div></section>
`) + conferences(L)
}
let photo = null                                                          // set below when assets/portrait.* is there
const portrait = (L, b) => photo
  ? `<figure class="portrait"><img src="${b}img/portrait-640.webp" srcset="${b}img/portrait-640.webp 640w, ${b}img/portrait-1120.webp 1120w" sizes="(min-width:60rem) 25vw, 60vw" width="${photo.w}" height="${photo.h}" alt="${esc(REC.portrait[L])}"></figure>`
  : `<div class="portrait mark-only" role="img" aria-label="${esc(SITE.name[L])}">${logo('lp')}</div>`

/* ---------- insights ---------- */
function insights(L) {
  const Y = INS.monthly, D = INS.daily, list = [...Y.issues].sort((a, b) => a.month < b.month ? 1 : -1), n = list.length
  const mName = d => L === 'ko' ? `${split(d)[0]}년 ${split(d)[1]}월` : `${ML[split(d)[1] - 1]} ${split(d)[0]}`
  const short = d => L === 'ko' ? `${split(d)[1]}월` : ML[split(d)[1] - 1]
  const issues = list.map(i => `<li><p class="y"><time datetime="${i.month}">${mName(i.month)}</time></p><div><h3><a href="${i.url}" ${out}><span class="vh">${fill(Y.read[L], { m: short(i.month) })}: </span>${i.title[L]}</a></h3><p>${fill(Y.covers[L], { r: spoken(i.from, i.to, L) })}</p>${i.radar ? `<ul aria-label="${Y.radar[L]}">${i.radar.map(x => `<li>${amp(x[L])}</li>`).join('')}</ul>` : ''}</div></li>`).join('\n')
  return whole(`${top(fill(INS.h1[L], { N: WORDS[n] ?? n, n }), amp(INS.lead[L]))}
<section class="issues" id="monthly" aria-labelledby="monthly-h"><div class="wrap"><h2 class="vh" id="monthly-h">${Y.h2[L]}</h2>
<ol>${issues}</ol>
<div class="sub"><p>${Y.rule[L]}</p><a class="btn line" href="${Y.subscribeUrl}" ${out}>${Y.subscribe[L]}</a></div>
${src({ [L]: fill(Y.source[L], { d: fullDate(SITE.checked, L) }) }, L)}
</div></section>
<section class="quiet" id="daily" aria-labelledby="daily-h"><div class="wrap"><h2 id="daily-h">${D.h2[L]}</h2><div><p>${D.p[L]}</p><p><a class="go" href="${D.url}" ${out}>${D.go[L]}</a></p>${src(D.source, L)}</div></div></section>`)
}

/* ---------- contact ---------- */
function contact(L, b) {
  const t = SITE.close, W = CONT.rows
  return whole(`<section class="hero reach on-lead" id="call">
<div class="wrap hero-text">
<h1>${t.h2[L]}</h1>
<p class="lead">${t.p[L]}</p>
<p class="cta">${bookBtn(L, true, ' joins')}<span>${fill(SITE.ui.write[L], { e: `<a href="mailto:${SITE.email}">${SITE.email}</a>` })}</span></p>
</div>
${joint(L, b, CONT.picture[L])}
</section>
<section class="ways" id="ways"><div class="wrap ways-in">
<div class="next"><h2>${CT.next[L]}</h2><ul>${nextEvents(L)}</ul></div>
<div class="else"><h2>${CONT.other[L]}</h2><dl>
<div><dt>${W.email[L]}</dt><dd><a href="mailto:${SITE.email}">${SITE.email}</a></dd></div>
<div><dt>${W.linkedin[L]}</dt><dd><a href="${SITE.linkedin}" ${out}>${SITE.links.linkedin[L]}</a></dd></div>
</dl></div>
</div></section>`)
}

/* ---------- the page around each body ---------- */
const BODY = { home, services, approach, record, insights, contact }
const LEAD = new Set(['home', 'contact'])                                 // pages that open on teal
const head = (p, L, title, desc, color) => `<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="${color}">
<link rel="canonical" href="${full(p, L)}">
<link rel="alternate" hreflang="en" href="${full(p, 'en')}">
<link rel="alternate" hreflang="ko" href="${full(p, 'ko')}">
<link rel="alternate" hreflang="x-default" href="${full(p, 'en')}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE.name[L]}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${full(p, L)}">
<meta property="og:locale" content="${L === 'en' ? 'en_US' : 'ko_KR'}">
<meta property="og:locale:alternate" content="${L === 'en' ? 'ko_KR' : 'en_US'}">
<meta property="og:image" content="${SITE.url}/img/share-${L}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(HOME.hero.picture[L])}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${up(dir(p, L))}favicon.ico" sizes="32x32">
<link rel="icon" href="${up(dir(p, L))}img/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${up(dir(p, L))}img/icon-180.png">`
function page(p, L) {
  const here = dir(p, L), b = up(here), other = L === 'en' ? 'ko' : 'en'
  if (p === 'sky') { const { title, description } = SKY.T[L].page; return SKY.page({ L, b, head: head(p, L, title, description, '#061523'), home: link(here, dir('home', L)), other: link(here, dir(p, other)) }) }
  const t = TEXT[p], desc = fill(t.description[L], { ...facts, s: SERV.services.length })
  const org = {
    '@context': 'https://schema.org', '@type': 'Organization', name: SITE.name.en, alternateName: [SITE.name.ko, SITE.legal.ko], legalName: SITE.legal.en, url: SITE.url + '/', logo: SITE.url + '/img/icon-512.png', email: SITE.email, foundingDate: '2025',
    founder: { '@type': 'Person', name: 'JayJay Jang', alternateName: '장지웅', jobTitle: 'Founder and CEO', sameAs: SITE.linkedin },
  }
  return `<!doctype html>
<html lang="${L}">
<head>
${head(p, L, t.title[L], desc, LEAD.has(p) ? '#20808D' : '#FFFFFF')}
<script>document.documentElement.classList.add('js');matchMedia('(prefers-reduced-motion:reduce)').matches||document.documentElement.classList.add('will-join')</script>
<link rel="preload" href="${b}fonts/ieum-sans-${L === 'en' ? 'latin' : 'korean'}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${b}css/site.css">
<script src="${b}js/site.js" defer onerror="document.documentElement.classList.remove('will-join','js')"></script>
${p === 'home' ? `<script type="application/ld+json">${JSON.stringify(org).replace(/</g, '\\u003c')}</script>\n` : ''}</head>
<body class="${p}">
<a class="skip" href="#main">${SITE.ui.skip[L]}</a>
${header(p, L, LEAD.has(p))}
<main id="main">
${BODY[p](L, b)}
</main>
${whole(footer(p, L))}
${SKY ? SKY.corner(L, link(here, dir('sky', L))) + '\n' : ''}</body>
</html>
`
}

function missing() {                                                      // GitHub Pages serves this file at any address, so its links are absolute
  const m = SITE.missing
  const part = L => `<section lang="${L}"><h1>${m.h1[L]}</h1><p>${m.p[L]}</p><p><a href="${full('home', L)}">${m.go[L]}</a></p></section>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${m.title.en} | ${SITE.name.en}</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><style>body{margin:0;min-height:100vh;display:grid;align-content:center;gap:3rem;padding:2.5rem max(1.25rem,8vw);background:#20808D;color:#fff;font:1.0625rem/1.6 system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}h1{margin:0 0 .75rem;font-size:clamp(1.75rem,1.4rem + 1.6vw,2.75rem);line-height:1.15;letter-spacing:-.02em}p{margin:0 0 .75rem;max-width:34em}a{color:#fff;font-weight:600;display:inline-flex;align-items:center;min-height:2.75rem}:lang(ko){word-break:keep-all}:focus-visible{outline:3px solid #fff;outline-offset:3px}@media print{body{min-height:0;color:#000}a{color:inherit}}</style></head><body>${part('en')}${part('ko')}</body></html>\n`
}

/* ---------- write ---------- */
fs.rmSync(OUT, { recursive: true, force: true })
for (const d of ['css', 'js', 'fonts', 'img/joint', 'img/beam']) fs.mkdirSync(path.join(OUT, d), { recursive: true })
const read = files => files.map(f => fs.readFileSync(at('src', f), 'utf8')).join('\n')
const css = read(['tokens.css', 'site.css', ...(SKY ? ['sky-icon.css', 'sky/planet.css'] : [])])
const EMPTY = CLOSED && !PASSWORD                                         // nobody can open the site, so none of it is put online
if (!EMPTY) fs.writeFileSync(path.join(OUT, 'js/site.js'), read(['site.js', ...(SKY ? ['sky-icon.js'] : [])]))
if (!EMPTY) for (const d of ['joint', 'beam']) for (const f of fs.readdirSync(at('assets', d))) if (f.endsWith('.webp')) fs.copyFileSync(at('assets', d, f), path.join(OUT, 'img', d, f))
for (const f of fs.readdirSync(at('assets/icons'))) if (!CLOSED || !f.startsWith('share-')) fs.copyFileSync(at('assets/icons', f), path.join(OUT, f === 'favicon.ico' ? f : 'img/' + f))
const pic = fs.readdirSync(at('assets')).find(f => /^portrait\.(jpe?g|png|webp|avif|tiff?)$/i.test(f))
if (pic && !EMPTY) {                                                           // turned upright, cut to 4:5, converted to sRGB and stripped of camera data
  const W = 1120, H = 1400
  for (const w of [640, W]) await sharp(at('assets', pic)).rotate().resize(w, Math.round(w * H / W), { fit: 'cover', position: 'attention' }).toColourspace('srgb').webp({ quality: 82 }).toFile(path.join(OUT, `img/portrait-${w}.webp`))
  photo = { w: W, h: H }
}
const html = {}, closed = {}, seal = CLOSED && PASSWORD ? sealer(PASSWORD) : null, gateCss = fs.readFileSync(at('src/gate.css'), 'utf8'), gateJs = fs.readFileSync(at('src/gate.js'), 'utf8')
const every = f => { for (const p of Object.keys(PAGES)) for (const L of LANGS) f(dir(p, L) + 'index.html', p, L) }
const close = (f, p, L) => {                                              // the password page, with the real page encrypted inside
  const here = dir(p, L), other = L === 'en' ? 'ko' : 'en', langLink = `<a class="lang" href="${link(here, dir(p, other))}" hreflang="${other}" lang="${other}">${other === 'ko' ? '한국어' : 'English'}</a>`
  closed[f] = gate({ L, b: up(here), t: SITE.closed, name: SITE.name[L], email: SITE.email, logo: logo('lr'), langLink, sealed: seal && seal(html[f]), css: gateCss, js: gateJs })
}
every((f, p, L) => { html[f] = page(p, L); if (CLOSED) close(f, p, L) })
const isSky = f => /(^|\/)sky\//.test(f), only = keep => Object.fromEntries(Object.entries(html).filter(([f]) => keep(f)))
const small = await buildFonts({ root, out: OUT, pages: EMPTY ? closed : Object.fromEntries(Object.entries(only(f => !isSky(f))).map(([f, h]) => [f, h + (closed[f] ?? '')])) })
const skyMarks = SKY && !EMPTY ? await SKY.write({ root, out: OUT, pages: only(isSky), preview: PREVIEW }) : h => h
/* Browsers keep a file for ten minutes. Each link to a font, style or script therefore carries a mark of the file's content,
   so that a page never runs with an older file from before the last change. */
const marked = (text, file) => PREVIEW || !fs.existsSync(path.join(OUT, file)) ? text : text.replaceAll(file.split('/').pop(), m => `${m}?v=${crypto.createHash('sha256').update(fs.readFileSync(path.join(OUT, file))).digest('hex').slice(0, 8)}`)
const FONTS = ['fonts/ieum-sans-latin.woff2', 'fonts/ieum-sans-korean.woff2']
fs.writeFileSync(path.join(OUT, 'css/site.css'), FONTS.reduce(marked, css.replace('/*SMALL*/', small)))
const LINKED = [...FONTS, 'css/site.css', 'js/site.js']
every((f, p, L) => {
  html[f] = p === 'sky' ? skyMarks(html[f]) : LINKED.reduce(marked, html[f]); if (CLOSED) { close(f, p, L); closed[f] = LINKED.reduce(marked, closed[f]) }
  fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), closed[f] ?? html[f])
})
if (!PREVIEW) {
  /* Both files are online while the site is closed too. The password pages carry a noindex, and a search engine has to be allowed to open them to see it. */
  const alternate = (l, href) => `\n    <xhtml:link rel="alternate" hreflang="${l}" href="${href}"/>`
  const urls = Object.keys(PAGES).flatMap(p => LANGS.map(L => `  <url>\n    <loc>${full(p, L)}</loc>\n    <lastmod>${SITE.updated}</lastmod>${LANGS.map(l => alternate(l, full(p, l))).join('')}${alternate('x-default', full(p, 'en'))}\n  </url>`)).join('\n')
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`)
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`)
  fs.writeFileSync(path.join(OUT, '404.html'), missing())
  fs.writeFileSync(path.join(OUT, 'CNAME'), new URL(SITE.url).hostname + '\n')
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '')
}
console.log(PREVIEW ? 'Preview.' : !CLOSED ? 'The site is open.' : PASSWORD ? 'The site is closed. Every page asks for the password.' : 'The site is closed, and no password is set, so nobody can open it.')
console.log(`${Object.keys(html).length} pages written to ${path.basename(OUT)}/. ${facts.n} conferences, ${facts.c} cities, ${SERV.services.length} services, ${INS.monthly.issues.length} issues, portrait: ${photo ? 'photo' : 'logo'}.`)
