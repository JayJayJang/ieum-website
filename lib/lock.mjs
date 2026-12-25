// The closed site. While "open" is false in content/site.json, every page asks for a password, and its own content is in the file only encrypted.
// The password is never in this repository: it is the repository secret SITE_PASSWORD, which only the build can read.
import crypto from 'node:crypto'

const ROUNDS = 600000                                                     // makes every guess at the password slow
const SALT = 'b8ZixVuFrmkeVf0CZqFomg=='                                       // public by design; it stays the same so that visitors enter the password once per browser

export function sealer(password) {                                        // returns a function that encrypts one page
  const key = crypto.pbkdf2Sync(password, Buffer.from(SALT, 'base64'), ROUNDS, 32, 'sha256')
  return html => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv)
    const data = Buffer.concat([c.update(html, 'utf8'), c.final(), c.getAuthTag()])
    return JSON.stringify({ salt: SALT, rounds: ROUNDS, iv: iv.toString('base64'), data: data.toString('base64') })
  }
}

/* The page a visitor sees while the site is closed. Without a password in the build there is no field, and the file holds no content at all. */
export function gate({ L, b, t, name, email, logo, langLink, sealed, css, js }) {
  const mail = s => s.replace('{e}', `<a href="mailto:${email}">${email}</a>`)
  const form = sealed ? `<p class="lead">${t.p[L]}</p>
<form id="gate" data-empty="${t.empty[L]}" data-wrong="${t.wrong[L]}" data-wait="${t.wait[L]}" novalidate>
<label for="word">${t.label[L]}</label>
<div class="entry"><input id="word" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-describedby="note" autofocus><button class="btn" type="submit">${t.go[L]}</button></div>
<p id="note" role="status"></p>
</form>
<noscript><p class="lead">${t.script[L]}</p></noscript>` : ''
  return `<!doctype html>
<html lang="${L}">
<head>
<meta charset="utf-8">
<title>${name}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#20808D">
<meta property="og:title" content="${name}">
<link rel="icon" href="${b}favicon.ico" sizes="32x32">
<link rel="icon" href="${b}img/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${b}img/icon-180.png">
${sealed ? `<script>try{localStorage.getItem('ieum-key')&&document.documentElement.classList.add('known')}catch{}</script>\n` : ''}<link rel="preload" href="${b}fonts/ieum-sans-${L === 'en' ? 'latin' : 'korean'}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${b}css/site.css">
<style>${css}</style>
</head>
<body class="gate on-lead">
<header class="bar on-lead"><div class="wrap bar-in"><span class="logo" role="img" aria-label="${name}">${logo}</span>${langLink}</div></header>
<main><div class="wrap">
<h1>${t.h1[L]}</h1>
${form}
<p class="reach-us">${mail(sealed ? t.ask[L] : t.write[L])}</p>
</div></main>
${sealed ? `<script type="application/json" id="seal">${sealed}</script>\n<script>${js}</script>\n` : ''}</body>
</html>
`
}
