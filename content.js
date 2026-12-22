/* ================================================================
   VIER BRÜDER — GAME CONTENT
   Everything you can add to or tweak lives in this one file:
   characters, weapons, maps and match rules. To add a new weapon
   or map, copy an existing entry, change it, and republish.
   ================================================================ */
(() => {
'use strict';

/* ---------- small helpers for building maps ---------- */
// A solid block: centre x/z, width (x), depth (z), height, colour, base height y
const box = (x, z, w, d, h, c, y = 0) => ({ x, z, w, d, h, c, y });

// A building shell made of 4 walls. `doors` lists which sides get a doorway:
// n = -z side, s = +z side, w = -x side, e = +x side.
function shell(x, z, w, d, h, c, doors = 'nsew', t = 0.5, dw = 2.2) {
  const out = [];
  const side = (cx, cz, len, alongX, door) => {
    if (!door) { out.push(alongX ? box(cx, cz, len, t, h, c) : box(cx, cz, t, len, h, c)); return; }
    const seg = (len - dw) / 2, off = dw / 2 + seg / 2;
    if (alongX) out.push(box(cx - off, cz, seg, t, h, c), box(cx + off, cz, seg, t, h, c));
    else out.push(box(cx, cz - off, t, seg, h, c), box(cx, cz + off, t, seg, h, c));
    if (h > 2.6) out.push(alongX ? box(cx, cz, dw, t, h - 2.6, c, 2.6) : box(cx, cz, t, dw, h - 2.6, c, 2.6));
  };
  side(x, z - d / 2, w, true, doors.includes('n'));
  side(x, z + d / 2, w, true, doors.includes('s'));
  side(x - w / 2, z, d, false, doors.includes('w'));
  side(x + w / 2, z, d, false, doors.includes('e'));
  return out;
}

// Solid stairs that climb toward `dir` (n, s, e or w) up to height `top`.
function stairs(x, z, dir, top, width, c, steps) {
  steps = steps || Math.ceil(top / 0.4);
  const out = [], sh = top / steps, sd = 0.55;
  const v = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir];
  for (let i = 0; i < steps; i++) {
    const cx = x + v[0] * (i + 0.5) * sd, cz = z + v[1] * (i + 0.5) * sd;
    out.push(v[0] ? box(cx, cz, sd, width, (i + 1) * sh, c) : box(cx, cz, width, sd, (i + 1) * sh, c));
  }
  return out;
}

// A flat floor / platform at height y
const deck = (x, z, w, d, y, c) => box(x, z, w, d, 0.3, c, y - 0.3);

/* ---------- CHARACTERS ----------
   The four soldiers from Joe's poster, left to right, shortest to tallest.
   height = real height in metres (the 3D model is scaled to it; boots add 2 cm).
   build = body type shown in the menu. id must stay the same (it names the model file). */
const characters = [
  { id: 'blitz', name: 'Noello', role: 'Twin pistols', build: 'Marine', height: 1.778, heightLabel: '5\'10"',
    primary: 'twin', secondary: 'smg', cls: 'gunslinger',
    look: { skin: '#d9a585', hair: '#d8b25e', cap: null, beard: '#b8894a', beardSize: 0.5,
            glasses: null, bandana: '#1d1d1f', camo: ['#5a584e', '#3a3830', '#7a7563'], vest: '#34332d' } },
  { id: 'boom', name: 'Hunty Bundy', role: 'Rocket launcher', build: 'Heavy gunner', height: 1.803, heightLabel: '5\'11"',
    primary: 'launcher', secondary: 'smg', cls: 'demo',
    look: { skin: '#c98f6c', hair: null, cap: '#6b5136', capBack: false, beard: '#5a3d26', beardSize: 1,
            glasses: 'sun', bandana: '#1d1d1f', rolled: true, camo: ['#5c5848', '#3b382c', '#7d7660'], vest: '#38362d' } },
  { id: 'hawk', name: 'Yosephine', role: 'Sniper', build: 'Special ops', height: 1.854, heightLabel: '6\'1"',
    primary: 'sniper', secondary: 'pistol', cls: 'sniper',
    look: { skin: '#cf9a78', hair: '#2a211b', cap: null, beard: '#3a2a1e', beardSize: 0.9,
            glasses: 'clear', bandana: '#1d1d1f', camo: ['#55554a', '#36362c', '#727060'], vest: '#303029' } },
  { id: 'rust', name: 'Jakobugath', role: 'Assault rifle', build: 'Assaulter', height: 1.905, heightLabel: '6\'3"',
    primary: 'rifle', secondary: 'pistol', cls: 'assault',
    look: { skin: '#e0ae8c', hair: null, cap: '#141414', capBack: true, beard: '#b5562a', beardSize: 1.1,
            glasses: null, bandana: '#1d1d1f', rolled: true, tattoo: true, camo: ['#5a574c', '#39372d', '#7a7666'], vest: '#33322b' } },
];

/* ---------- WEAPONS ----------
   dmg = damage per bullet (players have 100 health)
   rate = seconds between shots, mag = bullets per magazine
   reload = seconds, spread = inaccuracy (radians) hip / aimed
   range = metres, head = headshot multiplier, zoom = aim zoom
   pellets = bullets per shot, recoil = kick upward (radians), settles back when you stop firing
   bloom = extra spread each shot adds while firing (default spread x 0.2); crouching and lying down tighten aim
   rocket weapons: speed (m/s), splash (metres)
   sound = id of the recordings in sounds/ (a new gun can reuse one, e.g. 'rifle'), v = how loud        */
const weapons = [
  { id: 'twin', name: 'Twin Pistols', model: 'twin', dmg: 19, rate: 0.13, mag: 24, reload: 1.7,
    spread: 0.028, adsSpread: 0.012, range: 55, head: 1.6, zoom: 1.25, recoil: 0.012,
    sound: { id: 'twin', v: 0.72 } },
  { id: 'launcher', name: 'Launcher', model: 'launcher', dmg: 120, rate: 1.1, mag: 1, reload: 2.4,
    spread: 0.01, adsSpread: 0.0, range: 120, head: 1, zoom: 1.4, recoil: 0.05,
    rocket: true, speed: 38, splash: 4.5, sound: { id: 'launcher', v: 1.0 } },
  { id: 'sniper', name: 'Sniper Rifle', model: 'sniper', dmg: 90, rate: 1.0, mag: 5, reload: 2.5,
    spread: 0.06, adsSpread: 0.0, range: 250, head: 2, zoom: 4.5, recoil: 0.06, scope: true,
    sound: { id: 'sniper', v: 1.0 } },
  { id: 'rifle', name: 'Assault Rifle', model: 'rifle', dmg: 22, rate: 0.1, mag: 30, reload: 2.0,
    spread: 0.02, adsSpread: 0.0035, range: 110, head: 1.5, zoom: 1.7, recoil: 0.01,
    sound: { id: 'rifle', v: 0.8 } },
  { id: 'smg', name: 'SMG', model: 'smg', dmg: 15, rate: 0.07, mag: 32, reload: 1.8,
    spread: 0.03, adsSpread: 0.012, range: 45, head: 1.4, zoom: 1.3, recoil: 0.008,
    sound: { id: 'smg', v: 0.7 } },
  { id: 'pistol', name: 'Pistol', model: 'pistol', dmg: 28, rate: 0.22, mag: 12, reload: 1.4,
    spread: 0.017, adsSpread: 0.005, range: 60, head: 1.6, zoom: 1.3, recoil: 0.02,
    sound: { id: 'pistol', v: 0.78 } },
  { id: 'shotgun', name: 'Pump Shotgun', model: 'shotgun', dmg: 12, pellets: 9, rate: 0.85, mag: 6, reload: 2.8,
    spread: 0.065, adsSpread: 0.045, range: 32, head: 1.25, zoom: 1.2, recoil: 0.07,
    sound: { id: 'shotgun', v: 1.0 } },
  { id: 'lmg', name: 'Light Machine Gun', model: 'lmg', dmg: 20, rate: 0.085, mag: 100, reload: 4.6,
    spread: 0.034, adsSpread: 0.007, range: 110, head: 1.4, zoom: 1.6, recoil: 0.011, slow: 0.88,
    sound: { id: 'lmg', v: 0.85 } },
  { id: 'dmr', name: 'Marksman Rifle', model: 'dmr', dmg: 46, rate: 0.3, mag: 15, reload: 2.3,
    spread: 0.025, adsSpread: 0.001, range: 170, head: 1.9, zoom: 3.0, recoil: 0.035, scope: true,
    sound: { id: 'dmr', v: 0.92 } },
];

/* ---------- WEAPON CLASSES ----------
   picked in the menu after the soldier, or on the death screen; each soldier starts on their own class (characters[].cls).
   The card shows guns/pic_<primary>.webp (400 x 112, see-through); a weapon can name another picture with pic: 'path' */
const classes = [
  { id: 'assault', name: 'Assault', primary: 'rifle', secondary: 'pistol', blurb: 'Carbine with a holo sight' },
  { id: 'breacher', name: 'Breacher', primary: 'shotgun', secondary: 'pistol', blurb: 'Pump shotgun for close quarters' },
  { id: 'gunner', name: 'Heavy Gunner', primary: 'lmg', secondary: 'pistol', blurb: '100-round belt-fed machine gun' },
  { id: 'marksman', name: 'Marksman', primary: 'dmr', secondary: 'pistol', blurb: 'Semi-auto rifle with a 3x scope' },
  { id: 'sniper', name: 'Sniper', primary: 'sniper', secondary: 'pistol', blurb: 'Bolt-action, one shot to the head' },
  { id: 'rusher', name: 'Rusher', primary: 'smg', secondary: 'twin', blurb: 'Fast SMG and twin pistols' },
  { id: 'demo', name: 'Demolition', primary: 'launcher', secondary: 'smg', blurb: 'Rocket launcher and SMG' },
  { id: 'gunslinger', name: 'Gunslinger', primary: 'twin', secondary: 'smg', blurb: 'Twin pistols and SMG' },
];

/* ---------- MAPS ---------- */
/* Ruins: the inside of one huge bombed-out building at sunset. Its outer walls stand at the map edge (three storeys
   to the south and east, collapsed to the north and west), the corner rooms are broken offices and a shop, the
   north-east room has a mezzanine sniper nest, stumps of the columns that held the upper floors stand in the hall
   and a dry fountain sits in the old atrium. mil.js draws the walls; their pieces are also the colliders. */
const C1 = '#9a948c', C2 = '#6f6a64', BR = '#8a5a44', RB = '#7d7468', BU = '#3b3632', MT = '#55595c', CR = '#7a6248';
const room = (x, z, w, d, h, doors, o = {}) => Object.assign({ t: 'ruinroom', x, z, w, d, h, doors }, o);
const lowWall = (x0, z0, x1, z1) => ({ t: 'ruinwall', pts: [[x0, z0], [x1, z1]], h: 1.0, th: 0.6, jag: 0.25, minH: 0.8, core: 'brick', plaster: 0.5, tone: 'B' });
const ruins = {
  id: 'ruins', name: 'Ruins', blurb: 'A bombed-out building at sunset. Broken rooms, a sniper nest and a dry fountain.',
  size: 34, ground: '#6b5d50', sky: ['#2c2233', '#7a3f3a', '#ff8a3c'], fog: ['#a85c38', 30, 190],
  sun: ['#ffb070', 1.0, [-40, 30, -60]], hemi: ['#ffcc99', '#4a3a30', 0.75], wall: C2, wallH: 0,
  showcase: { x: 0, z: 12, yaw: 0 },
  mats: { [BR]: 'brick', [BU]: 'wreck', [CR]: 'wood', [MT]: 'metal', [RB]: 'rubble' },
  boxes: [
    // rubble where the floors came down, burnt cars, crates
    box(-23, -22, 3, 2.5, 1, RB), box(-21, 21, 2.5, 2.5, 1.2, RB), box(-17, 17, 1.6, 1.6, 0.8, RB),
    box(22, 22, 2, 2, 1.1, CR), box(22, 19.5, 1.2, 1.2, 1.1, CR),
    box(-12, 2, 4.2, 2, 1.1, BU), box(-12, 2, 2.2, 1.8, 0.6, BU, 1.1),
    box(12, -2, 2, 4.2, 1.1, BU), box(12, -2, 1.8, 2.2, 0.6, BU, 1.1),
    box(0, -16, 6, 2, 0.7, RB), box(0, -16, 3, 1.4, 1.5, RB), box(0, 16, 5, 2.4, 0.9, RB), box(1, 16, 2, 1.5, 1.7, RB),
    box(-27, 0, 2, 6, 1.2, RB), box(27, 0, 2, 6, 1.2, RB), box(-14, -12, 1.2, 1.2, 1.2, CR), box(14, 12, 1.2, 1.2, 1.2, CR),
    box(-20, 31.5, 5, 2.4, 1.1, RB), box(18, 31.5, 4.5, 2.2, 0.9, RB), box(31.5, -18, 2.2, 5, 1.1, RB), box(31.5, 17, 2.2, 4, 0.8, RB),
    // outside the walls: the rest of the block lies in heaps
    box(-41, -8, 6, 10, 2.4, RB), box(8, -41, 10, 5, 2, RB), box(41, 12, 5, 9, 2.2, RB), box(-12, 41, 9, 5, 1.8, RB), box(-41, 28, 6, 7, 2, RB), box(28, -41, 7, 6, 1.6, RB),
  ],
  decor: [
    { t: 'floor', x: 0, z: 0, w: 69, d: 69 },
    // outer walls of the building, just past the playable edge
    { t: 'facade', pts: [[-35, -34.28], [35, -34.28]], h: 4.6, jag: 2.4, minH: 1.6, slabs: 0.3 },
    { t: 'facade', pts: [[35, 34.28], [-35, 34.28]], h: 11, jag: 3.0, minH: 5.5 },
    { t: 'facade', pts: [[-34.28, 35], [-34.28, -35]], h: 6, jag: 2.6, minH: 2.0, slabs: 0.4 },
    { t: 'facade', pts: [[34.28, -35], [34.28, 35]], h: 9.5, jag: 3.0, minH: 4.4, tone: 'B' },
    // NW office
    room(-20, -20, 10, 9, 4.2, 'se', { jag: 1.0, soot: 0.5, rebar: true, wins: { n: { y0: 1.0, y1: 2.3, w: 1.3, every: 3.2 }, w: { y0: 1.0, y1: 2.3, w: 1.3, every: 3.0 } } }),
    { t: 'slab', x: -21.6, z: -21.4, w: 6.8, d: 6.2, y: 3.2, jag: 'se' },
    // NE: tall room with a mezzanine sniper nest; low broken walls toward the hall so the nest sees over them
    room(19, -19, 12, 11, 6.8, 'sw', { hs: { n: 6.8, e: 6.8, s: 3.9, w: 4.0 }, jags: { n: 0.8, e: 0.8, s: 0.5, w: 0.5 }, soot: 0.4, rebar: true,
      wins: { n: { y0: 3.6, y1: 4.9, w: 1.3, every: 3.0 }, e: { y0: 3.6, y1: 4.9, w: 1.3, every: 3.0 } } }),
    { t: 'slab', x: 20.4, z: -21.4, w: 8.8, d: 5.6, y: 2.6 },
    { t: 'column', x: 18.6, z: -18.85, s: 0.35, h: 2.35 }, { t: 'column', x: 23.2, z: -18.85, s: 0.35, h: 2.35 },
    { t: 'stairs', x: 16.6, z: -14.75, dir: 'n', top: 2.6, w: 1.6, steps: 7 },
    { t: 'rail', pts: [[17.6, -18.55], [24.6, -18.55]], y: 2.6 }, { t: 'rail', pts: [[16.05, -24.1], [16.05, -20.2]], y: 2.6 },
    { t: 'slab', x: 22.1, z: -22.6, w: 6.2, d: 4.2, y: 5.95, jag: 'sw' },
    // SW: half collapsed block
    room(-19, 19, 11, 10, 2.2, 'ne', { jag: 0.8, minH: 0.6, plaster: 0.4 }),
    // SE: shop with its front blown out
    room(20, 20, 10, 9, 3.6, 'nw', { jag: 0.6, soot: 0.7, core: 'brick', tone: 'G', holes: { n: [[0.8, 3.6, 0.7, 2.6], [6.4, 9.2, 0.7, 2.6]], w: [[0.5, 2.6, 0.7, 2.6], [5.6, 7.7, 0.7, 2.6]] } }),
    { t: 'slab', x: 20, z: 22.4, w: 9.6, d: 4.6, y: 3.0, jag: 'n' },
    // broken partition walls and low cover in the hall
    { t: 'ruinwall', pts: [[-7, -26], [1, -26]], h: 2.4, th: 0.6, jag: 0.6, minH: 1.5, core: 'brick', tone: 'B' },
    { t: 'ruinwall', pts: [[-1, 26], [7, 26]], h: 2.4, th: 0.6, jag: 0.6, minH: 1.5, core: 'brick', tone: 'B' },
    { t: 'ruinwall', pts: [[-28, -15], [-28, -9]], h: 2, th: 0.6, jag: 0.5, minH: 1.3 },
    { t: 'ruinwall', pts: [[28, 9], [28, 15]], h: 2, th: 0.6, jag: 0.5, minH: 1.3 },
    lowWall(-10, -6, -6, -6), lowWall(6, 6, 10, 6), lowWall(-6, 7, -6, 11), lowWall(6, -11, 6, -7),
    // the hall's structural grid: a ring of columns round the old atrium, some still a storey high with beam stubs
    { t: 'column', x: -9.5, z: -9.5, h: 6.4, broken: true, beams: [[0, 1, 0.9], [-1, 0, 0.8]] },
    { t: 'column', x: 0, z: -9.5, h: 3.6, beams: [[-1, 0, 1.2], [1, 0, 0.8]] },
    { t: 'column', x: 9.5, z: -9.5, h: 2.1, broken: true },
    { t: 'column', x: 9.5, z: 0, h: 4.4, broken: true, beams: [[0, -1, 1.4]] },
    { t: 'column', x: 9.5, z: 9.5, h: 6.9, broken: true, beams: [[-1, 0, 1.1], [1, 0, 0.9]] },
    { t: 'column', x: 0, z: 9.5, h: 1.4, broken: true },
    { t: 'column', x: -9.5, z: 9.5, h: 3.6, beams: [[1, 0, 1.4], [0, -1, 0.7]] },
    { t: 'column', x: -9.5, z: 0, h: 2.6, broken: true },
    { t: 'beam', pts: [[-9.5, -9.5], [0, -9.5]], y: 3.6, broken: 0.75 },
    { t: 'beam', pts: [[9.5, 9.5], [9.5, 0]], y: 3.6, broken: 0.7 },
    // outer bays: big pillars broken low (cover), and the stumps of the outer grid
    ...[[-19, 0, 4.8], [19, 0, 5.4], [0, -19, 3.1], [0, 19, 4.2]].map(([x, z, h]) => ({ t: 'column', x, z, h, s: 0.7, broken: true })),
    ...[[-6, -22, 1.6], [6, 22, 1.5], [-24, 8, 1.3], [24, -8, 1.4]].map(([x, z, h]) => ({ t: 'column', x, z, h, s: 0.9, broken: true })),
    { t: 'fountain', x: 0, z: 0, r: 2.6 },
    { t: 'debris', x: 0, z: 0, w: 64, d: 64, n: 220 },
    { t: 'fire', x: -12, z: 2.5, s: 1 }, { t: 'fire', x: 12, z: -2.5, s: 1 }, { t: 'fire', x: -21, z: 21, s: 0.8 }, { t: 'fire', x: 23.5, z: 17.2, s: 0.6 },
    { t: 'heli', r: 55, h: 34, speed: 0.12 }, { t: 'heli', r: 75, h: 42, speed: -0.08 },
    // the next blocks over, bombed down to a few storeys, then the towers of the city
    { t: 'skyline', towers: [[-52, -20, 14, 10, 9], [-48, 22, 12, 16, 12], [-20, -50, 18, 10, 8], [24, -52, 14, 12, 14], [52, -18, 10, 16, 10], [50, 26, 14, 12, 8], [18, 50, 16, 10, 11], [-24, 52, 12, 14, 9], [-50, -50, 12, 12, 7], [52, 52, 14, 12, 9]] },
    { t: 'skyline', towers: [[-58, -82, 16, 14, 38], [-16, -99, 20, 18, 48], [35, -94, 14, 14, 30], [76, -65, 18, 16, 44], [-95, -30, 16, 16, 34], [-97, 24, 20, 14, 46], [-73, 69, 14, 12, 28], [9, -100, 24, 20, 48],
      [-82, -58, 22, 18, 48], [72, 62, 18, 14, 40], [100, -8, 14, 14, 36], [21, 98, 16, 16, 32], [-35, 94, 20, 16, 44], [92, 38, 18, 18, 48], [-100, -7, 18, 16, 40]] },
  ],
  spawns: [[-30, -30], [30, -30], [-30, 30], [30, 30], [0, -30], [0, 30], [-30, 0], [30, 0], [-14, -14], [14, 14]],
  teamSpawns: { A: [[-30, -8], [-30, 8], [-30, -24], [-30, 24]], B: [[30, 8], [30, -8], [30, 24], [30, -24]] },
  nav: [[0, 8], [0, -8], [-20, -20], [19, -16], [-19, 19], [20, 18], [-7.5, 3], [7.5, -3], [0, -24], [0, 24], [-26, -6], [26, 6], [-14, 26], [14, -26]],
};

/* Dust Yard: a desert supply depot. An overwatch post in the middle (a block hut you can climb onto, sandbags and a
   sun roof up top), a motor pool shed with a truck in the north-east, an ops building in the south-west,
   container rows, sandbag walls and a HESCO perimeter. */
const RD = '#8e3b2e', BL = '#2f5d7c', GN = '#4f6b3a', SB = '#b39a6a', WD = '#7a5a3a', CN = '#b8ae9c', TN = '#a38a62';
const container = (x, z, rot, c, y = 0) => rot ? box(x, z, 2.5, 6, 2.6, c, y) : box(x, z, 6, 2.5, 2.6, c, y);
const DOOR = (off, w = 1.4, h = 2.25) => [off, w, 0, h];
const WIN = (off, w = 1.4, y0 = 1.0, y1 = 2.1) => [off, w, y0, y1];
const dust = {
  id: 'dust', name: 'Dust Yard', blurb: 'Desert supply depot. Containers, sandbags, a motor pool and an overwatch post.',
  size: 33, step: 'sand', ground: '#c9a66b', sky: ['#4f8fcf', '#9cc3e4', '#f3d9a8'], fog: ['#e3cfa5', 45, 190],
  sun: ['#fff3d6', 1.1, [30, 60, 20]], hemi: ['#ffffff', '#a88a5a', 0.7], wall: TN,
  showcase: { x: 0, z: 14, yaw: 0 },
  mats: { [RD]: 'container', [BL]: 'container', [GN]: 'container', [SB]: 'sandbag', [WD]: 'wood', [CN]: 'metal', '#5b6b3a': 'barrel', [TN]: 'hesco' },
  boxes: [
    // overwatch post: sandbags around the roof (the hut, its stairs and sun roof are in decor)
    box(0, -1.95, 4.4, 0.5, 0.9, SB, 3.55), box(-1.95, 0.05, 0.5, 3.5, 0.9, SB, 3.55), box(1.95, 0.05, 0.5, 3.5, 0.9, SB, 3.55),
    box(-1.55, 1.95, 1.3, 0.5, 0.9, SB, 3.55), box(1.55, 1.95, 1.3, 0.5, 0.9, SB, 3.55),
    // container rows
    container(-14, -10, 0, RD), container(-14, -10, 0, BL, 2.6), container(-14, -4, 0, GN),
    container(14, 10, 0, BL), container(14, 10, 0, RD, 2.6), container(14, 4, 0, GN),
    container(-22, 12, 1, BL), container(22, -12, 1, RD), container(-6, -20, 0, GN), container(6, 20, 0, RD),
    container(-25, -22, 0, RD), container(25, 22, 0, BL), container(8, -14, 1, BL), container(-8, 14, 1, GN),
    // sandbag walls
    box(-7, -5, 3, 0.8, 1.1, SB), box(7, 5, 3, 0.8, 1.1, SB), box(-5, 6, 0.8, 3, 1.1, SB), box(5, -6, 0.8, 3, 1.1, SB),
    box(-26, 0, 0.8, 4, 1.1, SB), box(26, 0, 0.8, 4, 1.1, SB), box(0, -27, 4, 0.8, 1.1, SB), box(0, 27, 4, 0.8, 1.1, SB),
    // inside the motor pool and the ops building
    box(26.3, -21.3, 1.3, 1.3, 1.3, WD), box(25.8, -27.1, 1.3, 1.3, 1.3, WD), box(17.6, -20.8, 1, 1, 0.9, '#5b6b3a'),
    box(-20, 25, 2, 2, 1.3, WD), box(-24.5, 23, 1.3, 1.3, 1.3, WD),
    // crates and barrels
    box(-12, 6, 1.3, 1.3, 1.3, WD), box(12, -6, 1.3, 1.3, 1.3, WD), box(-18, 20, 1, 1, 0.9, '#5b6b3a'), box(18, -20, 1, 1, 0.9, '#5b6b3a'),
    box(-29, -10, 1.3, 1.3, 1.3, WD), box(29, 10, 1.3, 1.3, 1.3, WD), box(-10, 25, 1.3, 1.3, 1.3, WD), box(10, -25, 1.3, 1.3, 1.3, WD),
  ],
  decor: [
    // overwatch post
    { t: 'bldg', x: 0, z: 0, w: 4.4, d: 4.4, h: 3.3, th: 0.25, wall: 'cinder', bars: true,
      open: { e: [DOOR(0, 1.1, 2.2)], w: [DOOR(0, 1.1, 2.2)], n: [WIN(0, 1.2, 1.1, 2.0)] },
      lamps: [['e', 0.95, 2.55], ['w', -0.95, 2.55]], signs: [['n', 0, 2.62, 'OP-1', 1.0, 0.3]], inside: { lights: 1 } },
    { t: 'stairs', x: 0, z: 7.82, dir: 'n', top: 3.55, w: 1.4, steps: 10 },
    { t: 'canopy', x: 0, z: 0, w: 4.4, d: 4.4, y: 3.55, h: 2.3 },
    // motor pool (north-east)
    { t: 'bldg', x: 22, z: -24, w: 12, d: 9, h: 4.2, th: 0.2, wall: 'corr', roof: 'gable', rh: 1.4, plinth: 'concrete',
      open: { w: [[0, 3.8, 0, 3.4, 'gate']], n: [DOOR(0, 1.6, 2.3)] }, signs: [['w', 0, 3.75, 'MOTOR POOL', 2.4, 0.45]],
      lamps: [['w', -2.6, 3.45], ['w', 2.6, 3.45]], boxes: [['n', 2.5]], inside: { lights: 3 } },
    { t: 'truck', x: 21.6, z: -25.8, a: 180 },
    // ops building (south-west)
    { t: 'bldg', x: -22, z: 24, w: 12, d: 9, h: 3.4, wall: 'cinder', parapet: 0.45, bars: true,
      open: { s: [DOOR(0, 1.6)], e: [DOOR(0, 1.6)], n: [WIN(-3.5), WIN(3.5)], w: [WIN(0)] },
      signs: [['e', 0, 2.75, 'OPS', 0.9, 0.32]], lamps: [['s', 1.15, 2.55], ['e', 1.15, 2.55]], ac: [['n', 0, 0]], boxes: [['w', 2.5]],
      mast: [3, 2, 4], dish: [-3, -2], inside: { lights: 2 } },
    { t: 'heli', r: 70, h: 40, speed: 0.1 }, { t: 'tower', x: -80, z: -60, h: 14, c: '#c9b28a' }, { t: 'tower', x: 85, z: 40, h: 10, c: '#c9b28a' },
  ],
  spawns: [[-29, -29], [29, 29], [-29, 29], [29, -29], [0, -24], [0, 24], [-29, 4], [29, -4], [-17, 0], [17, 0]],
  teamSpawns: { A: [[-29, -6], [-29, 6], [-29, -18], [-29, 18]], B: [[29, 6], [29, -6], [29, 18], [29, -18]] },
  nav: [[0, 11], [0, -10], [10, 0], [-10, 0], [-22, 24], [21, -21], [-18, 8], [18, -8], [8, 25], [-8, -25], [25, 8], [-25, -8], [-3, 0]],
};

/* Frost Base: a snowed-in mountain base. A command building with a door on every side, two concrete bunkers with
   firing slits, a radar hut you can climb onto, prefab cabins along the edges, a generator shelter, fuel tanks,
   snow banks and pine trees. */
const BK = '#7d8a8f', DK = '#4a5458', RS = '#9a3a32', WO = '#5b4636', SN = '#dfe6ec', IC = '#a9c3d2';
const SLIT = (off, w = 1.6) => [off, w, 1.2, 1.6, 'slit'];
const frost = {
  id: 'frost', name: 'Frost Base', blurb: 'Snowed-in mountain base. Command post, bunkers, a radar hut and pine trees.',
  size: 33, step: 'snow', ground: '#e6ecf1', sky: ['#5e7390', '#9fb2c6', '#dfe7ee'], fog: ['#cfd9e2', 22, 125],
  sun: ['#eef4ff', 0.85, [20, 50, -40]], hemi: ['#e8f0ff', '#8090a0', 0.85], wall: DK,
  showcase: { x: 0, z: 13, yaw: 0 },
  mats: { [DK]: 'metal', [RS]: 'tank', [WO]: 'wood', [SN]: 'snowbank', [IC]: 'ice', '#c7c9c4': 'tank', '#5b6b3a': 'barrel' },
  boxes: [
    // command post furniture
    box(-3, -6, 2.4, 1, 1, WO), box(3, -2, 1, 2.4, 1, WO),
    // fuel tanks
    box(20, -18, 3.2, 3.2, 3.2, RS), box(24, -18, 3.2, 3.2, 3.2, '#c7c9c4'), box(-20, 18, 3.2, 3.2, 3.2, '#c7c9c4'), box(-24, 18, 3.2, 3.2, 3.2, RS),
    // snow banks
    box(-10, 12, 5, 1.2, 1, SN), box(10, 14, 1.2, 5, 1, SN), box(-12, -14, 1.2, 5, 1, SN), box(12, -12, 5, 1.2, 1, SN),
    // crates, ice, fuel drums by the generator
    box(-16, 2, 1.3, 1.3, 1.3, WO), box(16, -2, 1.3, 1.3, 1.3, WO), box(-15.7, 3.3, 1.3, 1.3, 1.3, WO), box(15.7, -3.3, 1.3, 1.3, 1.3, WO),
    box(6, 8, 2, 2, 0.8, IC), box(-6, -16, 2, 2, 0.8, IC), box(26, 26, 2, 2, 1.4, WO), box(-26, -26, 2, 2, 1.4, WO),
    box(4.6, 25.4, 1, 1, 0.9, '#5b6b3a'), box(-4.4, 25.6, 1, 1, 0.9, '#5b6b3a'),
  ],
  decor: [
    // command post
    { t: 'bldg', x: 0, z: -4, w: 12, d: 10, h: 3.6, wall: 'cinderF', snow: true, parapet: 0.35, frameMat: 'steelDk',
      open: { n: [DOOR(0, 2.2, 2.6), WIN(-3.6), WIN(3.6)], s: [DOOR(0, 2.2, 2.6), WIN(-3.6), WIN(3.6)], w: [DOOR(0, 2.2, 2.6), WIN(-3)], e: [DOOR(0, 2.2, 2.6), WIN(3)] },
      signs: [['s', 0, 3.0, 'COMMAND', 2.0, 0.42]], lamps: [['s', -1.7, 2.75], ['n', 1.7, 2.75], ['e', -1.7, 2.75], ['w', 1.7, 2.75]],
      mast: [4, -3, 5], dish: [-4, 2.5], vents: [[-1.5, -2.5], [2, 2.5]], inside: { lights: 3 } },
    // bunkers
    { t: 'bldg', x: -21, z: -19, w: 8, d: 7, h: 3.0, th: 0.6, wall: 'concreteF', snow: true, frameMat: 'steelDk',
      open: { s: [DOOR(0, 2.2, 2.4)], e: [DOOR(0, 2.2, 2.4)], n: [SLIT(-2), SLIT(2)], w: [SLIT(0)] },
      signs: [['s', 2.6, 2.45, 'BUNKER 1', 1.4, 0.3]], lamps: [['e', 1.9, 2.5]], vents: [[-2, -1.5]], inside: { lights: 1 } },
    { t: 'bldg', x: 21, z: 19, w: 8, d: 7, h: 3.0, th: 0.6, wall: 'concreteF', snow: true, frameMat: 'steelDk',
      open: { n: [DOOR(0, 2.2, 2.4)], w: [DOOR(0, 2.2, 2.4)], s: [SLIT(-2), SLIT(2)], e: [SLIT(0)] },
      signs: [['n', -2.6, 2.45, 'BUNKER 2', 1.4, 0.3]], lamps: [['w', -1.9, 2.5]], vents: [[2, 1.5]], inside: { lights: 1 } },
    // radar hut with a roof deck
    { t: 'bldg', x: -6, z: 22, w: 5, d: 5, h: 2.15, wall: 'concreteF', snow: true, frameMat: 'steelDk',
      open: { s: [DOOR(0, 1.2, 2.0)], n: [WIN(0, 1.2, 0.95, 1.7)] }, inside: { lights: 1 } },
    { t: 'stairs', x: -0.08, z: 22, dir: 'w', top: 2.4, w: 1.5, steps: 6 },
    { t: 'rail', pts: [[-3.62, 19.62], [-8.38, 19.62], [-8.38, 24.38], [-3.62, 24.38]], y: 2.56 },
    { t: 'radar', x: -6, z: 22, y: 2.56 },
    // prefab cabins on the edges and the generator shelter
    { t: 'cabin', x: -28, z: 0, a: 90, w: 6, d: 2.6, face: 'n', snow: true, ac: true, sign: 'STORES' },
    { t: 'cabin', x: 28, z: 0, a: 90, w: 6, d: 2.6, face: 's', snow: true, ac: true, sign: 'MEDICAL' },
    { t: 'canopy', x: 0, z: 27, w: 6, d: 3, h: 2.6, snow: true }, { t: 'genset', x: 0, z: 27, snow: true },
    // trees
    { t: 'tree', x: -9, z: 3, s: 1 }, { t: 'tree', x: 9, z: 4, s: 1.2 }, { t: 'tree', x: -14, z: -6, s: 0.9 }, { t: 'tree', x: 14, z: 7, s: 1.1 },
    { t: 'tree', x: -4, z: 16, s: 1 }, { t: 'tree', x: 5, z: -17, s: 1.1 }, { t: 'tree', x: -26, z: 8, s: 1.3 }, { t: 'tree', x: 26, z: -8, s: 1.2 },
    { t: 'tree', x: -18, z: 28, s: 1 }, { t: 'tree', x: 18, z: -28, s: 1 },
    { t: 'tower', x: -70, z: -60, h: 40, c: '#e9eef3' }, { t: 'tower', x: 60, z: -80, h: 55, c: '#e9eef3' }, { t: 'tower', x: 80, z: 50, h: 35, c: '#e9eef3' },
    { t: 'heli', r: 60, h: 38, speed: 0.09 },
  ],
  spawns: [[-29, -29], [29, 29], [-29, 29], [29, -29], [0, -28], [0, 30], [-29, -5], [29, 5], [-14, 9], [14, -9]],
  teamSpawns: { A: [[-29, -8], [-29, 8], [-29, -20], [-29, 20]], B: [[29, 8], [29, -8], [29, 20], [29, -20]] },
  nav: [[0, -4], [-21, -19], [21, 19], [0, 10], [-12, 0], [12, 0], [0, -18], [-18, 10], [18, -10], [10, 24], [-10, -26], [-6, 28]],
};

/* ---------- MATCH RULES ---------- */
const rules = {
  minutes: 5,          // match length
  ffaKills: 15,        // free-for-all: first to this many kills wins
  teamKills: 25,       // 2 v 2: first team to this many kills wins
  respawnSeconds: 3,   // earliest you can go back in after you are eliminated
  classPickSeconds: 4, // extra time to pick a class on the death screen before you are sent back in on your own
  regenDelay: 4,       // seconds without damage before health refills
  regenPerSecond: 30,
  voiceNear: 4,        // free for all with nearby voices: full volume up to this many metres
  voiceFar: 30,        // ... fading to silence at this distance
};

window.VB_CONTENT = { characters, weapons, classes, maps: [ruins, dust, frost], rules };
})();
