// Route map: Natural Earth projection turned so Seoul sits near the middle, Europe to the left and North America to the right.
import fs from 'node:fs'
import { geoNaturalEarth1, geoPath, geoInterpolate } from 'd3-geo'
import { feature } from 'topojson-client'
import { presimplify, simplify } from 'topojson-simplify'

const SEOUL = [126.978, 37.5665]
const S = 1000                                   // map units per radian
export const FRAME = { x: -2333, y: -1395, w: 4630, h: 1500 }   // whole-map view, map units
const projection = geoNaturalEarth1().rotate([-140, 0]).scale(S).translate([0, 0])

export function buildMap(cities) {
  let topo = JSON.parse(fs.readFileSync(new URL('../node_modules/world-atlas/land-50m.json', import.meta.url)))
  topo = simplify(presimplify(topo), 0.035)
  const land = feature(topo, topo.objects.land)
  const pad = 60
  const clipped = geoNaturalEarth1().rotate([-140, 0]).scale(S).translate([0, 0])
    .clipExtent([[FRAME.x - pad, FRAME.y - 260], [FRAME.x + FRAME.w + pad, FRAME.y + FRAME.h + 420]])
  const path = geoPath(clipped).digits(0)
  // leave out Antarctica and specks that only add weight
  const polys = land.features ? land.features.flatMap(f => f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.map(c => ({ type: 'Polygon', coordinates: c })) : [f.geometry]) : (land.geometry.type === 'MultiPolygon' ? land.geometry.coordinates.map(c => ({ type: 'Polygon', coordinates: c })) : [land.geometry])
  let d = ''
  for (const g of polys) {
    const lat = g.coordinates[0].reduce((m, p) => Math.max(m, p[1]), -90)
    if (lat < -60) continue
    if (path.area(g) < 60) continue
    d += path(g) || ''
  }
  const routes = {}
  const pts = {}
  const line = geoPath(projection).digits(1)
  for (const [id, c] of Object.entries(cities)) {
    const [x, y] = projection([c.lon, c.lat])
    pts[id] = [Math.round(x), Math.round(y)]
    const it = geoInterpolate(SEOUL, [c.lon, c.lat])
    routes[id] = 'M' + Array.from({ length: 41 }, (_, i) => projection(it(i / 40)).map(v => Math.round(v)).join(',')).join('L')
  }
  const [sx, sy] = projection(SEOUL)
  return { land: d, routes, pts, seoul: [Math.round(sx), Math.round(sy)] }
}
if ((process.argv[1]||"").endsWith('map.mjs')) {
  const { cities } = JSON.parse(fs.readFileSync('content/conferences.json'))
  const m = buildMap(cities)
  console.log('land bytes', m.land.length, m.seoul, m.pts)
  const F = FRAME
  fs.writeFileSync('/tmp/map.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${F.x} ${F.y} ${F.w} ${F.h}" width="1440"><rect x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}" fill="#fff"/><path d="${m.land}" fill="#DCE8E8"/>${Object.values(m.routes).map(r => `<path d="${r}" fill="none" stroke="#20808D" stroke-width="4"/>`).join('')}${Object.values(m.pts).map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="14" fill="#186670"/>`).join('')}</svg>`)
}
