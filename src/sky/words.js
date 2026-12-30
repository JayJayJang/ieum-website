// The words on the page. All texts sit in content/sky*.json in English and Korean; the build puts one language into the page (lib/sky.mjs).

const W = JSON.parse(document.getElementById('words').textContent), here = new URL(import.meta.url);
export const KO = document.documentElement.lang === 'ko', LOCALE = KO ? 'ko-KR' : 'en-US', NAMES = W.names;

/** The address of a file of the planetarium, with the same version mark as this script. */
export const asset = path => { const u = new URL('../' + path, here); u.search = here.search; return u.href; };

// ---- Korean particles ------------------------------------------------------------------------
// {place:은} in a text becomes 서울은 or 제주는: the particle follows the last sound of the word before it. Notes in brackets are not spoken.
const PARTICLES = { 은: '는', 이: '가', 을: '를', 과: '와', 으로: '로', 이며: '며' };
function ending(word) {                                    // 0 after a vowel, 8 after ㄹ, another number after any other consonant
  const c = word.replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]+$/u, '').at(-1) || '', k = c.charCodeAt(0) - 0xac00;
  if (k >= 0 && k < 11172) return k % 28; if (/\d/.test(c)) return [21, 8, 0, 16, 0, 0, 1, 8, 8, 0][c];
  return /[lr]/i.test(c) ? 8 : /[mnευο]/i.test(c) ? 4 : 0;
}
const particle = (word, p) => { const e = ending(word); return word + (e && !(e === 8 && p === '으로') ? p : PARTICLES[p]); };

// ---- texts -------------------------------------------------------------------------------------
export const get = key => key.split('.').reduce((o, k) => o?.[k], W);
export const fill = (text, vars = {}) => text.replace(/\{(\w+)(?::([^}]+))?\}/g, (all, k, p) => {
  if (vars[k] === undefined || vars[k] === null) { console.warn(`no value for ${all} in "${text}"`); return ''; }
  return p ? particle(String(vars[k]), p) : vars[k];
});
export function t(key, vars) { const text = get(key); if (typeof text !== 'string') { console.warn(`no text for ${key}`); return ''; } return fill(text, vars); }
export const cap = s => s[0].toUpperCase() + s.slice(1);
export const list = names => names.length < 2 ? names.join('') : KO
  ? names.length === 2 ? `${particle(names[0], '과')} ${names[1]}` : names.join(', ')
  : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** 146 million, or 1억 4,600만 */
export function big(n, digits = 2) {
  if (n < 1e4 || (!KO && n < 1e6)) return Math.round(n).toLocaleString(LOCALE);
  let v = n < 1e6 ? Math.round(n) : +n.toPrecision(digits); if (!KO) return v < 1e9 ? `${+(v / 1e6).toFixed(2)} million` : `${+(v / 1e9).toFixed(2)} billion`;
  const out = []; for (const [unit, word] of [[1e8, '억'], [1e4, '만'], [1, '']]) { const q = Math.floor(v / unit); v -= q * unit; if (q) out.push(q.toLocaleString(LOCALE) + word); }
  return out.join(' ');
}
/** How long a text takes to read, in seconds, at an unhurried pace. */
export const reading = s => KO ? (s.match(/[가-힣]/g)?.length || 0) / 5.3 + (s.match(/[\d.,]+|[A-Za-z]+/g)?.length || 0) * .45 : s.split(/\s+/).filter(Boolean).length / 2.55;

/** What to call a place: its name, the visitor's own spot, or bare coordinates. */
export function placeName(p) {
  if (p.mine) return p.near ? t('mine.near', { place: placeName(p.near) }) : t('mine.name');
  if (p.custom) return [t(p.lat < 0 ? 'places.south' : 'places.north', { n: Math.abs(p.lat).toFixed(1) }), t(p.lon < 0 ? 'places.west' : 'places.east', { n: Math.abs(p.lon).toFixed(1) })].join(', ');
  return KO ? p.ko || p.name : p.name;
}
