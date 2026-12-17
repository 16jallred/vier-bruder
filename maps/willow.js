/* Willow Run — a suburban neighbourhood map (1 unit = 1 m, +x east, +z south).
   Playable area: the commons with the tennis court, the basketball pad behind its fence, the clubhouse,
   pool, playground, parking lot, lawns and the townhomes around them. Buildings are solid, not enterable.
   town.js draws every piece; game.js gets the colliders. To move something, change its numbers here. */
(() => {
'use strict';
const C = window.VB_CONTENT; if (!C) return;
const D = [];
// a point in a turned frame: origin o, angle a (degrees from +x toward +z), along s, across v
const at = (o, a, s, v) => { const r = a * Math.PI / 180; return [o[0] + s * Math.cos(r) - v * Math.sin(r), o[1] + s * Math.sin(r) + v * Math.cos(r)]; };
const ROOF = ['terra', 'terra', 'rose', 'clay', 'brown'];

/* ---------- townhome rows along the curved street (north-east) ---------- */
const RO = [-4, -86], RA = 49;
[-6, 6, 18, 30, 42, 54, 66].forEach((s, i) => { const [x, z] = at(RO, RA, s, 3); D.push({ t: 'house', x, z, a: RA, w: 9.5, d: 9, h: 5.6, front: 'z-', roof: ROOF[i % 5], chimney: i % 3 === 0 }); });
[0, 12, 24, 36, 48, 60, 72].forEach((s, i) => { const [x, z] = at(RO, RA, s, -9); D.push({ t: 'house', x, z, a: RA, w: 9.5, d: 9, h: 5.6, front: 'z-', roof: ROOF[(i + 2) % 5] }); });
[-2, 10, 22, 34, 46, 58].forEach((s, i) => { const [x, z] = at(RO, RA, s, -33); D.push({ t: 'house', x, z, a: RA, w: 10, d: 10, h: 5.6, front: 'z+', roof: ROOF[(i + 1) % 5] }); });
{ const a = at(RO, RA, -24, -20), b = at(RO, RA, 86, -20); D.push({ t: 'street', w: 11, pts: [a, b] }); }
{ const a = at(RO, RA, -24, -14.5), b = at(RO, RA, 86, -14.5); D.push({ t: 'path', k: 'walk', w: 1.6, pts: [a, b] }); }
{ const a = at(RO, RA, -24, -25.5), b = at(RO, RA, 86, -25.5); D.push({ t: 'path', k: 'walk', w: 1.6, pts: [a, b] }); }
{ const a = at(RO, RA, -16, -39.5), b = at(RO, RA, 70, -39.5); D.push({ t: 'wall', pts: [a, b], h: 1.9 }); }   // back yard wall behind the far row
// back yard walls between the near-row units and the court walkway
[0, 12, 24, 36, 48, 60].forEach(s => { const [x, z] = at(RO, RA, s, 5.6); D.push({ t: 'wall', x, z, w: 2.4, d: 0.2, h: 1.6, a: RA + 90 }); });

/* ---------- north edge ---------- */
D.push({ t: 'house', x: -55, z: -83, w: 10, d: 9, h: 5.6, front: 'z-', roof: 'terra' });
D.push({ t: 'house', x: -40, z: -84.5, w: 9, d: 10, h: 5.6, front: 'z-', roof: 'clay' });
[-80, -66, -52, -38, -24, -10].forEach((x, i) => D.push({ t: 'house', x, z: -96, w: 11, d: 11, h: i % 2 ? 5.6 : 3.6, front: 'z-', roof: ROOF[i % 5], noCol: true }));
D.push({ t: 'street', w: 10, pts: [[-110, -108], [22, -108]] });

/* ---------- north-west block of townhomes ---------- */
[[-50, -66, 20, 10, 0], [-36, -56, 16, 12, 0], [-37, -66, 7, 7, 35], [-55, -58, 10, 6, 0], [-35.5, -40.5, 13, 15, 0], [-50.5, -29, 19, 10, 0], [-43, -34, 9, 9, 0]]
  .forEach(([x, z, w, d, a], i) => D.push({ t: 'house', x, z, w, d, a, h: 5.6, garage: false, roof: ['terra', 'clay'][i % 2], chimney: i === 1 }));

/* ---------- parking lot west of the clubhouse ---------- */
D.push({ t: 'pad', k: 'asphalt', pts: [[-54, -23], [-26, -23], [-26, -12], [-12, 8], [-54, 8]] });
D.push({ t: 'curb', pts: [[-54, -23], [-26, -23], [-26, -12], [-12, 8]] });
D.push({ t: 'stalls', x: -40.5, z: -20.2, n: 9 }, { t: 'stalls', x: -42, z: -7.8, n: 8 }, { t: 'stalls', x: -42, z: -2.4, n: 8 });
[[-48.75, -20.2, 90, '#e9e9e6'], [-46, -20.2, 90], [-40.5, -20.2, 90, '#26292d'], [-32.25, -20.2, 90], [-51.6, -7.8, 270], [-43.4, -7.8, 270, '#8a1f1f'], [-37.9, -7.8, 270], [-46.1, -2.4, 90, '#1f3e6b'], [-35.1, -2.4, 90]]
  .forEach(([x, z, a, c]) => D.push({ t: 'car', x, z, a, c }));
D.push({ t: 'car', x: -20, z: 1.5, a: 54, type: 'pickup', c: '#c4c7cb' });
D.push({ t: 'lamp', x: -53.2, z: -5.1, h: 6.5 }, { t: 'lamp', x: -31, z: -5.1, h: 6.5 });
D.push({ t: 'mail', x: -27.5, z: 10, a: 0 }, { t: 'hydrant', x: -25.5, z: 10.2 });

/* ---------- south-west block ---------- */
[[-50, 24, 20, 14, 0], [-34.5, 32.5, 15, 11, 0], [-38, 22, 8, 8, 45], [-35, 46.5, 16, 11, 0], [-50, 57.5, 20, 11, 0], [-36, 56, 10, 8, -30]]
  .forEach(([x, z, w, d, a], i) => D.push({ t: 'house', x, z, w, d, a, h: 5.6, garage: false, roof: ['clay', 'terra'][i % 2] }));
D.push({ t: 'enclosure', x: -17.2, z: 35.5, w: 3.6, d: 3, a: 0 });

/* ---------- clubhouse ---------- */
D.push({ t: 'house', x: -1, z: -1, w: 16, d: 18, a: 45, h: 4.6, pitch: 24, roof: 'terra', tone: '#efe3cf', garage: false, big: true, skip: 0.15, noBand: true });
D.push({ t: 'house', x: -11.8, z: -10.6, w: 17, d: 13, a: 36, h: 4.2, pitch: 24, roof: 'terra', tone: '#efe3cf', garage: false, big: true, skip: 0.15 });
D.push({ t: 'porch', x: -16.5, z: -4.1, a: 36, w: 6, d: 3, h: 3.1 });

/* ---------- pool with its deck and iron fence ---------- */
const PO = [15.8, 10.1], PA = -38;
D.push({ t: 'pool', x: PO[0], z: PO[1], a: PA, w: 30, d: 25, pool: [-2.5, 4.6, 24, 6.5], fence: ['x-', 'x+', 'z+'], gates: { 'z+': 0, 'x+': 3, 'x-': 6 }, runs: [[2.5, -12.5, 15, -12.5]], chairs: 7 });
D.push({ t: 'shed', x: -3.1, z: 29.25, w: 4.6, d: 4.5, a: PA, h: 3 });
[[4, -14.5, 7.5], [9, -14.8, 8.5], [13.5, -14.2, 7]].forEach(([s, v, h]) => { const [x, z] = at(PO, PA, s, v); D.push({ t: 'palm', x, z, h }); });
D.push({ t: 'palm', x: 0.8, z: 12, h: 8 }, { t: 'palm', x: -1.9, z: 17.8, h: 6.5 });

/* ---------- tennis court and the basketball hoop behind its fence ---------- */
D.push({ t: 'tennis', x: 1.7, z: -48.8, a: 48, gateA: -6, gateB: 6 });
D.push({ t: 'hoop', x: 17.0, z: -31.8, a: 48, s: 9 });

/* ---------- playground ---------- */
D.push({ t: 'playground', x: 16, z: -18, r: 8, tx: 1, tz: -2, a: 20, sx: -1.5, sz: 5.2 });

/* ---------- walks ---------- */
const ring = []; for (let g = 140; g <= 400; g += 20) { const r = g * Math.PI / 180; ring.push([16 + 8.9 * Math.cos(r), -18 + 8.9 * Math.sin(r)]); }
[
  [[-27.3, -17.3], [-11.5, 4.5], [-9.1, 9.3], [-9.1, 23.8], [-11.5, 29.8], [-11.5, 35.9], [-14, 48], [-20, 60], [-22, 67]],
  [[-11.5, 30.5], [-2, 36], [7.8, 41.9], [20, 48], [30, 53], [36.8, 54], [42, 52]],
  [[30, 53], [34, 48], [38, 44.5]],
  [[-11.5, 35.9], [-24, 36]],
  [[-26, -25], [-14, -25.5], [-4, -24], [6, -23.5], [9.2, -24.6]],
  ring,
  [[24.6, -15], [36.8, -13.7], [46, -22]],
  [[-4, -24], [-4, -31], [-1.4, -37.4]],
  [[23.8, 21], [21.5, 33], [20, 48]],
  [[6.8, 24.8], [0, 27.5], [-9.1, 23.8]],
  [[30.2, 2.7], [28, -6], [23.5, -11.5]],
].forEach(pts => D.push({ t: 'path', k: 'walk', w: 1.8, pts }));

/* ---------- east townhome blocks ---------- */
[[49, -6, 12, 12], [49, 7, 12, 12], [62.5, -6, 13, 12], [62.5, 7, 13, 12], [60, -21.5, 18, 14], [47, 26, 14, 10], [47, 36, 14, 9], [62, 30, 14, 18], [45, 50, 12, 10], [45, 61, 12, 10], [57, 56, 10, 20]]
  .forEach(([x, z, w, d], i) => D.push({ t: 'house', x, z, w, d, a: 0, h: 5.6, front: 'x+', roof: ['rose', 'brown', 'rose', 'terra'][i % 4], chimney: i % 4 === 1 }));
D.push({ t: 'street', w: 10, pts: [[76, -40], [76, 125]] });

/* ---------- south and west rows outside the wall ---------- */
for (let x = -80; x <= 70; x += 12) { D.push({ t: 'house', x, z: 74, w: 10, d: 11, h: 5.6, front: 'z+', roof: ROOF[(x / 12 + 7) % 5 | 0], noCol: true }); D.push({ t: 'house', x: x + 5, z: 92, w: 10, d: 11, h: x % 24 ? 5.6 : 3.6, front: 'z-', roof: ROOF[(x / 12 + 9) % 5 | 0], noCol: true }); }
D.push({ t: 'street', w: 6, pts: [[-95, 83], [85, 83]] }, { t: 'street', w: 10, pts: [[-110, 106], [100, 106]] });
for (let z = -88; z <= 100; z += 14) D.push({ t: 'house', x: -76, z, w: 11, d: 12, h: 5.6, front: 'x-', roof: ROOF[((z + 88) / 14 | 0) % 5], noCol: true });
D.push({ t: 'street', w: 10, pts: [[-90, -120], [-90, 120]] });
D.push({ t: 'sprawl', rect: [-200, -200, 200, 200], skip: [-110, -130, 90, 115], lot: 24, r: 160 });

/* ---------- trees ---------- */
[[-24, -80, 1.1], [-16, -76, 1.0], [-26, -68, 1.2], [-19, -63, 0.9], [-27, -54, 1.1], [-21, -47, 1.0], [-25, -37, 0.9], [-15, -31, 0.8], [-12, -79, 0.9],
 [-28.6, -5, 0.8], [-36, 12, 0.9], [-48, 12, 1.0], [31, -22, 1.0], [39, -17, 0.9], [34, -6, 0.9],
 [8, 53, 1.3], [24, 61, 1.4], [-4, 58, 1.1], [31, 40, 1.0], [12, 36, 0.9], [-8, 64, 1.0], [-22, 52, 0.85]]
  .forEach(([x, z, s]) => D.push({ t: 'bare', x, z, s }));
[[-29, -72, 1.0], [37, -3, 0.9], [36, 42, 0.8]].forEach(([x, z, s]) => D.push({ t: 'pine', x, z, s }));

/* ---------- lamps, benches, tables, bins ---------- */
[[-15, -27.3], [-3, -21.8], [-7.2, 16.5], [-13.2, 42], [7.5, 40.2], [28.8, 55.6], [34, -11.5], [-20, 58.5], [10.5, -27.5]].forEach(([x, z]) => D.push({ t: 'lamp', x, z }));
[[8, -12.5, -60], [23.5, -9.5, 20], [-7, -35, 48], [2, 37.5, 30], [-6.5, -19.5, 0], [12.5, -38, 48]].forEach(([x, z, a]) => D.push({ t: 'bench', x, z, a }));
[[-6, 33, -38], [27.5, -9, 10]].forEach(([x, z, a]) => D.push({ t: 'picnic', x, z, a }));
[[-5, -21], [10.2, -8.6], [-10.5, 27]].forEach(([x, z]) => D.push({ t: 'trash', x, z }));

const willow = {
  id: 'willow', name: 'Willow Run', blurb: 'The neighborhood: tennis court, hoop, pool, playground, open lawns.',
  size: 60, bounds: [-54, -88, 48, 66], center: [0, -10], wallH: 1.9, wallKind: 'cmu', wall: '#c9b694',
  ground: '#7d8456', groundTex: { name: 'grass', tile: 5, lerp: 0.2, mul: 0.8, ns: 1.2 },
  sky: ['#3f7cc4', '#8fbbe3', '#dfe9ef'], fog: ['#cdd9e3', 90, 480], cloud: '#ffffff',
  sun: ['#fff3dc', 1.0, [-45, 38, 55]], hemi: ['#dfeaff', '#8a8060', 0.8],
  showcase: { x: 17, z: -30, yaw: Math.PI },
  boxes: [],
  decor: D,
  spawns: [[-40, -14], [-22, -58], [-10, -32], [28, -26], [38, -4], [28, 36], [5, 46], [-20, 44], [-14, -84], [-7, 20], [22, 57], [30.8, -76.4]],
  teamSpawns: { A: [[-22, -66], [-8, -34], [30.8, -76.4], [28, -26]], B: [[5, 48], [24, 58], [-18, 50], [36, 30]] },
  nav: [[-30, -30], [-36, 4], [-18, -28], [0, -30], [12, -20], [25, -12], [40, 8], [30, 22], [10, 30], [-20, 20], [-28, 12], [-20, 62], [0, 62], [34, 62], [-2, -70], [15.3, -49.8], [40.6, -65.1], [-30, -86], [-10, -60], [44, -40]],
};
C.maps.push(willow);
})();
