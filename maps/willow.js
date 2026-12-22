/* Willow Run — Joe's neighbourhood (1 unit = 1 m, +x east, +z south), traced from satellite screenshots, aerial and listing photos.
   Playable: the whole road loop and everything inside it — the commons with the tennis court, the hoop behind its fence,
   clubhouse, pool (you can wade and swim in it), playground, lawns, and the townhomes and one-storey duplexes.
   The houses across the road all the way round are the edge of the map: walls fill the gaps between them, and the
   streets that leave the neighbourhood are closed with gates. Buildings are solid, not enterable.
   town.js draws every piece; game.js gets the colliders. To move something, change its numbers here. */
(() => {
'use strict';
const C = window.VB_CONTENT; if (!C) return;
const D = [];
// a point in a turned frame: origin o, angle a (degrees from +x toward +z), along s, across v
const at = (o, a, s, v) => { const r = a * Math.PI / 180; return [o[0] + s * Math.cos(r) - v * Math.sin(r), o[1] + s * Math.sin(r) + v * Math.cos(r)]; };
const deg = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI;
// a polyline with its corners rounded (radius r); closed joins the last point back to the first
function rounded(pts, r, closed) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (!closed && (i === 0 || i === n - 1)) { out.push(p); continue; }
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n], la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const u = [(p[0] - a[0]) / la, (p[1] - a[1]) / la], w = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb], turn = Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1])));
    if (turn < 0.03) { out.push(p); continue; }
    const t = Math.min(r * Math.tan(turn / 2), la * 0.45, lb * 0.45), p0 = [p[0] - u[0] * t, p[1] - u[1] * t], p1 = [p[0] + w[0] * t, p[1] + w[1] * t];
    for (let k = 0; k <= 6; k++) { const s = k / 6, m0 = (1 - s) * (1 - s), m1 = 2 * s * (1 - s), m2 = s * s; out.push([m0 * p0[0] + m1 * p[0] + m2 * p1[0], m0 * p0[1] + m1 * p[1] + m2 * p1[1]]); }
  }
  if (closed) out.push(out[0]);
  return out;
}

/* ---------- the road loop and the streets that leave it ---------- */
const LOOP = rounded([[-91.5, -108.5], [-4, -108.5], [6.5, -103.5], [12.2, -97.8], [46.5, -60.8], [53.6, -52.6], [59.5, -48.6], [76.5, -49.0], [76.5, 110], [-91.5, 110]], 9, true);
D.push({ t: 'street', w: 9, pts: LOOP });
// how far a drive must run from (x, z) along (ux, uz) to reach the street
const segDist = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a[0] - t * dx, pz - a[1] - t * dz); };
const toStreet = (loop, edge, x, z, ux, uz) => { for (let t = 0; t < 25; t += 0.1) { for (let i = 0; i + 1 < loop.length; i++) if (segDist(x + ux * t, z + uz * t, loop[i], loop[i + 1]) < edge) return Math.round(t * 10) / 10 + 0.3; } return 6; };
// the drive lengths of a duplex (units, as town.js lays out its garages) from each garage door to the street, measured
// at both sides, the middle and halfway between, so the drive's end follows the curb where the street curves
const garageXs = d => { const n = d.n || 2, gw = d.gw || (d.uw < 9 ? 2.9 : 4.9); return [...Array(n).keys()].map(i => (i - (n - 1) / 2) * d.uw + (d.garageSide || (n === 1 ? 1 : (i < n / 2 ? -1 : 1))) * (d.uw / 2 - 0.5 - gw / 2)); };
const drives = (d, loop, edge) => {
  const r = d.a * Math.PI / 180, X = [Math.cos(r), Math.sin(r)], Z = [-Math.sin(r), Math.cos(r)], hw = ((d.gw || (d.uw < 9 ? 2.9 : 4.9)) + 0.7) / 2;
  return garageXs(d).map(g => [-1, -0.5, 0, 0.5, 1].map(k => { const x = g + k * hw; return toStreet(loop, edge, d.x + x * X[0] + d.ud / 2 * Z[0], d.z + x * X[1] + d.ud / 2 * Z[1], Z[0], Z[1]); }));
};
const EXITS = [[[-74, -112], [-74, -165]], [[-16.5, -112], [-16.5, -165]], [[77.4, -53], [80, -120]], [[80, 110], [140, 108.5]]];
EXITS.forEach(pts => D.push({ t: 'street', w: 9, pts }));

/* ---------- the outer ring: the houses across the road all the way round are the edge of the map ---------- */
// their front line, clockwise from the north-west corner; walls stand 1.6 m behind it in every gap between houses
const RING = [[-97.5, -114.5], [2, -114.5], [12.5, -109.7], [51.3, -65.1], [56, -60], [85.5, -60], [85.5, 116], [-97.5, 116]];
const norm = v => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
function offset(poly, d) {   // a closed outline pushed outward by d
  const n = poly.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = poly[i], a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n];
    const e1 = norm([p[0] - a[0], p[1] - a[1]]), e2 = norm([b[0] - p[0], b[1] - p[1]]), n1 = [e1[1], -e1[0]], n2 = [e2[1], -e2[0]];
    const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), k = d / (m[0] * n1[0] + m[1] * n1[1]);
    out.push([p[0] + m[0] * k, p[1] + m[1] * k]);
  }
  return out;
}
// closed gates where the streets leave: [x, z, turn]
const GATES = [[-74, -116.1, 0], [-16.5, -116.1, 0], [78.2, -61.6, 0], [87.1, 109.5, 90]];
GATES.forEach(([x, z, a]) => D.push({ t: 'gate', x, z, a, w: 10 }));
{
  const W = offset(RING, 1.6); W.push(W[0]);
  for (let i = 0; i + 1 < W.length; i++) {
    const a = W[i], b = W[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], cuts = [];
    GATES.forEach(([gx, gz]) => { const t = (gx - a[0]) * u[0] + (gz - a[1]) * u[1], off = Math.abs(-(gx - a[0]) * u[1] + (gz - a[1]) * u[0]); if (off < 0.8 && t > 0 && t < L) cuts.push([t - 5.75, t + 5.75]); });
    cuts.sort((p, q) => p[0] - q[0]);
    let t0 = 0;
    const seg = (t1, t2) => D.push({ t: 'wall', h: 1.9, pts: [[a[0] + u[0] * t1, a[1] + u[1] * t1], [a[0] + u[0] * t2, a[1] + u[1] * t2]] });
    cuts.forEach(([c0, c1]) => { if (c0 > t0 + 0.1) seg(t0, c0); t0 = c1; });
    if (L > t0 + 0.1) seg(t0, L);
  }
}
// one outer house: front centre on the front line, a = turn so the front (local +z) faces the road
// kinds: d = one-storey duplex, s = one-storey single house, t = two-storey house
const ringHouse = (fx, fz, a, w, dd, kind, i, drive) => {
  const r = a * Math.PI / 180, x = fx + Math.sin(r) * dd / 2, z = fz - Math.cos(r) * dd / 2;
  if (kind === 't') D.push({ t: 'house', x, z, a, w, d: dd, h: 5.6, front: 'z+', gw: 5, balc: i % 3 === 0 ? ['z+'] : undefined, chimney: i % 2 === 0, skip: 0.15 });
  else D.push({ t: 'units', x, z, a, n: kind === 's' ? 1 : 2, uw: kind === 's' ? w : w / 2, ud: dd, patio: false, back: false, drive });
};
// north side (exits at x -74 and -16.5)
[[-89.5, 15, 'd'], [-60.5, 13, 't'], [-46, 12, 'd'], [-31, 14, 't'], [-4, 12, 'd']].forEach(([x, w, k], i) => ringHouse(x, -114.5, 0, w, 12, k, i, 1.4));
ringHouse(7.25, -112.1, 24.6, 9, 11, 's', 0, 1.4);
// north-east, along the curved street: one-storey duplexes like their neighbours
const RO = [-4, -86], RA = 49;
[-2, 10, 22, 34, 46].forEach((s, i) => { const [x, z] = at(RO, RA, s, -28); ringHouse(x, z, RA, 10, 10, 'd', i + 1, 2.4); });
ringHouse(62.5, -60, 0, 12, 12, 'd', 0, 7.1);
// east side
[-48, -28, -8, 12, 32, 52, 72, 92].forEach((z, i) => ringHouse(85.5, z, 90, 14, 13, ['d', 't', 'd', 'd', 't', 'd', 's', 'd'][i], i, 4.4));
// south side
[78, 64, 50, 36, 22, 8, -6, -20, -34, -48, -62, -76, -90].forEach((x, i) => ringHouse(x, 116, 180, 12, 12, ['d', 'd', 't', 'd', 's', 'd', 'd', 't', 'd', 'd', 's', 'd', 't'][i], i, 1.4));
// west side
[108, 94, 80, 66, 52, 38, 24, 10, -4, -18, -32, -46, -60, -74, -88, -102].forEach((z, i) => ringHouse(-97.5, z, -90, 12, 12, ['t', 'd', 'd', 't', 'd', 's', 't', 'd', 'd', 't', 'd', 'd', 't', 'd', 's', 'd'][i], i, 1.4));
// past the north-east gate: homes along the street that leaves
[[67, -76, 90], [67, -92, 90], [91, -76, -90], [91, -92, -90], [67, -108, 90]].forEach(([x, z, a], i) => D.push({ t: 'house', x, z, a, w: 13, d: 11, h: i % 2 ? 3.4 : 5.6, front: 'z+', noCol: true, skip: 0.3 }));
// beyond: the rest of town
D.push({ t: 'sprawl', rect: [-216, -216, 216, 216], skipPoly: offset(RING.filter((p, i) => i !== 3), 21), lot: 24, r: 165,
  clear: [[-80, -175, -68, -112], [-22.5, -175, -10.5, -112], [60, -125, 98, -57], [80, 102, 150, 116]] });

/* ---------- inside the loop: one-storey duplexes with walled patios (open gates at both ends) ---------- */
// north row along the street, garages to the street, patios to the south
[[-76, 8.4], [-57.5, 7.5], [-40, 7.5], [-14, 8]].forEach(([x, uw]) => D.push({ t: 'units', x, z: -92, a: 180, n: 2, uw, ud: 17, drive: 3.4 }));
// north-east row between the curved street and the tennis court: three duplexes with gaps between them, garages to the
// street, patios toward the court; the corner duplex below is the fourth
[9, 30.5, 51].forEach(s => { const [x, z] = at(RO, RA, s, -2); D.push({ t: 'units', x, z, a: RA + 180, n: 2, uw: 9.25, ud: 17, gw: 3.2, garageSide: -1, autoDrive: true }); });
// the corner house that backs onto the playground: one home with a double garage under a front gable at its south-east
// end and the long drive, the front door beside it, a palm in front of the other end, an AC unit and a white chimney on
// the roof, end-wall windows, and at the back a covered walk-out patio with no wall, facing the big shade tree and the
// playground
D.push({ t: 'units', x: 46.53, z: -35.58, a: -137.8, n: 1, uw: 13.5, ud: 17.5, gw: 4.9, garageSide: -1, tone: '#ece6dc', autoDrive: true, ends: true, wing: 'hip', open: true, chimney: 0.3 });
// a Mexican fan palm in a bed of bark mulch with a concrete edge in front of the house's other end
D.push({ t: 'bed', k: 'mulch', pts: [[51.53, -43.06], [53.24, -44.95], [53.4, -45.42], [53.2, -45.94], [50.64, -48.26], [50.1, -48.41], [49.65, -48.21], [47.94, -46.32]] });
D.push({ t: 'palm', x: 51.34, z: -45.6, h: 3.7, fan: true });
// on the street corner past the end of the walk: a gravel bed with a palm, a dark round tree and low shrubs
D.push({ t: 'bed', k: 'gravel', pts: [[66.1, -44.01], [67.3, -44.03], [68.5, -44.06], [69.69, -44.0], [70.29, -43.96], [70.85, -43.79], [71.51, -42.99], [71.69, -41.81],
  [71.75, -40.62], [71.75, -39.42], [71.75, -37.62], [70.15, -35.9], [68.2, -35.5], [66.3, -35.7], [64.8, -37.2], [63.78, -39.04], [63.18, -39.94]] });
D.push({ t: 'bare', x: 66.2, z: -41.8, s: 0.85, shape: 'round' }, { t: 'palm', x: 68.9, z: -38.8, h: 5.4 });
[[68.4, -42.7, 0.9], [70.3, -42.2, 0.8], [70.6, -40.2, 0.7], [66.9, -37.4, 0.75], [64.9, -39.2, 0.65]].forEach(([x, z, s]) => D.push({ t: 'shrub', x, z, s }));
D.push({ t: 'pine', x: 68.4, z: -31.8, s: 0.75 });
// east band: pairs of rows back to back; the west row's patios face the lawns and pool, the east row's garages face the street
D.push({ t: 'units', x: 59.75, z: -19.5, a: -90, n: 2, uw: 9, ud: 12.5, drive: 6 });
[[-9, 15, 41, 56, 70, 2], [17, 42, 40, 55, 70, 2], [44, 68, 37, 51, 65, 7]].forEach(([z0, z1, xa, xb, xc, dr]) => {
  const z = (z0 + z1) / 2, uw = (z1 - z0) / 2;
  D.push({ t: 'units', x: (xa + xb) / 2, z, a: -90, n: 2, uw, ud: xb - xa, front: false, garage: false });
  D.push({ t: 'units', x: (xb + xc) / 2, z, a: -90, n: 2, uw, ud: xc - xb, patio: false, back: false, drive: dr });
});
// south band: north rows' patios face the lawns, south rows' garages face the street
[[-81, -53], [-48, -24], [-20, 5], [8, 35], [38, 60]].forEach(([x0, x1]) => {
  const x = (x0 + x1) / 2, uw = (x1 - x0) / 2;
  D.push({ t: 'units', x, z: 76.25, a: 0, n: 2, uw, ud: 15.5, front: false, garage: false });
  D.push({ t: 'units', x, z: 92.75, a: 0, n: 2, uw, ud: 17.5, patio: false, back: false, drive: 4 });
});
D.push({ t: 'pad', k: 'concrete', pts: [[63, 78], [71.6, 78], [71.6, 104], [63, 104]] });
[[67.3, 84, 90, '#e9e9e6'], [67.3, 99.5, 90, '#26292d']].forEach(([x, z, a, c]) => D.push({ t: 'car', x, z, a, c }));

/* ---------- north-west: two-storey townhomes with balconies, parking along the west street ---------- */
[[-77.5, -71, 15, 15, 0, ['z+'], 'x-'], [-57.5, -65.5, 24, 12, 0, ['z+']], [-36, -56, 16, 12, 0, ['x+']], [-37, -66, 7, 7, 35], [-35.5, -40.5, 13, 15, 0, ['x+']], [-50.5, -29, 19, 10, 0, ['z+']], [-43, -34, 9, 9, 0], [-70, -33, 20, 18, 0, ['z-'], 'x-']]
  .forEach(([x, z, w, d, a, balc, front], i) => D.push({ t: 'house', x, z, w, d, a, h: 5.6, garage: false, front, roof: 'terra', balc, chimney: i % 2 === 1 }));
[[-62, -44], [46, 66]].forEach(([z0, z1]) => {
  D.push({ t: 'pad', k: 'asphalt', pts: [[-86.6, z0], [-80, z0], [-80, z1], [-86.6, z1]] });
  D.push({ t: 'stalls', x: -83.3, z: (z0 + z1) / 2, a: 90, n: Math.floor((z1 - z0) / 2.75) });
});
[[-83.3, -59.875, 0, '#e9e9e6'], [-83.3, -54.375, 180], [-83.3, -48.875, 0, '#8a1f1f'], [-83.3, 47.75, 0, '#1f3e6b'], [-83.3, 56, 180], [-83.3, 61.5, 0, '#c4c7cb']]
  .forEach(([x, z, a, c]) => D.push({ t: 'car', x, z, a, c }));

/* ---------- parking lot west of the clubhouse ---------- */
D.push({ t: 'pad', k: 'asphalt', pts: [[-54, -23], [-26, -23], [-26, -12], [-12, 8], [-54, 8]] });
D.push({ t: 'curb', pts: [[-54, -23], [-26, -23], [-26, -12], [-12, 8], [-54, 8], [-54, -23]] });
D.push({ t: 'bed', k: 'mulch', raised: 0.15, pts: [[-30.7, -10.3], [-27.2, -10.3], [-27.2, 0.1], [-30.7, 0.1]] });
D.push({ t: 'stalls', x: -40.5, z: -20.2, n: 9 }, { t: 'stalls', x: -42, z: -7.8, n: 8 }, { t: 'stalls', x: -42, z: -2.4, n: 8 });
[[-48.75, -20.2, 90, '#e9e9e6'], [-46, -20.2, 90], [-40.5, -20.2, 90, '#26292d'], [-32.25, -20.2, 90], [-51.6, -7.8, 270], [-43.4, -7.8, 270, '#8a1f1f'], [-37.9, -7.8, 270], [-46.1, -2.4, 90, '#1f3e6b'], [-35.1, -2.4, 90]]
  .forEach(([x, z, a, c]) => D.push({ t: 'car', x, z, a, c }));
D.push({ t: 'car', x: -20, z: 1.5, a: 54, type: 'pickup', c: '#c4c7cb' });
D.push({ t: 'lamp', x: -53.2, z: -5.1, h: 6.5 }, { t: 'lamp', x: -29.0, z: -8.6, h: 6.5 });
D.push({ t: 'mail', x: -27.5, z: 10, a: 0 }, { t: 'hydrant', x: -25.5, z: 10.2 });

/* ---------- south-west block of two-storey townhomes ---------- */
[[-64, 24.5, 32, 15, 0, ['z-']], [-34.5, 32.5, 15, 11, 0, ['x+']], [-38, 22, 8, 8, 45], [-35, 46.5, 16, 11, 0, ['x+']], [-50, 57.5, 20, 11, 0, ['z-']], [-36, 56, 10, 8, -30], [-70, 57, 18, 13, 0, ['z-'], 'x-']]
  .forEach(([x, z, w, d, a, balc, front], i) => D.push({ t: 'house', x, z, w, d, a, h: 5.6, garage: false, front, roof: 'terra', balc, chimney: i % 2 === 0 }));
D.push({ t: 'enclosure', x: -17.2, z: 35.5, w: 3.6, d: 3, a: 0 });

const POOLS = [[0, 0, 24, 6.9, 1.8], [-8.79, -4.99, 6.42, 3.08, 1.0]];
/* ---------- clubhouse, pool, BBQ and putting green, laid out in the pool's frame (s along the pool, v away from the clubhouse) ---------- */
const PO = [16.7, 15.3], PA = -38, P = (s, v) => at(PO, PA, s, v);
const inPool = (s, v, o) => { const [x, z] = P(s, v); return Object.assign({ x, z, a: PA }, o); };
// brick clubhouse: the hall by the parking lot, west wing, north block, tall east wing with stucco gables, glass sunroom, white side wing
D.push({ t: 'house', x: -11.8, z: -10.6, w: 17, d: 13, a: 36, h: 4.2, pitch: 24, roof: 'terra', garage: false, big: true, skip: 0.15, brick: true });
D.push({ t: 'porch', x: -16.5, z: -4.1, a: 36, w: 6, d: 3, h: 3.1 });
D.push(inPool(-9.65, -22.3, { t: 'house', w: 8.7, d: 15.6, h: 4.4, pitch: 24, roof: 'terra', garage: false, big: true, skip: 0.25, brick: true, shrubs: false }));
D.push(inPool(1, -26.5, { t: 'house', w: 13.5, d: 9.5, h: 4.6, pitch: 24, roof: 'terra', garage: false, big: true, skip: 0.3, brick: true, shrubs: false }));
D.push(inPool(11.35, -20.8, { t: 'house', w: 10.1, d: 12.4, h: 4.8, pitch: 38, roof: 'terra', garage: false, big: true, tall: true, skip: 0.1, brick: true, gable: true, ridge: 'x', shrubs: false }));
D.push(inPool(0.5, -19.2, { t: 'sunroom', w: 11.6, d: 7.2, h: 3.0 }));
D.push(inPool(-9.45, -12.05, { t: 'house', w: 3.9, d: 5.1, h: 3.0, pitch: 24, roof: 'red', tone: '#f3f0ea', garage: false, skip: 0.5, shrubs: false }));
// pool: long pool with a small pool joined at its north-west corner, deck, raised patio, black iron fence with gates on both sides
D.push(inPool(0, 0, { t: 'pool',
  pools: POOLS,
  decks: [[-18.2, 19.1, -8.5, 8.19], [-18.2, -7.4, -12.3, -8.5]],
  patio: [[-7.4, 16.4, -15.6, -8.5, 0.38], [16.4, 19.1, -14.6, -8.5, 0.38]], steps: [-2.95, 1.9],
  ladders: [[10.4, 3.45], [10.4, -3.45], [-6.3, -6.53]],
  rocks: [[[-18.2, 4.03], [-18.2, 8.19], [-13.5, 8.19]], [[19.1, 4.03], [19.1, 8.19], [15.1, 8.19]]],
  planter: [-6.77, -1.7, -14.7, -11.6, 0.38],
  equip: [[11.98, -9.86, 2.2, 1.2, 1.25, 0.38], [14.0, -9.75, 0.9, 0.8, 0.9, 0.38]],
  loungers: [[-8, 5.9, 180], [-5.5, 5.9, 180], [3, 5.9, 180], [5.5, 5.9, 180], [15.6, -1.2, 0], [17.3, -1.2, 0]],
  fence: [[[-11.4, -12.3], [-18.23, -12.3], [-18.23, 8.19], [19.13, 8.19], [19.13, -14.6], [16.4, -14.6]]],
  gates: [[-18.23, -10.3], [19.13, -10.8]] }));
[[7.47, -14.03, 8.6, 0.38], [8.85, -11.25, 7.6, 0.38], [15.6, -13.6, 8.2, 0.38], [-14.4, -11.25, 7.2, 0.12]].forEach(([s, v, h, y]) => D.push(inPool(s, v, { t: 'palm', h, bed: 0.8, bedY: y })));
// covered BBQ south-west of the pool, putting green west of the clubhouse
D.push(inPool(-25.05, -1.35, { t: 'bbq', w: 6.5, d: 5.2, rx: -1.2, rz: 0.27 }));
D.push(inPool(-22.9, -1.6, { t: 'picnic' }));
D.push(inPool(-25.7, -21, { t: 'green', shape: [[0, -6.2], [3.3, -5.2], [4.4, -2.6], [3.2, 0.2], [2.0, 1.4], [1.8, 3.0], [2.6, 4.8], [0.6, 6.0], [-2.8, 5.6], [-4.4, 3.4], [-3.8, 0.6], [-4.6, -2.4], [-3.4, -5.0]],
  cups: [[-1.5, -3.5], [1.8, -1.5], [-1.8, 3.2], [0.5, 4.6]], island: [3.7, 3.2, 1.35], palmH: 2.6 }));
D.push(inPool(-30.6, -15.2, { t: 'lamp' }));

/* ---------- tennis court and the basketball hoop behind its fence ---------- */
D.push({ t: 'tennis', x: 1.7, z: -48.8, a: 48, gateA: -6, gateB: 6, board: [-19.6, 2], green: true });
D.push({ t: 'hoop', x: 16.33, z: -32.56, a: 48, plain: true, l: 7, w: 6 });

/* ---------- playground ---------- */
// laid out in the pool frame (s along the pool, v toward it); the walk turns round the south end on a circle
const RC = [20.6, -19.9], arc = (r, g0, g1) => { const o = []; for (let g = g0; g <= g1; g += 15) { const t = g * Math.PI / 180; o.push([RC[0] + r * Math.cos(t), RC[1] + r * Math.sin(t)]); } return o; };
const SAND = [[15.4, -33.2], [17.97, -30.52], [20.2, -29.45], [21.8, -28.5], [22.95, -27.05], [23.75, -25.3], [24.0, -23.5]].concat(arc(3.4, 0, 135), [[16.5, -17.6], [16.5, -27.0], [15.4, -28.5]]);
const ring = [[18.62, -31.14], [20.6, -30.3], [22.4, -29.2], [23.7, -27.6], [24.6, -25.6], [24.9, -23.5]].concat(arc(4.3, 0, 135)).map(([s, v]) => P(s, v));
{ const [x, z] = P(20.9, -23.8); D.push({ t: 'playground', x, z, a: PA, sand: SAND.map(([s, v]) => P(s, v)) }); }
[[22.6, -14.4, PA + 160], [26.4, -24, PA + 90]].forEach(([s, v, a]) => D.push(inPool(s, v, { t: 'bench', a, green: true })));

/* ---------- walks ---------- */
[
  [[-27.3, -17.3], [-11.5, 4.5], [-9.1, 9.3], [-9.1, 23.8], [-11.5, 29.8], [-11.5, 35.9], [-14, 48], [-20, 60], [-22, 67]],
  [[-11.5, 30.5], [-2, 36], [7.8, 41.9], [20, 48], [30, 53], [36.8, 54], [42, 52]],
  [[30, 53], [34, 48], [38, 44.5]],
  [[-11.5, 35.9], [-24, 36]],
  [[-26, -25], [-14, -25.5], [-4, -24], [3, -23], [8, -21.3], [12.2, -20.7]],
  ring,
  [[25, -12.9], [31, -12.2], [36, -14.8], [40.5, -18.2], [46.1, -23.4], [52.7, -29.7], [59.3, -36.1], [60.6, -38.4], [65.19, -44.8]],
  [[-4, -24], [-4, -31], [-1.4, -37.4]],
  [P(19.7, -10.8), P(20.4, -15.5)],
  [P(-18.7, -10.3), P(-24.3, -10.6)],
].forEach(pts => D.push({ t: 'path', k: 'walk', w: 1.8, pts }));

/* ---------- trees ---------- */
[[-24, -80, 1.1], [-16, -76, 1.0], [-26, -68, 1.2], [-19, -63, 0.9], [-23.5, -55, 1.1], [-21, -47, 1.0], [-25, -37, 0.9], [-15, -31, 0.8], [-12, -79, 0.9],
 [-28.6, -5, 0.8], [-36, 12, 0.9], [-48, 12, 1.0], [41.5, -13.5, 0.9], [34, -6, 0.9],
 [8, 53, 1.3], [24, 61, 1.4], [-4, 58, 1.1], [31, 40, 1.0], [12, 36, 0.9], [-8, 64, 1.0], [-22, 52, 0.85]]
  .forEach(([x, z, s]) => D.push({ t: 'bare', x, z, s }));
[[-29, -72, 1.0], [37, -3, 0.9], [36, 42, 0.8]].forEach(([x, z, s]) => D.push({ t: 'pine', x, z, s }));
// the big shade tree out behind the corner house, between its patio and the playground
D.push({ t: 'shade', x: 31, z: -22, s: 1.0, r: 7.5 });

/* ---------- lamps, benches, tables, bins ---------- */
[[-15, -27.3], [-3, -21.8], [-7.2, 16.5], [-13.2, 42], [7.5, 40.2], [28.8, 55.6], [34, -11.5], [-20, 58.5], [10.5, -27.5]].forEach(([x, z]) => D.push({ t: 'lamp', x, z }));
[[-7, -35, 48], [2, 37.5, 30], [-6.5, -19.5, 0]].forEach(([x, z, a]) => D.push({ t: 'bench', x, z, a, green: true }));
[[27.5, -9, 10]].forEach(([x, z, a]) => D.push({ t: 'picnic', x, z, a }));
[[-5, -21], P(21.5, -13.0)].forEach(([x, z]) => D.push({ t: 'trash', x, z }));


/* ---------- palms and trees in the front yards along the loop ---------- */
[[-86, -100, 7.5], [-60, -102.5, 8], [-30, -102.5, 7], [19.2, -80.0, 8.2], [83.2, 22, 8], [71.5, 70, 7.4], [37.2, 102.1, 8], [-10, 104, 7.8], [-60, 104, 7.2], [-85, 30, 8], [-85, -12, 7.6]]
  .forEach(([x, z, h]) => D.push({ t: 'palm', x, z, h }));
[[-85.5, 80, 1.0], [70.5, -24, 0.95], [70.5, 52, 1.05], [-38, 103.5, 0.9], [26, 103.5, 1.0]].forEach(([x, z, s]) => D.push({ t: 'bare', x, z, s }));

/* ---------- the pool's water: where players wade and swim, and the hole it leaves in the ground ---------- */
const water = POOLS.map(([s, v, L, Wd, depth]) => { const [x, z] = P(s, v); return { x, z, a: PA, w: L, d: Wd, floor: -depth, surf: -0.1 }; });
const holes = [[[-12, 3.45], [12, 3.45], [12, -3.45], [-5.58, -3.45], [-5.58, -6.53], [-12, -6.53]].map(([s, v]) => P(s, v))];

// nav points for bots: round the loop every ~25 m, then the commons
const navLoop = []; { let need = 0; for (let i = 0; i + 1 < LOOP.length; i++) { const a = LOOP[i], b = LOOP[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); let t = need; for (; t < L; t += 25) navLoop.push([Math.round((a[0] + (b[0] - a[0]) * t / L) * 10) / 10, Math.round((a[1] + (b[1] - a[1]) * t / L) * 10) / 10]); need = t - L; } }

/* ---------- true size ---------- */
// Everything above is traced from satellite pictures in "picture metres", which are 12.5% bigger than real metres: the
// tennis court's lines measure 26.9 x 12.4 of them where a real court is 23.77 x 10.97 m. So the whole layout shrinks by
// K about the origin (Joe asked for true size, 2026-12-22). What is built at its real size only moves and keeps its
// size: the court, hoop, play equipment, cars, benches, lamps, trees, garage doors and every height. Trace anything new
// in picture metres like the rest; it is shrunk with it.
const K = 0.889, kp = p => [p[0] * K, p[1] * K], kps = a => a.map(kp), k4 = r => r.map((v, i) => i < 4 ? v * K : v), k2 = r => r.map((v, i) => i < 2 ? v * K : v);
const SHRINK = {
  street: d => { d.w *= K; d.pts = kps(d.pts); }, path: d => { d.w *= K; d.pts = kps(d.pts); },
  wall: d => { d.pts = kps(d.pts); }, pad: d => { d.pts = kps(d.pts); }, curb: d => { d.pts = kps(d.pts); }, bed: d => { if (d.pts) d.pts = kps(d.pts); else d.r *= K; },
  gate: d => { d.w *= K; }, stalls: d => { d.sw = (d.sw || 2.75) * K; },
  units: d => { d.uw *= K; d.ud *= K; if (Array.isArray(d.drive)) d.drive = d.drive.map(v => v * K); else if (d.drive != null) d.drive *= K; },
  house: d => { d.w *= K; d.d *= K; }, porch: d => { d.w *= K; d.d *= K; }, sunroom: d => { d.w *= K; d.d *= K; },
  bbq: d => { d.w *= K; d.d *= K; d.rx *= K; d.rz *= K; },
  green: d => { d.shape = kps(d.shape); d.cups = kps(d.cups); d.island = d.island.map(v => v * K); },
  playground: d => { d.sand = kps(d.sand); },
  sprawl: d => { d.rect = d.rect.map(v => v * K); d.skipPoly = kps(d.skipPoly); d.clear = d.clear.map(r => r.map(v => v * K)); d.lot *= K; d.r *= K; },
  pool: d => {
    d.pools = d.pools.map(k4); d.decks = d.decks.map(k4); d.patio = d.patio.map(k4); d.planter = k4(d.planter); d.steps = d.steps.map(v => v * K);
    d.ladders = d.ladders.map(k2); d.rocks = d.rocks.map(kps); d.fence = d.fence.map(kps); d.gates = kps(d.gates); d.equip = d.equip.map(k2); d.loungers = d.loungers.map(k2);
  },
};
function trueSize(m) {
  const court = D.find(d => d.t === 'tennis'), hoop = D.find(d => d.t === 'hoop'), ca = court.a * Math.PI / 180, cu = [Math.cos(ca), Math.sin(ca)];
  const ha = (hoop.x - court.x) * cu[0] + (hoop.z - court.z) * cu[1], hc = -(hoop.x - court.x) * cu[1] + (hoop.z - court.z) * cu[0], edge = ha - hoop.l / 2;
  D.forEach(d => { if (d.x != null) { d.x *= K; d.z *= K; } if (SHRINK[d.t]) SHRINK[d.t](d); });
  // the hoop's slab stays right against the end of the court fence (the court is real size); the menu's soldiers stay on it
  hoop.l *= K; hoop.w *= K; const a2 = edge + hoop.l / 2;
  hoop.x = court.x + cu[0] * a2 - cu[1] * hc; hoop.z = court.z + cu[1] * a2 + cu[0] * hc;
  m.showcase = { x: hoop.x + 0.3, z: hoop.z + 0.9, yaw: m.showcase.yaw };   // the four soldiers' line, centred on the slab
  // drives that reach the street are measured again, from each garage door to the shrunk street's edge
  const loop = D.find(d => d.t === 'street').pts;
  D.forEach(d => { if (d.autoDrive) d.drive = drives(d, loop, 9 * K / 2 - 0.2); });
  m.water.forEach(w => { w.x *= K; w.z *= K; w.w *= K; w.d *= K; });
  m.holes = m.holes.map(kps); m.bounds = m.bounds.map(v => v * K); m.size *= K;
  m.spawns = kps(m.spawns); m.nav = kps(m.nav); Object.keys(m.teamSpawns).forEach(t => { m.teamSpawns[t] = kps(m.teamSpawns[t]); });
  m.ring = kps(RING);   // the outer houses' front line, for the map checks
}

const willow = {
  id: 'willow', name: 'Willow Run', blurb: 'The neighborhood: the full street loop, tennis court, hoop, pool you can swim in, playground and duplexes.',
  size: 110, bounds: [-112, -130, 101, 131], center: [0, 0], wallH: 0,
  ground: '#878556', groundTex: { name: 'grass', tile: 5, lerp: 0.24, mul: 0.85, ns: 1.2 },
  sky: ['#3f7cc4', '#8fbbe3', '#dfe9ef'], fog: ['#cdd9e3', 110, 520], cloud: '#ffffff',
  sun: ['#fff3dc', 1.0, [-45, 38, 55]], hemi: ['#dfeaff', '#8a8060', 0.8],
  showcase: { x: 17, z: -30, yaw: Math.PI },
  boxes: [],
  decor: D,
  water, holes,
  spawns: [[-40, -14], [-22, -58], [-10, -32], [28, -26], [38, -4], [28, 36], [5, 46], [-20, 44], [-14, -79], [-7, 20], [22, 57], [30.5, -77.6],
    [-60, -108.5], [-91.5, -40], [-91.5, 40], [-40, 110], [30, 110], [76.5, 60], [76.5, -20], [10, -101]],
  teamSpawns: { A: [[-40, -108.5], [-10, -60], [10, -101], [-60, -79]], B: [[-30, 110], [20, 110], [-10, 60], [30, 60]] },
  nav: navLoop.concat([[-30, -30], [-36, 4], [-18, -28], [0, -30], [12, -20], [25, -12], [36, 8], [30, 22], [6, 36], [-20, 20], [-28, 12], [-20, 62], [0, 62], [34, 62], [-2, -70], [16.2, -50.6], [-30, -79], [-10, -60]]),
};
trueSize(willow);
C.maps.push(willow);
})();
