/* The icon in the bottom right corner. Tonight's sky opens over the page, and the browser's Back button closes it. Without this script the icon is a plain link. */
;(() => {
  'use strict'
  const corner = document.querySelector('.sky-menu'), form = document.getElementById('sky-box'); if (!corner) return
  const root = document.documentElement, link = corner.querySelector('a'), calm = matchMedia('(prefers-reduced-motion:reduce)')

  /* the small moon has today's true phase: 0 is new, .5 is full */
  const turn = ((Date.now() / 864e5 - 10962.76) / 29.530588853 % 1 + 1) % 1, k = Math.cos(2 * Math.PI * turn), first = turn < .5 ? 1 : 0
  const lit = `M46 11.500a5 5 0 0 ${first} 0 10a${(Math.abs(k) * 5).toFixed(2)} 5 0 0 ${k > 0 ? 1 - first : first} 0-10z`
  for (const c of [document, form.content]) for (const p of c.querySelectorAll('.sk-lit')) p.setAttribute('d', lit)

  /* it comes alive once per visit, with its name, and whenever it is pointed at; it always finishes its round */
  let stay = false
  const alive = on => { stay = on; if (on) corner.classList.add('alive') }
  corner.addEventListener('animationiteration', e => { if (e.animationName === 'sk-orbit' && !stay) corner.classList.remove('alive') })
  link.addEventListener('pointerenter', () => alive(true))
  link.addEventListener('focus', () => { if (link.matches(':focus-visible')) { alive(true); stay = false } })
  for (const type of ['pointerleave', 'blur']) link.addEventListener(type, () => { stay = false; corner.classList.remove('hush') })
  addEventListener('keydown', e => { if (e.key === 'Escape') { corner.classList.add('hush'); corner.classList.remove('hello') } })

  /* the name must not lie on the note of the first screen: it sits a little higher there, and where that is not enough, the greeting waits until the note has scrolled away */
  const name = corner.querySelector('span'), note = document.querySelector('.note p')
  const lift = () => {
    let up = 0; if (!note) return up
    const text = document.createRange(), icon = link.getBoundingClientRect(), left = icon.right - name.offsetWidth - 8, foot = icon.top - 6; text.selectNodeContents(note)
    for (const line of [...text.getClientRects()].filter(q => q.right > left).sort((x, y) => y.top - x.top)) if (line.top < foot - up && line.bottom > foot - up - name.offsetHeight - 8) up = foot - line.top
    return up
  }
  const raise = () => { const up = lift(); name.style.setProperty('--up', Math.min(up, 24) + 'px'); return up <= 24 }
  for (const type of ['pointerenter', 'focus']) link.addEventListener(type, raise)
  const met = now => { try { if (now) sessionStorage.setItem('ieum-sky-met', '1'); return sessionStorage.getItem('ieum-sky-met') } catch { return true } }
  const greet = () => {
    if (box || !raise()) return
    removeEventListener('scroll', greet); met(true); corner.classList.add('hello'); alive(true); stay = false; setTimeout(() => corner.classList.remove('hello'), 6000)
  }
  if (!met()) setTimeout(() => { addEventListener('scroll', greet, { passive: true }); alive(true); stay = false; greet() }, 1500)

  /* the window of the planetarium: night grows out of the icon while its planet glides to the middle, and shrinks back into it */
  const tint = document.querySelector('meta[name=theme-color]'), day = tint.content
  let box = null, frame = null, wait = 0
  const play = (b, opening) => {
    const r = link.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 2
    const night = b.querySelector('.sky-night'), planet = b.querySelector('.sk'), p = planet.getBoundingClientRect()
    night.style.cssText = `left:${x - far}px;top:${y - far}px;width:${2 * far}px;height:${2 * far}px`
    const how = { duration: opening ? 700 : 450, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'both', direction: opening ? 'normal' : 'reverse' }, from = (e, transform) => e.animate([{ transform }, { transform: 'none' }], how).finished
    return Promise.all([from(night, `scale(${r.width * .42 / far})`), from(planet, `translate(${x - p.left - p.width / 2}px,${y - p.top - p.height / 2}px) scale(${r.width / p.width})`)]).catch(() => { })
  }
  function show(still) {
    const b = box = form.content.firstElementChild.cloneNode(true), f = frame = document.createElement('iframe'), t0 = Date.now()
    b.querySelector('.sky-shut').addEventListener('click', leave)
    b.addEventListener('cancel', e => { e.preventDefault(); leave() })
    b.addEventListener('close', () => { if (box === b) leave() })
    document.body.append(b); b.showModal(); root.classList.add('sky-on'); tint.content = '#061523'
    f.title = b.getAttribute('aria-label'); f.allow = 'geolocation; fullscreen'; f.src = link.href; b.append(f)
    wait = setInterval(() => {
      let page = null; try { page = f.contentDocument } catch { }
      if (page?.getElementById('gate') && !page.documentElement.classList.contains('known')) { clearInterval(wait); location.replace(link.href) }     // the closed site wants the password again
      else if (Date.now() - t0 > 15e3) b.querySelector('.sky-late').hidden = false
    }, 400)
    const full = () => { if (box === b) { b.classList.add('full'); root.classList.add('sky-full') } }
    still || calm.matches ? full() : play(b, true).then(full)
  }
  function hide() {
    const b = box, done = () => { b.close(); b.remove(); if (!box) { root.classList.remove('sky-on'); link.focus({ preventScroll: true }) } }
    box = null; clearInterval(wait); root.classList.remove('sky-full'); tint.content = day; frame.remove(); frame = null
    b.classList.remove('full', 'ready'); for (const e of b.querySelectorAll('.sky-shut,.sky-wait p')) e.remove()
    calm.matches ? done() : play(b, false).then(done)
  }
  function leave() {                                                          // once only: a second Back would leave the site
    if (!box || box.dataset.left) return
    if (history.state?.sky) { box.dataset.left = 'yes'; history.back() } else hide()
  }

  link.addEventListener('click', e => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    e.preventDefault(); if (box) return
    corner.classList.remove('hello'); history.pushState({ sky: true }, ''); show()
  })
  addEventListener('popstate', e => { if (e.state?.sky) box || show(); else if (box) hide() })
  addEventListener('message', e => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin) return
    if (e.data === 'sky:close') leave()
    else if (e.data === 'sky:shown') { clearInterval(wait); box.classList.add('ready'); frame.focus() }
  })
  if (history.state?.sky) show(true)                                          // the page was refreshed while the planetarium was open
})()
