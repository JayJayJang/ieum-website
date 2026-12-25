(() => {
  'use strict'
  const $ = (s, c = document) => c.querySelector(s), $$ = (s, c = document) => [...c.querySelectorAll(s)]
  const root = document.documentElement
  const say = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k])
  const calm = matchMedia('(prefers-reduced-motion:reduce)')

  /* what the visitor chose stays in the address and, where the browser allows it, through a refresh */
  const query = () => new URLSearchParams(location.search)
  const recall = (key, names) => {
    const q = query(), o = {}; names.forEach(n => { if (q.get(n)) o[n] = q.get(n) })
    if (Object.keys(o).length) return o
    try { return JSON.parse(sessionStorage.getItem(key)) || {} } catch { return {} }
  }
  const address = (search, hash) => { try { history.replaceState(history.state, '', (search || location.pathname) + hash) } catch { } }
  const keep = (key, o) => {
    const q = query(); for (const [k, v] of Object.entries(o)) v ? q.set(k, v) : q.delete(k)
    const s = q.toString(); address(s ? '?' + s : '', location.hash)
    try { sessionStorage.setItem(key, JSON.stringify(o)) } catch { }
    langLink()
  }

  /* anything with an end date leaves the page once that date has passed */
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)      // date in Korea
  $$('[data-end]').forEach(el => { if (el.dataset.end < today) el.remove() })
  const next = $('.next'), ahead = next ? $$('li', next).length : 0
  if (next && !ahead) next.remove()
  else if (next) $('ul', next).style.setProperty('--rows', Math.ceil(ahead / 2))

  /* header: teal over a teal first screen, white after it; menu on small screens */
  const bar = $('.bar'), hero = $('.hero'), menu = $('#menu'), menuBtn = $('.menu-btn')
  if (hero) new IntersectionObserver(([e]) => bar.classList.toggle('on-lead', e.isIntersecting), { rootMargin: `-${bar.offsetHeight}px 0px 0px` }).observe(hero)
  const setMenu = open => { menuBtn.setAttribute('aria-expanded', open); menu.classList.toggle('open', open) }
  menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'))
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false) })
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); menuBtn.focus() } })
  document.addEventListener('pointerdown', e => { if (menu.classList.contains('open') && !bar.contains(e.target)) setMenu(false) })
  matchMedia('(min-width:60rem)').addEventListener('change', () => setMenu(false))

  /* the address names the section in view, so it can be shared; the language link opens the same section with the same choices */
  const sections = $$('main section[id]'), lang = $('.lang'), langBase = lang.getAttribute('href')
  let here = sections.some(x => '#' + x.id === location.hash) ? location.hash.slice(1) : ''
  function langLink() { lang.setAttribute('href', langBase + location.search + (here ? '#' + here : '')) }
  const locate = () => {
    const line = bar.offsetHeight + innerHeight * .3
    const s = scrollY < 8 ? null : sections.filter(x => x.getBoundingClientRect().top <= line).pop()
    const id = s ? s.id : ''
    if (id === here) return
    here = id; address(location.search, id ? '#' + id : ''); langLink()
  }
  let wait = 0
  addEventListener('scroll', () => { if (!wait) wait = setTimeout(() => { wait = 0; locate() }, 200) }, { passive: true })
  langLink()
  const place = 'ieum-place'
  lang.addEventListener('click', e => {                                        // remember the exact spot inside the section
    const s = here && document.getElementById(here); if (!s || e.ctrlKey || e.metaKey || e.shiftKey) return     // a new tab opens at the section's top
    const b = s.getBoundingClientRect()
    try { sessionStorage.setItem(place, JSON.stringify({ id: here, at: (bar.offsetHeight - b.top) / b.height, t: Date.now() })) } catch { return }
    lang.setAttribute('href', langBase + location.search)                      // without the section name, or the browser would slide on to the section's top
  })
  function restore() {
    let o; try { o = JSON.parse(sessionStorage.getItem(place)); sessionStorage.removeItem(place) } catch { }
    const s = o && Date.now() - o.t < 15e3 && document.getElementById(o.id); if (!s) return
    const b = s.getBoundingClientRect(); scrollTo({ top: scrollY + b.top + b.height * o.at - bar.offsetHeight, behavior: 'instant' })
  }

  /* the joint closes once: on the home page when its pictures are ready, on the contact page when the visitor turns to the booking button */
  const joint = $('.joint')
  if (joint && root.classList.contains('will-join')) {
    const close = () => joint.classList.add('joined'), button = $('.joins')
    if (button) for (const t of ['pointerenter', 'focus', 'click']) button.addEventListener(t, close, { once: true })
    else {
      const ready = Promise.all($$('img', joint).map(i => i.decode().catch(() => { })))
      Promise.race([ready, new Promise(r => setTimeout(r, 4000))]).then(() => setTimeout(close, 450))
    }
  }

  /* a beam shows the timbers' own colors until its picture has arrived, so the lettering on it can always be read */
  $$('.beam img').forEach(i => {
    const done = () => i.parentElement.classList.add('ready')
    if (i.complete && i.naturalWidth) done(); else i.addEventListener('load', done, { once: true })
  })

  /* services: field, stage and need narrow the table */
  const finder = $('.finder')
  if (finder) {
    const text = JSON.parse($('#finder-text').textContent), keys = Object.keys(text.groups)
    const rows = $$('.svc tbody tr', finder).map(el => ({ el, name: $('th', el).textContent, has: Object.fromEntries(keys.map(k => [k, el.dataset[k].split(' ')])) }))
    const btns = $$('.pick', finder), status = $('.status p', finder), clear = $('[data-clear]', finder), send = $('[data-send]', finder), empty = $('.empty', finder), table = $('.svc', finder)
    const state = Object.fromEntries(keys.map(k => [k, '']))
    const fits = (r, s) => keys.every(k => !s[k] || r.has[k].includes(s[k]))
    const draw = act => {
      const list = rows.filter(r => fits(r, state)), on = keys.some(k => state[k])
      rows.forEach(r => { r.el.hidden = !list.includes(r) })
      btns.forEach(b => {
        const { g, v } = b.dataset, n = rows.filter(r => fits(r, { ...state, [g]: v })).length
        b.setAttribute('aria-pressed', state[g] === v); $('em', b).textContent = n
      })
      const c = k => text.groups[k].options[state[k]]
      Object.entries({ field: c('field') || text.left, stage: c('stage') || '', key: list.length === 1 ? text.one : say(text.key, { k: list.length }), need: c('need') || text.right }).forEach(([k, v]) => {
        const e = $(`[data-fit=${k}]`, finder); if (e.textContent === v) return
        e.textContent = v; if (act && !calm.matches && e.animate) e.animate([{ opacity: 0 }, {}], 150)
      })
      status.textContent = on ? say(text.showing, { k: list.length, n: rows.length }) : text.all
      clear.hidden = !on; send.hidden = !on || !list.length; empty.hidden = list.length > 0; table.hidden = !list.length
      const chosen = keys.filter(k => state[k]).map(k => `${text.groups[k].label}: ${text.groups[k].options[state[k]]}`)
      const body = [...chosen, '', ...(list.length ? [text.list, ...list.map(r => '- ' + r.name), ''] : []), text.about, ''].join('\r\n')
      const mail = `mailto:${text.email}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(body)}`
      send.href = mail; $('a', empty).href = mail
    }
    const choose = o => {                                                       // services that stay in the table slide to their new place
      const was = new Map(rows.filter(r => !r.el.hidden).map(r => [r, r.el.getBoundingClientRect().top - table.getBoundingClientRect().top]))
      Object.assign(state, o); draw(true); keep('services', state)
      if (calm.matches || !rows[0].el.animate) return
      rows.filter(r => !r.el.hidden).forEach(r => {
        const gap = was.has(r) ? was.get(r) - (r.el.getBoundingClientRect().top - table.getBoundingClientRect().top) : 0
        if (gap || !was.has(r)) r.el.animate([was.has(r) ? { transform: `translateY(${gap}px)` } : { opacity: 0 }, {}], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' })
      })
    }
    btns.forEach(b => b.addEventListener('click', () => { const { g, v } = b.dataset; choose({ [g]: state[g] === v ? '' : v }) }))
    clear.addEventListener('click', () => { choose(Object.fromEntries(keys.map(k => [k, '']))); btns[0].focus({ preventScroll: true }) })
    const saved = recall('services', keys)
    keys.forEach(k => { if (text.groups[k].options[saved[k]]) state[k] = saved[k] })
    draw(); keep('services', state)
  }

  /* approach: one stage in view at a time, and the beam slides to it */
  const steps = $('.steps')
  if (steps) {
    const tabs = $$('[role=tab]', steps), panels = $$('.step', steps), beam = $('.hundred', steps)
    const show = (i, act) => {
      if (act) steps.classList.add('moved')
      tabs.forEach((t, n) => { t.setAttribute('aria-selected', n === i); t.tabIndex = n === i ? 0 : -1 })
      panels.forEach((p, n) => { p.hidden = n !== i })
      beam.dataset.at = i
      if (act) keep('approach', { stage: i ? panels[i].id : '' })
    }
    const at = () => +beam.dataset.at, go = i => { if (i >= 0 && i < tabs.length && i !== at()) show(i, true) }
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => go(i))
      t.addEventListener('keydown', e => {
        const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (n === undefined) return
        e.preventDefault(); const k = (n + tabs.length) % tabs.length; go(k); tabs[k].focus()
      })
    })
    $$('[data-next]', steps).forEach(b => b.addEventListener('click', () => {
      go(+b.dataset.next); tabs[at()].focus({ preventScroll: true })
      const top = $('.tabs', steps).getBoundingClientRect().top - bar.offsetHeight - 12
      if (top < 0) scrollBy({ top })
    }))
    let from = null                                                             // the beam answers a click on a timber and a sideways swipe
    beam.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY] })
    beam.addEventListener('pointerup', e => {
      if (!from) return
      const dx = e.clientX - from[0], dy = e.clientY - from[1]; from = null
      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.5) return go(at() + (dx < 0 ? 1 : -1))
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) return
      const b = $('img', beam).getBoundingClientRect(), v = getComputedStyle(beam), x0 = +v.getPropertyValue('--x0'), x1 = +v.getPropertyValue('--x100')
      const day = ((e.clientX - b.left) / b.width - x0) / (x1 - x0) * 100
      if (day >= 0 && day <= 100) go(day < 30 ? 0 : day < 70 ? 1 : 2)
    })
    beam.addEventListener('pointercancel', () => { from = null })
    show(Math.max(0, panels.findIndex(p => p.id === recall('approach', ['stage']).stage)))
  }

  /* conferences: one state (type, place) drives the map, the counts and the list */
  const conf = $('.conf')
  if (conf) {
    const text = JSON.parse($('#record-text').textContent)
    const rows = $$('.row', conf).map(el => ({ el, type: el.dataset.k, city: el.dataset.c, region: el.dataset.r, old: 'old' in el.dataset }))
    const typeBtns = $$('[data-type]', conf), placeBtns = $$('[data-place]', conf)
    const map = $('.map', conf), marks = $$('.pt[data-c],.route', map)
    const status = $('.status p', conf), clear = $('[data-clear]', conf), older = $('[data-older]', conf)
    const empty = $('.empty', conf), widen = $('[data-widen]', conf), planNote = $$('.map-note [data-r]', conf)
    const places = new Map(placeBtns.filter(b => b.dataset.place).map(b => [b.dataset.place, { btn: b, name: $('.t', b).textContent, region: b.closest('.region').firstElementChild.dataset.place, view: b.closest('.region').dataset.view.split(' ').map(Number) }]))
    const state = { type: 'all', place: '', all: false }

    const isType = (r, t) => t === 'all' || r.type === t
    const isPlace = (r, p) => !p || r.city === p || r.region === p
    const num = (t, p) => rows.reduce((n, r) => n + (isType(r, t) && isPlace(r, p)), 0)

    let still = 0
    const look = place => {                       // move the map to a region, or back to the whole map
      const box = map.getBoundingClientRect(); if (!box.width) return
      const asp = box.width / box.height, p = places.get(place)
      map.classList.toggle('near', !!p)
      clearTimeout(still); map.style.transition = ''; still = setTimeout(() => { map.style.transition = 'none' }, 600)   // the right region shows even if a browser drops the movement
      if (!p) return ['--vx', '--vy', '--vw'].forEach(v => map.style.removeProperty(v))
      const [cx, cy, w, h] = p.view, vw = Math.max(w, h * asp)
      map.style.setProperty('--vx', Math.round(cx - vw / 2)); map.style.setProperty('--vy', Math.round(cy - vw / asp / 2)); map.style.setProperty('--vw', Math.round(vw))
    }

    const draw = () => {
      const { type, place } = state, filtered = type !== 'all' || !!place
      let shown = 0
      rows.forEach(r => { const ok = isType(r, type) && isPlace(r, place) && (filtered || state.all || !r.old); r.el.hidden = !ok; shown += ok })
      $$('tbody', conf).forEach(b => { b.hidden = !$('.row:not([hidden])', b) })
      typeBtns.forEach(b => { b.setAttribute('aria-pressed', b.dataset.type === type); $('em', b).textContent = num(b.dataset.type, place) })
      placeBtns.forEach(b => {
        const id = b.dataset.place, n = num(type, id); $('em', b).textContent = n
        b.setAttribute('aria-pressed', id === place); b.disabled = !n && id !== place
      })
      $$('.region', conf).forEach(g => { const id = g.firstElementChild.dataset.place; const open = !!place && places.get(place).region === id; g.classList.toggle('open', open); g.lastElementChild.hidden = !open })
      planNote.forEach(n => { n.hidden = type === 'scientific' || !!place && places.get(place).region !== n.dataset.r })
      marks.forEach(m => {
        const { c, r } = m.dataset
        m.classList.toggle('off', !m.matches('.seoul') && !num(type, c) && !(m.classList.contains('plan') && type !== 'scientific') || (m.matches('.route') && !!place && c !== place && r !== place))
        m.classList.toggle('sel', c === place)
        m.classList.toggle('in', !!place && r === places.get(place).region)
      })
      status.textContent = say(text.showing, { k: shown, n: rows.length })
      clear.hidden = !filtered
      if (older) older.hidden = filtered || state.all
      empty.hidden = shown > 0
      if (!shown) {
        const o = { t: text.types[type], p: places.get(place).name }
        $('p', empty).textContent = say(text.empty, o); widen.textContent = say(text.emptyAct, o)
      }
      look(place)
    }

    const choose = o => { Object.assign(state, o); draw(); keep('conferences', { type: state.type === 'all' ? '' : state.type, place: state.place }) }
    typeBtns.forEach(b => b.addEventListener('click', () => choose({ type: b.dataset.type })))
    placeBtns.forEach(b => b.addEventListener('click', () => choose({ place: state.place === b.dataset.place ? '' : b.dataset.place })))
    clear.addEventListener('click', () => { choose({ type: 'all', place: '' }); typeBtns[0].focus({ preventScroll: true }) })
    widen.addEventListener('click', () => { choose({ type: 'all' }); placeBtns.find(b => b.dataset.place === state.place).focus({ preventScroll: true }) })
    older?.addEventListener('click', () => { state.all = true; draw(); const first = rows.find(r => r.old).el; first.tabIndex = -1; first.focus({ preventScroll: true }) })

    /* pointing at a city, in the list or on the map, picks out its route */
    const hot = c => marks.forEach(m => m.classList.toggle('hot', m.dataset.c === c))
    placeBtns.forEach(b => {
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hot(b.dataset.place) })
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) hot(b.dataset.place) })
      for (const t of ['pointerleave', 'blur']) b.addEventListener(t, () => hot(''))
    })
    const nearest = e => {
      const box = map.getBoundingClientRect(); let best = null, bd = 18
      marks.forEach(m => { if (!m.matches('.pt:not(.beside)') || !places.has(m.dataset.c)) return; const b = m.getBoundingClientRect(), d = Math.hypot(b.x - e.clientX, b.y - e.clientY); if (d < bd) { bd = d; best = m.dataset.c } })
      return best && !places.get(best).btn.disabled ? best : ''
    }
    map.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { const c = nearest(e); hot(c); map.style.cursor = c ? 'pointer' : '' } })
    map.addEventListener('pointerleave', () => hot(''))
    map.addEventListener('click', e => { const c = nearest(e); if (c) choose({ place: state.place === c ? '' : c }) })

    let settle; addEventListener('resize', () => { clearTimeout(settle); settle = setTimeout(() => look(state.place), 120) })
    const saved = recall('conferences', ['type', 'place'])
    if (typeBtns.some(b => b.dataset.type === saved.type)) state.type = saved.type
    if (places.has(saved.place)) state.place = saved.place
    draw(); keep('conferences', { type: state.type === 'all' ? '' : state.type, place: state.place })
  }

  restore()
})()
