(() => {
  const root = document.documentElement, find = s => document.querySelector(s), form = find('#gate'), field = find('#word'), note = find('#note'), KEPT = 'ieum-key'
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
  const parsed = document.readyState === 'loading' ? new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true })) : Promise.resolve()
  const show = async html => { await parsed; document.open(); document.write(html); document.close() }      // written any earlier, the page would be added to this one instead of replacing it
  const store = v => { try { v ? localStorage.setItem(KEPT, v) : localStorage.removeItem(KEPT) } catch { } }
  let kept, busy = false
  try { kept = localStorage.getItem(KEPT) } catch { }
  if (kept) (async () => show(await read(bytes(kept))))().catch(() => { store(); root.classList.remove('known'); field.focus() })
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return
    field.removeAttribute('aria-invalid')
    if (!field.value.trim()) { note.textContent = form.dataset.empty; return field.focus() }
    busy = true; note.textContent = form.dataset.wait
    try { const raw = await derive(field.value), html = await read(raw); store(btoa(String.fromCharCode(...raw))); await show(html) }
    catch { busy = false; note.textContent = form.dataset.wrong; field.setAttribute('aria-invalid', 'true'); field.select() }
  })
})()
