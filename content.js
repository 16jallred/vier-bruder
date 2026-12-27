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

/* ---------- GRENADES ----------
   every soldier (bots too) starts each life with perLife hand grenades. fuse = seconds from the throw to the blast,
   dmg = damage right on top of it, falling to nothing at splash metres; cover between you and the blast protects you.
   speed = throwing speed (m/s), gravity = how fast it drops (m/s each second) */
const grenade = { perLife: 2, fuse: 2.8, dmg: 150, splash: 7, speed: 19, gravity: 14 };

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
/* Black Tide, the submarine base, lives in its own file, maps/blacktide.js. */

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

/* Frost Base lives in its own file, maps/frost.js, and Willow Run in maps/willow.js. */

/* ---------- MATCH RULES ---------- */
const rules = {
  minutes: 5,          // match length
  ffaKills: 15,        // free-for-all: first to this many kills wins
  teamKills: 25,       // Team Deathmatch: first team to this many kills wins, with 4 soldiers. It grows with the match: 8 soldiers = 50
  flagCaptures: 3,     // Capture The Flag: first team to bring home this many flags wins
  flagMinutes: 8,      // Capture The Flag: match length
  flagBack: 20,        // seconds a dropped flag lies on the ground before it goes home on its own
  teamSize: 4,         // Team Deathmatch: most soldiers on one team, bots included (each map has at least this many start points per team)
  squadSize: 4,        // most real players in one match
  respawnSeconds: 3,   // earliest you can go back in after you are eliminated
  classPickSeconds: 4, // extra time to pick a class on the death screen before you are sent back in on your own
  regenDelay: 4,       // seconds without damage before health refills
  regenPerSecond: 30,
  voiceNear: 4,        // free for all with nearby voices: full volume up to this many metres
  voiceFar: 30,        // ... fading to silence at this distance
};

/* ---------- BOTS IN TEAM DEATHMATCH ----------
   Bots on the side of whoever starts the match are that player's three brothers, with their own weapons.
   These four fill the other side. ch = which soldier they look like, cls = weapon class */
const bots = [
  { name: 'Wolf', ch: 'rust', cls: 'assault' },
  { name: 'Falke', ch: 'hawk', cls: 'marksman' },
  { name: 'Luchs', ch: 'blitz', cls: 'rusher' },
  { name: 'Dachs', ch: 'boom', cls: 'gunner' },
];

/* ---------- BOT DIFFICULTY ----------
   1 to 5, picked in the main menu. It counts for every bot in the match, on both teams, and only changes how well they
   play: health, weapons and damage are the same for everybody. Level 4 is how all bots played before there was a choice.
   see = how far they notice someone (metres), wide = how wide they look (degrees, 360 = also behind them; anyone very close
   or who just hit them is noticed anyway), react = seconds before they shoot at someone new [from, to],
   turn = how fast they turn (radians a second), miss = how far they aim beside you (level 4 = 1),
   lag = seconds their aim is behind when you run, burst / rest = seconds they keep firing and then pause [from, to] (none = no pauses),
   head = share of shots aimed at the head, sights = from how many metres on they aim through the sights,
   dodge = how much they sidestep while shooting, hunt = how often they walk to where an enemy is,
   nades = how long they wait between grenades (level 4 = 1, 0 = they throw none), runs = share of grenades they run from,
   flag = how much of the time an attacker goes for the flag in Capture The Flag */
const botLevels = [
  { name: 'Very easy', see: 32, wide: 130, react: [1, 1.8], turn: 2.4, miss: 2.8, lag: 0.32, burst: [0.4, 0.8], rest: [0.9, 1.6], dodge: 0.25, hunt: 0.45, nades: 0, runs: 0.35, flag: 0.2 },
  { name: 'Easy', see: 45, wide: 180, react: [0.7, 1.3], turn: 3.2, miss: 1.9, lag: 0.18, burst: [0.6, 1.1], rest: [0.5, 1], dodge: 0.5, hunt: 0.6, nades: 2.5, runs: 0.5, flag: 0.4 },
  { name: 'Medium', see: 58, wide: 240, react: [0.55, 1.1], turn: 4, miss: 1.45, lag: 0.12, burst: [0.8, 1.6], rest: [0.3, 0.7], dodge: 0.65, hunt: 0.7, nades: 1.5, runs: 0.6, flag: 0.7 },
  { name: 'Hard', see: 70, wide: 360, react: [0.35, 0.8], turn: 5, miss: 1, dodge: 0.8, hunt: 0.8, nades: 1, runs: 0.7, flag: 1 },
  { name: 'Very hard', see: 90, wide: 360, react: [0.12, 0.3], turn: 9, miss: 0.5, head: 0.3, sights: 12, dodge: 1, hunt: 0.95, nades: 0.6, runs: 0.95, flag: 1 },
];

window.VB_CONTENT = { characters, weapons, grenade, classes, bots, botLevels, maps: [dust], rules };
})();
