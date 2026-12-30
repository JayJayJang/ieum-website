// Cuts Wanted Sans (SIL Open Font License 1.1) down to the characters the pages use, in two files.
// The Latin file also carries the few Hangul syllables that the English pages show.
import fs from 'node:fs'
import path from 'node:path'
import subsetFont from 'subset-font'

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"' }
const text = h => h.replace(/<style[\s\S]*?<\/style>|<path[^>]*>/g, '').replace(/&(amp|lt|gt|quot);/g, (_, n) => NAMED[n])
const isKorean = c => /[\u1100-\u11ff\u3000-\u318f\uac00-\ud7af\uff00-\uffef]/.test(c)

export async function buildFonts({ root, out, pages, name = 'ieum-sans' }) {
  const source = fs.readFileSync(path.join(root, 'node_modules/wanted-sans/fonts/webfonts/variable/complete/woff2/WantedSansVariable.woff2'))
  const chars = keep => new Set(Object.entries(pages).filter(([f]) => keep(f)).flatMap(([, h]) => [...text(h)]))
  const all = chars(() => true), english = chars(f => !f.startsWith('ko/'))
  const korean = [...all].filter(isKorean).sort(), small = [...new Set([...[...english].filter(isKorean), ...'한국어이음'])].sort()
  const latin = new Set([...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), ...'\u00a0©®·×–—‘’“”…•€£¥₩éüöäß°', ...[...all].filter(c => c > '~' && !isKorean(c))])
  const cut = (set, part) => subsetFont(source, [...set].join(''), { targetFormat: 'woff2', variationAxes: { wght: { min: 400, max: 700 } } }).then(b => { fs.writeFileSync(path.join(out, 'fonts', `${name}-${part}.woff2`), b); return Math.round(b.length / 1024) })
  const kb = await Promise.all([cut([...latin, ...small], 'latin'), cut(korean, 'korean')])
  fs.copyFileSync(path.join(root, 'node_modules/wanted-sans/fonts/OFL.txt'), path.join(out, 'fonts/OFL.txt'))
  console.log(`fonts ${name}: Latin ${kb[0]} KB, Korean ${kb[1]} KB (${korean.length} characters)`)
  return ',' + small.map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase()).join(',')   // added to the Latin file's range in the stylesheet
}
