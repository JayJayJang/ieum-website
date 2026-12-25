(() => {
  const root = document.documentElement, find = s => document.querySelector(s), form = find('#gate'), field = find('#word'), note = find('#note'), KEPT = 'ieum-key', WEEK = 7 * 864e5
  const seal = JSON.parse(find('#seal').textContent), sub = crypto.subtle
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
  const derive = async word => {                                          // the password never leaves the visitor's browser
    const base = await sub.importKey('raw', new TextEncoder().encode(word.normalize('NFC').trim()), 'PBKDF2', false, ['deriveBits'])
    return new Uint8Array(await sub.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(seal.salt), iterations: seal.rounds }, base, 256))
  }
  const read = async raw => {                                             // fails if the key is wrong
    const key = await sub.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
    return new TextDecoder().decode(await sub.decrypt({ name: 'AES-GCM', iv: bytes(seal.iv) }, key, bytes(seal.data)))
  }
  /* The real page replaces this one only once this one has loaded in full. Any earlier, the browser drops the script of the new page when it has to fetch it. */
  const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise(r => { addEventListener('load', () => setTimeout(r), { once: true }); setTimeout(r, 8000) })
  const show = async html => { await loaded; document.open(); document.write(html); document.close() }
  /* the browser keeps the key, never the password, and forgets it one week after the password was entered */
  const keep = raw => { try { localStorage.setItem(KEPT, JSON.stringify({ key: btoa(String.fromCharCode(...raw)), at: Date.now() })) } catch { } }
  const kept = () => { try { const o = JSON.parse(localStorage.getItem(KEPT)); return Date.now() - o.at < WEEK ? bytes(o.key) : null } catch { return null } }
  const ask = () => { try { localStorage.removeItem(KEPT) } catch { } root.classList.remove('known'); field.focus() }
  const key = kept(); let busy = false
  if (key) (async () => show(await read(key)))().catch(ask)
  else if (root.classList.contains('known')) ask()
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return
    field.removeAttribute('aria-invalid')
    if (!field.value.trim()) { note.textContent = form.dataset.empty; return field.focus() }
    busy = true; note.textContent = form.dataset.wait
    try { const raw = await derive(field.value), html = await read(raw); keep(raw); await show(html) }
    catch { busy = false; note.textContent = form.dataset.wrong; field.setAttribute('aria-invalid', 'true'); field.select() }
  })
})()
