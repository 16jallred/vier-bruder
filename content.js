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
   pellets = bullets per shot, recoil = kick upward (radians)
   rocket weapons: speed (m/s), splash (metres)                     */
const weapons = [
  { id: 'twin', name: 'Twin Pistols', model: 'twin', dmg: 19, rate: 0.13, mag: 24, reload: 1.7,
    spread: 0.035, adsSpread: 0.018, range: 55, head: 1.6, zoom: 1.25, recoil: 0.012,
    sound: { f: 1500, d: 0.09, v: 0.55 } },
  { id: 'launcher', name: 'Launcher', model: 'launcher', dmg: 120, rate: 1.1, mag: 1, reload: 2.4,
    spread: 0.01, adsSpread: 0.0, range: 120, head: 1, zoom: 1.4, recoil: 0.05,
    rocket: true, speed: 38, splash: 4.5, sound: { f: 260, d: 0.35, v: 0.8 } },
  { id: 'sniper', name: 'Sniper Rifle', model: 'sniper', dmg: 90, rate: 1.0, mag: 5, reload: 2.5,
    spread: 0.07, adsSpread: 0.0, range: 250, head: 2, zoom: 4.5, recoil: 0.06, scope: true,
    sound: { f: 700, d: 0.28, v: 0.9 } },
  { id: 'rifle', name: 'Assault Rifle', model: 'rifle', dmg: 22, rate: 0.1, mag: 30, reload: 2.0,
    spread: 0.03, adsSpread: 0.008, range: 110, head: 1.5, zoom: 1.7, recoil: 0.01,
    sound: { f: 1000, d: 0.12, v: 0.6 } },
  { id: 'smg', name: 'SMG', model: 'smg', dmg: 15, rate: 0.07, mag: 32, reload: 1.8,
    spread: 0.045, adsSpread: 0.025, range: 45, head: 1.4, zoom: 1.3, recoil: 0.008,
    sound: { f: 1300, d: 0.08, v: 0.5 } },
  { id: 'pistol', name: 'Pistol', model: 'pistol', dmg: 28, rate: 0.22, mag: 12, reload: 1.4,
    spread: 0.025, adsSpread: 0.01, range: 60, head: 1.6, zoom: 1.3, recoil: 0.02,
    sound: { f: 1200, d: 0.1, v: 0.55 } },
  { id: 'shotgun', name: 'Pump Shotgun', model: 'shotgun', dmg: 12, pellets: 9, rate: 0.85, mag: 6, reload: 2.8,
    spread: 0.075, adsSpread: 0.055, range: 32, head: 1.25, zoom: 1.2, recoil: 0.07,
    sound: { f: 480, d: 0.24, v: 0.95 } },
  { id: 'lmg', name: 'Light Machine Gun', model: 'lmg', dmg: 20, rate: 0.085, mag: 100, reload: 4.6,
    spread: 0.05, adsSpread: 0.014, range: 110, head: 1.4, zoom: 1.6, recoil: 0.011, slow: 0.88,
    sound: { f: 820, d: 0.14, v: 0.7 } },
  { id: 'dmr', name: 'Marksman Rifle', model: 'dmr', dmg: 46, rate: 0.3, mag: 15, reload: 2.3,
    spread: 0.035, adsSpread: 0.002, range: 170, head: 1.9, zoom: 3.0, recoil: 0.035, scope: true,
    sound: { f: 780, d: 0.18, v: 0.8 } },
];

/* ---------- WEAPON CLASSES ----------
   picked in the menu after the soldier; each soldier starts on their own class (characters[].cls) */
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
const C1 = '#9a948c', C2 = '#6f6a64', BR = '#8a5a44', RB = '#7d7468', BU = '#3b3632', MT = '#55595c', CR = '#7a6248';
const ruins = {
  id: 'ruins', name: 'Ruins', blurb: 'Burning city at sunset. Close fights and a sniper nest.',
  size: 34, ground: '#6b5d50', sky: ['#2c2233', '#7a3f3a', '#ff8a3c'], fog: ['#a85c38', 22, 105],
  sun: ['#ffb070', 1.0, [-40, 30, -60]], hemi: ['#ffcc99', '#4a3a30', 0.75], wall: C2,
  showcase: { x: 0, z: 12, yaw: 0 },
  mats: { [BR]: 'brick', [BU]: 'wreck', [CR]: 'wood', [MT]: 'metal', [RB]: 'rubble' },
  boxes: [
    // central plaza fountain
    box(0, 0, 5, 5, 0.8, C1), box(0, 0, 1.2, 1.2, 2.2, C2),
    // NW: ruined house
    ...shell(-20, -20, 10, 9, 4, BR, 'se'), box(-23, -22, 3, 2.5, 1, RB),
    // NE: sniper building with an inside platform
    ...shell(19, -19, 12, 11, 4.2, C1, 'sw'), deck(20.4, -21.4, 8.8, 5.6, 2.6, C2), ...stairs(16.6, -14.3, 'n', 2.6, 1.6, C2, 7),
    // SW: half collapsed block (low walls)
    ...shell(-19, 19, 11, 10, 2.2, C2, 'ne'), box(-21, 21, 2.5, 2.5, 1.2, RB), box(-17, 17, 1.6, 1.6, 0.8, RB),
    // SE: shop with broken front
    ...shell(20, 20, 10, 9, 3.6, BR, 'nw'), box(22, 22, 2, 2, 1.1, CR), box(22, 19.5, 1.2, 1.2, 1.1, CR),
    // mid cover: barriers, burnt cars, rubble
    box(-8, -6, 4, 0.6, 1.0, C1), box(8, 6, 4, 0.6, 1.0, C1), box(-6, 9, 0.6, 4, 1.0, C1), box(6, -9, 0.6, 4, 1.0, C1),
    box(-12, 2, 4.2, 2, 1.1, BU), box(-12, 2, 2.2, 1.8, 0.6, BU, 1.1),
    box(12, -2, 2, 4.2, 1.1, BU), box(12, -2, 1.8, 2.2, 0.6, BU, 1.1),
    box(0, -16, 6, 2, 0.7, RB), box(0, -16, 3, 1.4, 1.5, RB), box(0, 16, 5, 2.4, 0.9, RB), box(1, 16, 2, 1.5, 1.7, RB),
    box(-27, 0, 2, 6, 1.2, RB), box(27, 0, 2, 6, 1.2, RB), box(-14, -12, 1.2, 1.2, 1.2, CR), box(14, 12, 1.2, 1.2, 1.2, CR),
    box(-3, -26, 8, 0.6, 2.4, C2), box(3, 26, 8, 0.6, 2.4, C2), box(-28, -12, 0.6, 6, 2, C2), box(28, 12, 0.6, 6, 2, C2),
    // broken pillars
    box(-6, -22, 1, 1, 3.5, C1), box(6, 22, 1, 1, 3.5, C1), box(-24, 8, 1, 1, 2.6, C1), box(24, -8, 1, 1, 2.6, C1),
  ],
  decor: [
    { t: 'fire', x: -12, z: 2.5, s: 1 }, { t: 'fire', x: 12, z: -2.5, s: 1 }, { t: 'fire', x: -21, z: 21, s: 0.8 },
    { t: 'heli', r: 55, h: 34, speed: 0.12 }, { t: 'heli', r: 75, h: 42, speed: -0.08 },
    { t: 'tower', x: -60, z: -70, h: 30 }, { t: 'tower', x: 70, z: -55, h: 38 }, { t: 'tower', x: -75, z: 50, h: 24 },
    { t: 'tower', x: 55, z: 75, h: 34 },
  ],
  spawns: [[-30, -30], [30, -30], [-30, 30], [30, 30], [0, -30], [0, 30], [-30, 0], [30, 0], [-14, -14], [14, 14]],
  teamSpawns: { A: [[-30, -8], [-30, 8], [-30, -24], [-30, 24]], B: [[30, 8], [30, -8], [30, 24], [30, -24]] },
};

const RD = '#8e3b2e', BL = '#2f5d7c', GN = '#4f6b3a', SB = '#b39a6a', WD = '#7a5a3a', CN = '#b8ae9c', TN = '#a38a62';
const container = (x, z, rot, c, y = 0) => rot ? box(x, z, 2.5, 6, 2.6, c, y) : box(x, z, 6, 2.5, 2.6, c, y);
const dust = {
  id: 'dust', name: 'Dust Yard', blurb: 'Desert supply depot. Containers, sandbags and a watchtower.',
  size: 33, ground: '#c9a66b', sky: ['#4f8fcf', '#9cc3e4', '#f3d9a8'], fog: ['#e3cfa5', 40, 140],
  sun: ['#fff3d6', 1.1, [30, 60, 20]], hemi: ['#ffffff', '#a88a5a', 0.7], wall: TN,
  showcase: { x: 0, z: 14, yaw: 0 },
  mats: { [RD]: 'container', [BL]: 'container', [GN]: 'container', [SB]: 'sandbag', [WD]: 'wood', [CN]: 'metal', '#5b6b3a': 'barrel', [TN]: 'hesco' },
  boxes: [
    // watchtower in the middle
    box(-1.8, -1.8, 0.4, 0.4, 4.2, WD), box(1.8, -1.8, 0.4, 0.4, 4.2, WD), box(-1.8, 1.8, 0.4, 0.4, 4.2, WD), box(1.8, 1.8, 0.4, 0.4, 4.2, WD),
    deck(0, 0, 4.4, 4.4, 4.2, WD), box(0, -2.1, 4.4, 0.2, 1, WD, 4.2), box(-2.1, 0, 0.2, 4.4, 1, WD, 4.2), box(2.1, 0, 0.2, 4.4, 1, WD, 4.2),
    ...stairs(0.6, 7.3, 'n', 4.2, 1.4, WD, 10),
    // container rows
    container(-14, -10, 0, RD), container(-14, -10, 0, BL, 2.6), container(-14, -4, 0, GN),
    container(14, 10, 0, BL), container(14, 10, 0, RD, 2.6), container(14, 4, 0, GN),
    container(-22, 12, 1, BL), container(22, -12, 1, RD), container(-6, -20, 0, GN), container(6, 20, 0, RD),
    container(-25, -22, 0, RD), container(25, 22, 0, BL), container(8, -14, 1, BL), container(-8, 14, 1, GN),
    // sandbag walls
    box(-7, -5, 3, 0.8, 1.1, SB), box(7, 5, 3, 0.8, 1.1, SB), box(-5, 6, 0.8, 3, 1.1, SB), box(5, -6, 0.8, 3, 1.1, SB),
    box(-26, 0, 0.8, 4, 1.1, SB), box(26, 0, 0.8, 4, 1.1, SB), box(0, -27, 4, 0.8, 1.1, SB), box(0, 27, 4, 0.8, 1.1, SB),
    // hangar (big shed)
    ...shell(22, -24, 12, 9, 5, CN, 'nw', 0.5, 3.2), box(20, -25, 2, 2, 1.3, WD), box(24.5, -23, 1.3, 1.3, 1.3, WD),
    ...shell(-22, 24, 12, 9, 5, CN, 'se', 0.5, 3.2), box(-20, 25, 2, 2, 1.3, WD), box(-24.5, 23, 1.3, 1.3, 1.3, WD),
    // crates and barrels
    box(-12, 6, 1.3, 1.3, 1.3, WD), box(12, -6, 1.3, 1.3, 1.3, WD), box(-18, 20, 1, 1, 0.9, '#5b6b3a'), box(18, -20, 1, 1, 0.9, '#5b6b3a'),
    box(-29, -10, 1.3, 1.3, 1.3, WD), box(29, 10, 1.3, 1.3, 1.3, WD), box(-10, 25, 1.3, 1.3, 1.3, WD), box(10, -25, 1.3, 1.3, 1.3, WD),
  ],
  decor: [
    { t: 'heli', r: 70, h: 40, speed: 0.1 }, { t: 'tower', x: -80, z: -60, h: 14, c: '#c9b28a' }, { t: 'tower', x: 85, z: 40, h: 10, c: '#c9b28a' },
  ],
  spawns: [[-29, -29], [29, 29], [-29, 29], [29, -29], [0, -24], [0, 24], [-29, 4], [29, -4], [-17, 0], [17, 0]],
  teamSpawns: { A: [[-29, -6], [-29, 6], [-29, -18], [-29, 18]], B: [[29, 6], [29, -6], [29, 18], [29, -18]] },
};

const BK = '#7d8a8f', DK = '#4a5458', RS = '#9a3a32', WO = '#5b4636', SN = '#dfe6ec', IC = '#a9c3d2';
const frost = {
  id: 'frost', name: 'Frost Base', blurb: 'Snowed-in mountain base. Bunkers, fuel tanks and pine trees.',
  size: 33, ground: '#e6ecf1', sky: ['#5e7390', '#9fb2c6', '#dfe7ee'], fog: ['#cfd9e2', 18, 95],
  sun: ['#eef4ff', 0.85, [20, 50, -40]], hemi: ['#e8f0ff', '#8090a0', 0.85], wall: DK,
  showcase: { x: 0, z: 13, yaw: 0 },
  mats: { [DK]: 'metal', [RS]: 'tank', [WO]: 'wood', [SN]: 'snowbank', [IC]: 'ice', '#c7c9c4': 'tank' },
  boxes: [
    // command building (with roof over the back half)
    ...shell(0, -4, 12, 10, 3.6, BK, 'nsew'), box(0, -7, 12.5, 4.2, 0.35, DK, 3.6), box(-3, -6, 2.4, 1, 1, WO), box(3, -2, 1, 2.4, 1, WO),
    // bunkers with roofs
    ...shell(-21, -19, 8, 7, 3, DK, 'se'), box(-21, -19, 8.5, 7.5, 0.4, BK, 3),
    ...shell(21, 19, 8, 7, 3, DK, 'nw'), box(21, 19, 8.5, 7.5, 0.4, BK, 3),
    // fuel tanks + walkway
    box(20, -18, 3.2, 3.2, 3.2, RS), box(24, -18, 3.2, 3.2, 3.2, '#c7c9c4'), box(-20, 18, 3.2, 3.2, 3.2, '#c7c9c4'), box(-24, 18, 3.2, 3.2, 3.2, RS),
    // snow banks and walls
    box(-10, 12, 5, 1.2, 1, SN), box(10, 14, 1.2, 5, 1, SN), box(-12, -14, 1.2, 5, 1, SN), box(12, -12, 5, 1.2, 1, SN),
    box(-28, 0, 1, 8, 1.6, BK), box(28, 0, 1, 8, 1.6, BK), box(0, 27, 10, 1, 1.6, BK), box(5, 25, 1, 3, 1.6, BK),
    // crates and ice
    box(-16, 2, 1.3, 1.3, 1.3, WO), box(16, -2, 1.3, 1.3, 1.3, WO), box(-15.7, 3.3, 1.3, 1.3, 1.3, WO), box(15.7, -3.3, 1.3, 1.3, 1.3, WO),
    box(6, 8, 2, 2, 0.8, IC), box(-6, -16, 2, 2, 0.8, IC), box(26, 26, 2, 2, 1.4, WO), box(-26, -26, 2, 2, 1.4, WO),
    // radar platform with stairs
    deck(-6, 22, 5, 5, 2.4, DK), box(-8.3, 22, 0.3, 5, 1, DK, 2.4), ...stairs(-0.2, 22, 'w', 2.4, 1.5, DK, 6),
  ],
  decor: [
    { t: 'tree', x: -9, z: 3, s: 1 }, { t: 'tree', x: 9, z: 4, s: 1.2 }, { t: 'tree', x: -14, z: -6, s: 0.9 }, { t: 'tree', x: 14, z: 7, s: 1.1 },
    { t: 'tree', x: -4, z: 16, s: 1 }, { t: 'tree', x: 5, z: -17, s: 1.1 }, { t: 'tree', x: -26, z: 8, s: 1.3 }, { t: 'tree', x: 26, z: -8, s: 1.2 },
    { t: 'tree', x: -18, z: 28, s: 1 }, { t: 'tree', x: 18, z: -28, s: 1 }, { t: 'radar', x: -6, z: 22, y: 2.4 },
    { t: 'tower', x: -70, z: -60, h: 40, c: '#e9eef3' }, { t: 'tower', x: 60, z: -80, h: 55, c: '#e9eef3' }, { t: 'tower', x: 80, z: 50, h: 35, c: '#e9eef3' },
    { t: 'heli', r: 60, h: 38, speed: 0.09 },
  ],
  spawns: [[-29, -29], [29, 29], [-29, 29], [29, -29], [0, -28], [0, 29], [-29, -4], [29, 4], [-14, 9], [14, -9]],
  teamSpawns: { A: [[-29, -8], [-29, 8], [-29, -20], [-29, 20]], B: [[29, 8], [29, -8], [29, 20], [29, -20]] },
};

/* ---------- MATCH RULES ---------- */
const rules = {
  minutes: 5,          // match length
  ffaKills: 15,        // free-for-all: first to this many kills wins
  teamKills: 25,       // 2 v 2: first team to this many kills wins
  respawnSeconds: 3,
  regenDelay: 4,       // seconds without damage before health refills
  regenPerSecond: 30,
};

window.VB_CONTENT = { characters, weapons, classes, maps: [ruins, dust, frost], rules };
})();
