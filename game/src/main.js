// Lantern Vale — Keeper of the Nine Flames.
// A small open world in one valley: walk, ride the market cart or sail Old
// Tam's skiff between six districts, follow the golden route on the map, help
// the valley folk, and relight the nine flames before the festival.
//
// Controls: WASD / arrows move · Shift sprint · E interact / talk / mount ·
// M map · H help · P pause · N mute · mouse click to walk to a spot.

import {
  WORLD, LAKE, RIVER_WEST, RIVER_SOUTH, ROADS, DISTRICTS, BEACONS, LANTERNS,
  NPC_DEFS, QUESTS, buildWorld, isWater, nearWater, onBridge, routeTo,
  clamp, lerp, dist, coastX, makeRng,
} from './world.js';
import {
  makeTerrain, drawTree, drawBuilding, drawStall, drawLighthouse, drawWindmill,
  drawBellTower, drawShrine, drawBeaconPost, drawLanternPost, drawPerson,
  drawBoat, drawCart, drawFlame, ellipse, rr,
} from './render.js';
import { ensureAudio, sfx, updateMusic, toggleMute, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shot = params.get('shot') || '';

let W = 1280, H = 800, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize);
resize();

const world = buildWorld(seed);
const terrain = makeTerrain(seed);
const rng = makeRng(seed * 31 + 5);

// ---------------------------------------------------------------- state
const S = {
  mode: 'title',           // title | play | win
  paused: false, help: false, mapOpen: false,
  time: 0,                 // seconds played
  dayT: 0.30,              // 0 dawn … 0.5 noon … 0.75 dusk … 1 night
  stage: 0, moss: 0, shards: 0, oil: false,
  litBeacons: new Set(), litLanterns: new Set(),
  dialogue: null, toast: null, district: null, districtT: 0,
  cam: { x: 700, y: 1850 }, shake: 0,
  route: [], routeKey: '', routeTimer: 0,
  particles: [], gulls: [], clouds: [],
  startedAt: 0, finishedIn: 0,
};
const player = {
  x: 720, y: 1905, vx: 0, vy: 0, angle: -0.6, moving: false, walk: 0, seed: 3,
  coat: '#2e6e6a', hat: '#d9a441', scarf: '#c94f43', belt: '#4a3420', skin: '#e8b98a',
  stamina: 1, hearts: 5, vehicle: null, moveTarget: null, stepT: 0,
};
const boat = { x: 470, y: 1885, angle: 0.15, moving: false, wake: false };
const cart = { x: 1780, y: 1760, angle: 0, moving: false, wheel: 0 };
const npcs = NPC_DEFS.map((d, i) => ({
  ...d, tx: d.x, ty: d.y, wait: rng() * 3, moving: false, walk: rng() * 9, seed: i * 1.7,
  bubble: '', bubbleT: 0, bubbleCd: 4 + rng() * 9,
}));
for (let i = 0; i < 9; i++) S.gulls.push({ cx: 480 + rng() * 420, cy: 1500 + rng() * 700, r: 90 + rng() * 220, a: rng() * 7, sp: 0.12 + rng() * 0.14 });
for (let i = 0; i < 7; i++) S.clouds.push({ x: rng() * WORLD.w, y: rng() * WORLD.h, s: 0.7 + rng(), v: 7 + rng() * 9 });
for (let i = 0; i < 90; i++) S.particles.push({
  x: rng() * WORLD.w, y: rng() * WORLD.h, vx: -6 - rng() * 14, vy: 4 + rng() * 9,
  ph: rng() * 7, kind: i % 3 ? 'petal' : 'firefly',
});

const keys = new Set();
let mouse = { x: 0, y: 0, down: false };
const zoom = () => clamp(H / 1020, 0.52, 1.12);
const nightFactor = () => {
  const sun = Math.sin(S.dayT * Math.PI * 2 - Math.PI / 2) * -1; // -1 noon … 1 midnight-ish
  return clamp((sun + 0.25) / 1.1, 0, 1);
};
const flamesLit = () => S.litBeacons.size + S.litLanterns.size;

function objective() {
  const q = QUESTS[S.stage];
  if (!q) return { title: 'Festival of Lanterns', place: 'Emberwick Harbor', x: 700, y: 1850, icon: '🎉', text: 'All nine flames burn. The valley is yours to wander.' };
  let { x, y } = q;
  if (q.id === 'moss') {
    const m = world.moss.filter((o) => !o.taken).sort((a, b) => dist(player.x, player.y, a.x, a.y) - dist(player.x, player.y, b.x, b.y))[0];
    if (m) { x = m.x; y = m.y; }
  }
  if (q.id === 'beacons') {
    const b = BEACONS.filter((o) => !S.litBeacons.has(o.id)).sort((a, b) => dist(player.x, player.y, a.x, a.y) - dist(player.x, player.y, b.x, b.y))[0];
    if (b) { x = b.x; y = b.y; }
  }
  if (q.id === 'lanterns') {
    const l = LANTERNS.filter((o) => !S.litLanterns.has(o.id)).sort((a, b) => dist(player.x, player.y, a.x, a.y) - dist(player.x, player.y, b.x, b.y))[0];
    if (l) { x = l.x; y = l.y; }
  }
  const progress = q.id === 'moss' ? `${S.moss} / 3 gathered`
    : q.id === 'beacons' ? `${S.litBeacons.size} / 3 lit`
    : q.id === 'lanterns' ? `${S.litLanterns.size} / 6 lit` : '';
  return { ...q, x, y, progress };
}

function toast(text, sub = '') {
  S.toast = { text, sub, t: 4.2 };
  statusEl.textContent = text;
}
function say(name, lines, onDone = null) {
  S.dialogue = { name, lines: [...lines], i: 0, onDone };
  sfx.talk();
}
function burst(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, sp = 30 + rng() * 90;
    S.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 34, ph: rng() * 7, kind: 'spark', color, life: 0.9 });
  }
}

// ---------------------------------------------------------------- collision
function blocked(x, y, vehicle) {
  if (x < 60 || y < 60 || x > WORLD.w - 60 || y > WORLD.h - 60) return true;
  const water = isWater(x, y);
  if (vehicle === 'boat') return !water && !nearWater(x, y, 14);
  if (water && !onBridge(x, y)) {
    // Docks are walkable planks over the water.
    const onDock = (x > 320 && x < 640 && y > 1858 && y < 1910) || (x > 320 && x < 580 && y > 1958 && y < 2006)
      || (x > 1844 && x < 1894 && y > 1000 && y < 1150);
    if (!onDock) return true;
  }
  for (const b of world.buildings) {
    if (Math.abs(b.x - x) < b.w / 2 + 14 && Math.abs(b.y - y) < b.h / 2 + 12 && y > b.y - b.h / 2 - 26) return true;
  }
  if (dist(x, y, 1650, 1620) < 62) return true;        // bell tower
  if (dist(x, y, 470, 540) < 52) return true;          // lighthouse
  if (dist(x, y, 2740, 1760) < 56) return true;        // windmill
  if (dist(x, y, 2650, 585) < 66 && y < 640) return true; // shrine house
  for (const t of world.trees) {
    if (Math.abs(t.x - x) < 15 && Math.abs(t.y - y) < 15 && dist(x, y, t.x, t.y) < 15) return true;
  }
  return false;
}

// ---------------------------------------------------------------- quests
function advanceStage() {
  S.stage++;
  sfx.quest();
  const q = QUESTS[S.stage];
  if (q) toast(`New task: ${q.title}`, q.text);
  S.routeKey = '';
}
function talkTo(npc) {
  const stage = QUESTS[S.stage]?.id;
  if (npc.name === 'Keeper Mara' && stage === 'mara') {
    say(npc.name, [
      'You came! Last night every flame in the vale went dark at once — lighthouse, shrine, windmill, even the roadside lanterns.',
      'Fen at Bell Market can brew flame-oil, but she needs glowmoss from Pinehollow, up the north-west road.',
      'Take Old Tam\'s skiff or the market cart when your feet tire. Press M — I marked your route in gold.',
    ], () => advanceStage());
  } else if (npc.name === 'Fen the Apothecary' && stage === 'fen') {
    say(npc.name, [
      'Glowmoss! Still glowing — perfect. One moment… there: flame-oil, enough for all nine.',
      'Light the three great beacons first: Lighthouse Point, Shrine Hill and the Windmill.',
      'Then the six wayside lanterns. The map route will guide you. Go, keeper!',
    ], () => { S.oil = true; S.moss = 0; advanceStage(); });
  } else if (npc.name === 'Keeper Mara' && stage === 'festival') {
    say(npc.name, [
      'Nine flames, all burning. Look at them — the whole valley is a string of lanterns again.',
      'Ilsa, ring the bell! Keeper, the Festival of Lanterns is yours.',
    ], () => {
      S.mode = 'win';
      S.finishedIn = S.time;
      sfx.bell();
      for (let i = 0; i < 5; i++) burst(player.x + (rng() - 0.5) * 500, player.y - 120 - rng() * 160, ['#ffd97a', '#e58bb1', '#7fd4c1'][i % 3], 26);
    });
  } else if (npc.name === 'Fen the Apothecary' && stage === 'moss') {
    say(npc.name, ['Glowmoss, keeper — three sprigs from deep in Pinehollow. Follow the gold route north-west.']);
  } else {
    say(npc.name, npc.lines);
  }
}

function nearestInteract() {
  if (player.vehicle) return { kind: 'dismount', label: player.vehicle === 'boat' ? 'Step ashore' : 'Hop off the cart', x: player.x, y: player.y };
  const cands = [];
  for (const npc of npcs) cands.push({ kind: 'npc', npc, x: npc.x, y: npc.y, label: `Talk to ${npc.name}` });
  for (const m of world.moss) if (!m.taken) cands.push({ kind: 'moss', obj: m, x: m.x, y: m.y, label: 'Gather glowmoss' });
  for (const b of BEACONS) if (!S.litBeacons.has(b.id)) cands.push({ kind: 'beacon', obj: b, x: b.x, y: b.y + 10, label: `Light the ${b.name}` });
  for (const l of LANTERNS) if (!S.litLanterns.has(l.id)) cands.push({ kind: 'lantern', obj: l, x: l.x, y: l.y, label: `Light the ${l.name}` });
  cands.push({ kind: 'boat', x: boat.x, y: boat.y, label: 'Sail Old Tam\'s skiff' });
  cands.push({ kind: 'cart', x: cart.x, y: cart.y, label: 'Ride the market cart' });
  cands.sort((a, b) => dist(player.x, player.y, a.x, a.y) - dist(player.x, player.y, b.x, b.y));
  const best = cands[0];
  return best && dist(player.x, player.y, best.x, best.y) < 104 ? best : null;
}

function interact() {
  if (S.dialogue) {
    S.dialogue.i++;
    sfx.talk();
    if (S.dialogue.i >= S.dialogue.lines.length) {
      const done = S.dialogue.onDone;
      S.dialogue = null;
      if (done) done();
    }
    return;
  }
  const it = nearestInteract();
  if (!it) return;
  if (it.kind === 'npc') talkTo(it.npc);
  else if (it.kind === 'moss') {
    it.obj.taken = true; S.moss++;
    burst(it.x, it.y - 14, '#8fe388', 18); sfx.pickup();
    toast(`Glowmoss gathered (${S.moss} / 3)`, S.moss >= 3 ? 'Carry it to Fen at Bell Market.' : 'It hums faintly, like a held note.');
    if (S.moss >= 3 && QUESTS[S.stage]?.id === 'moss') advanceStage();
    S.routeKey = '';
  } else if (it.kind === 'beacon' || it.kind === 'lantern') {
    const stage = QUESTS[S.stage]?.id;
    const ready = it.kind === 'beacon' ? (stage === 'beacons' || stage === 'lanterns' || stage === 'festival') : (stage === 'lanterns' || stage === 'festival');
    if (!ready) {
      say('Unlit flame', [S.oil ? 'The great beacons must burn first.' : 'Cold and dark. You need Fen\'s flame-oil before this will catch.']);
      return;
    }
    if (it.kind === 'beacon') S.litBeacons.add(it.obj.id); else S.litLanterns.add(it.obj.id);
    burst(it.x, it.y - 30, '#ffb84d', 30); sfx.flame();
    toast(`${it.obj.name} lit!  🔥 ${flamesLit()} / 9 flames`, '');
    if (it.kind === 'beacon' && S.litBeacons.size >= 3 && stage === 'beacons') advanceStage();
    if (it.kind === 'lantern' && S.litLanterns.size >= 6 && stage === 'lanterns') advanceStage();
    S.routeKey = '';
  } else if (it.kind === 'boat' || it.kind === 'cart') {
    player.vehicle = it.kind;
    player.moveTarget = null;
    sfx.splash();
    toast(it.kind === 'boat' ? 'Aboard the skiff ⛵' : 'On the market cart 🐴',
      it.kind === 'boat' ? 'Sail with WASD. Press E near a shore to step off.' : 'Faster on roads. Press E to hop off.');
  } else if (it.kind === 'dismount') {
    if (player.vehicle === 'boat') {
      // Find the nearest dry footing in a widening ring.
      let placed = false;
      for (let r = 40; r < 260 && !placed; r += 22) {
        for (let a = 0; a < Math.PI * 2; a += 0.4) {
          const x = player.x + Math.cos(a) * r, y = player.y + Math.sin(a) * r;
          if (!isWater(x, y) && !blocked(x, y, null)) { player.x = x; player.y = y; placed = true; break; }
        }
      }
      if (!placed) { toast('No shore in reach', 'Sail closer to land first.'); return; }
    } else {
      player.x += 46; player.y += 30;
      if (blocked(player.x, player.y, null)) { player.x -= 92; }
    }
    player.vehicle = null;
    sfx.step(false);
  }
}

// ---------------------------------------------------------------- update
function update(dt) {
  S.time += dt;
  if (!shot) S.dayT = (S.dayT + dt / 300) % 1;
  if (S.toast) { S.toast.t -= dt; if (S.toast.t <= 0) S.toast = null; }
  if (S.districtT > 0) S.districtT -= dt;
  updateMusic(dt, nightFactor() > 0.5);

  // NPCs amble around home, pause, and chat to themselves.
  for (const npc of npcs) {
    npc.bubbleCd -= dt;
    if (npc.bubbleT > 0) npc.bubbleT -= dt;
    const nearPlayer = dist(npc.x, npc.y, player.x, player.y) < 240;
    if (nearPlayer && npc.bubbleCd <= 0 && S.mode === 'play') {
      npc.bubble = npc.lines[(rng() * npc.lines.length) | 0];
      npc.bubbleT = 3.6; npc.bubbleCd = 11 + rng() * 8;
    }
    if (npc.wait > 0) { npc.wait -= dt; npc.moving = false; continue; }
    const d = dist(npc.x, npc.y, npc.tx, npc.ty);
    if (d < 8) {
      npc.wait = 1.6 + rng() * 3.4;
      npc.tx = npc.home[0] + (rng() - 0.5) * 260;
      npc.ty = npc.home[1] + (rng() - 0.5) * 200;
      if (blocked(npc.tx, npc.ty, null)) { npc.tx = npc.home[0]; npc.ty = npc.home[1]; }
    } else {
      const sp = 52 * dt;
      npc.x += ((npc.tx - npc.x) / d) * sp;
      npc.y += ((npc.ty - npc.y) / d) * sp;
      npc.moving = true; npc.walk += dt * 7;
    }
  }

  // Ambient life: gulls, clouds, drifting petals and fireflies.
  for (const g of S.gulls) g.a += dt * g.sp;
  for (const c of S.clouds) { c.x += c.v * dt; if (c.x > WORLD.w + 320) c.x = -320; }
  for (const p of S.particles) {
    p.x += p.vx * dt + Math.sin(S.time * 1.4 + p.ph) * 12 * dt;
    p.y += p.vy * dt + Math.cos(S.time * 1.1 + p.ph) * 8 * dt;
    if (p.kind === 'spark') { p.vy += 130 * dt; p.life -= dt; }
    if (p.x < 0) p.x = WORLD.w; if (p.y > WORLD.h) p.y = 0;
  }
  S.particles = S.particles.filter((p) => p.kind !== 'spark' || p.life > 0);

  if (S.mode !== 'play' || S.paused || S.mapOpen || S.help) {
    // Title camera drifts over the harbor.
    if (S.mode === 'title' && !shot) {
      S.cam.x = 760 + Math.sin(S.time * 0.05) * 240;
      S.cam.y = 1780 + Math.cos(S.time * 0.037) * 130;
    }
    return;
  }

  // --- player movement (keys, or click-to-walk target)
  let mx = 0, my = 0;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (keys.has('w') || keys.has('arrowup')) my -= 1;
  if (keys.has('s') || keys.has('arrowdown')) my += 1;
  if ((mx || my) && !S.dialogue) player.moveTarget = null;
  if (!mx && !my && player.moveTarget && !S.dialogue) {
    const d = dist(player.x, player.y, player.moveTarget.x, player.moveTarget.y);
    if (d < 14) player.moveTarget = null;
    else { mx = (player.moveTarget.x - player.x) / d; my = (player.moveTarget.y - player.y) / d; }
  }
  const sprinting = (keys.has('shift')) && player.stamina > 0.02 && !player.vehicle;
  let speed = player.vehicle === 'boat' ? 305 : player.vehicle === 'cart' ? 345 : sprinting ? 338 : 218;
  if (S.dialogue) speed = 0;
  const len = Math.hypot(mx, my) || 1;
  player.moving = !!(mx || my) && speed > 0;
  if (player.moving) {
    const vx = (mx / len) * speed * dt, vy = (my / len) * speed * dt;
    const nx = player.x + vx, ny = player.y + vy;
    if (!blocked(nx, player.y, player.vehicle)) player.x = nx;
    else if (player.moveTarget) player.moveTarget = null;
    if (!blocked(player.x, ny, player.vehicle)) player.y = ny;
    else if (player.moveTarget) player.moveTarget = null;
    player.angle = Math.atan2(my, mx);
    player.walk += dt * (sprinting ? 13 : 9.5);
    player.stepT -= dt;
    if (player.stepT <= 0) { player.stepT = player.vehicle ? 0.42 : 0.3; sfx.step(player.vehicle === 'boat'); }
    if (sprinting) player.stamina = Math.max(0, player.stamina - dt * 0.34);
  } else {
    player.stamina = Math.min(1, player.stamina + dt * 0.22);
  }
  if (player.vehicle === 'boat') { boat.x = player.x; boat.y = player.y; boat.angle = lerpAngle(boat.angle, player.angle, dt * 4); boat.moving = player.moving; boat.wake = player.moving; }
  if (player.vehicle === 'cart') { cart.x = player.x; cart.y = player.y; cart.angle = lerpAngle(cart.angle, player.angle, dt * 4); cart.moving = player.moving; if (player.moving) cart.wheel += dt * 7; }

  // Amber shards sparkle and collect on touch.
  for (const s of world.shards) {
    if (!s.taken && dist(player.x, player.y, s.x, s.y) < 46) {
      s.taken = true; S.shards++;
      burst(s.x, s.y - 16, '#ffca6a', 14); sfx.pickup();
      toast(`Amber shard found  ◆ ${S.shards} / ${world.shards.length}`, S.shards === world.shards.length ? 'Every shard in the valley — the keeper\'s hoard is complete!' : '');
    }
  }

  // District discovery banner.
  const near = DISTRICTS.reduce((b, d) => (dist(player.x, player.y, d.x, d.y) < dist(player.x, player.y, b.x, b.y) ? d : b), DISTRICTS[0]);
  if (dist(player.x, player.y, near.x, near.y) < 430 && S.district !== near.id) {
    S.district = near.id; S.districtT = 3.4; S.districtName = near;
  }

  // Refresh the golden route a few times a second.
  S.routeTimer -= dt;
  const obj = objective();
  const key = `${S.stage}|${Math.round(obj.x)}|${Math.round(obj.y)}`;
  if (S.routeTimer <= 0 || key !== S.routeKey) {
    S.routeTimer = 0.5; S.routeKey = key;
    S.route = routeTo(player.x, player.y, obj.x, obj.y);
  }

  S.cam.x = lerp(S.cam.x, player.x, 1 - Math.pow(0.0015, dt));
  S.cam.y = lerp(S.cam.y, player.y, 1 - Math.pow(0.0015, dt));
}
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
}

// ---------------------------------------------------------------- drawing
function worldToScreen(x, y) {
  const z = zoom();
  return [(x - S.cam.x) * z + W / 2, (y - S.cam.y) * z + H / 2];
}

function drawWorld() {
  const z = zoom();
  const night = nightFactor();
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(z, z);
  ctx.translate(-S.cam.x, -S.cam.y);

  const vx0 = S.cam.x - W / z / 2 - 160, vx1 = S.cam.x + W / z / 2 + 160;
  const vy0 = S.cam.y - H / z / 2 - 220, vy1 = S.cam.y + H / z / 2 + 160;
  ctx.drawImage(terrain, 0, 0);

  // Animated water sparkle on sea, lake and rivers.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 130; i++) {
    const seedI = i * 137.5;
    const x = vx0 + ((seedI * 7919) % Math.max(1, vx1 - vx0));
    const y = vy0 + ((seedI * 104729) % Math.max(1, vy1 - vy0));
    if (!isWater(x, y)) continue;
    const tw = 0.5 + 0.5 * Math.sin(S.time * 2.4 + i * 1.7);
    ellipse(ctx, x, y, 12 + tw * 16, 2.6, `rgba(255,255,255,${0.14 + tw * 0.3})`);
  }
  // Reeds and flowers and rocks (flat ground detail).
  ctx.strokeStyle = '#4e7d46'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  for (const r of world.reeds) {
    if (r.x < vx0 || r.x > vx1 || r.y < vy0 || r.y > vy1) continue;
    const sway = Math.sin(S.time * 1.6 + r.seed) * 3;
    ctx.beginPath();
    ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - 4 + sway, r.y - 17);
    ctx.moveTo(r.x + 6, r.y); ctx.lineTo(r.x + 9 + sway, r.y - 14);
    ctx.stroke();
  }
  for (const f of world.flowers) {
    if (f.x < vx0 || f.x > vx1 || f.y < vy0 || f.y > vy1) continue;
    ctx.fillStyle = f.c;
    ctx.beginPath(); ctx.arc(f.x, f.y, 3.6, 0, 7); ctx.fill();
  }
  for (const r of world.rocks) {
    if (r.x < vx0 || r.x > vx1 || r.y < vy0 || r.y > vy1) continue;
    ellipse(ctx, r.x, r.y, 17 * r.s, 11 * r.s, '#9a958c');
    ellipse(ctx, r.x - 4, r.y - 5 * r.s, 10 * r.s, 6 * r.s, '#b5b0a6');
  }

  // Golden route dots toward the current task.
  if (S.mode === 'play' && S.route.length > 1) {
    ctx.fillStyle = 'rgba(255,190,70,0.9)';
    let acc = (S.time * 90) % 64;
    for (let i = 0; i < S.route.length - 1; i++) {
      const [ax, ay] = S.route[i], [bx, by] = S.route[i + 1];
      const seg = dist(ax, ay, bx, by);
      for (let d = acc; d < seg; d += 64) {
        const x = ax + ((bx - ax) * d) / seg, y = ay + ((by - ay) * d) / seg;
        if (x < vx0 || x > vx1 || y < vy0 || y > vy1) continue;
        const pulse = 5.5 + Math.sin(S.time * 4 - d * 0.02) * 1.6;
        ctx.beginPath(); ctx.arc(x, y, pulse, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,200,0.95)';
        ctx.beginPath(); ctx.arc(x, y, pulse * 0.45, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,190,70,0.9)';
      }
      acc = (acc + seg) % 64;
    }
  }

  // Collectibles: amber shards and glowmoss, bobbing with a halo.
  for (const s of world.shards) {
    if (s.taken || s.x < vx0 || s.x > vx1 || s.y < vy0 || s.y > vy1) continue;
    const bob = Math.sin(S.time * 2.6 + s.x) * 5;
    ellipse(ctx, s.x, s.y + 6, 15, 5, '#1e3a1e2e');
    const grad = ctx.createRadialGradient(s.x, s.y - 16 + bob, 2, s.x, s.y - 16 + bob, 44);
    grad.addColorStop(0, 'rgba(255,202,106,0.55)'); grad.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(s.x, s.y - 16 + bob, 44, 0, 7); ctx.fill();
    ctx.fillStyle = '#f2a93b';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - 34 + bob); ctx.lineTo(s.x + 11, s.y - 16 + bob); ctx.lineTo(s.x, s.y + 2 + bob); ctx.lineTo(s.x - 11, s.y - 16 + bob);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe1a3';
    ctx.beginPath(); ctx.moveTo(s.x, s.y - 34 + bob); ctx.lineTo(s.x + 11, s.y - 16 + bob); ctx.lineTo(s.x, s.y - 16 + bob); ctx.closePath(); ctx.fill();
  }
  for (const m of world.moss) {
    if (m.taken || m.x < vx0 || m.x > vx1 || m.y < vy0 || m.y > vy1) continue;
    const pulse = 0.6 + 0.4 * Math.sin(S.time * 3 + m.x);
    const grad = ctx.createRadialGradient(m.x, m.y - 8, 2, m.x, m.y - 8, 58);
    grad.addColorStop(0, `rgba(140,255,170,${0.5 * pulse})`); grad.addColorStop(1, 'rgba(80,220,140,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(m.x, m.y - 8, 58, 0, 7); ctx.fill();
    for (let i = 0; i < 7; i++) {
      ellipse(ctx, m.x + Math.sin(i * 2.4) * 17, m.y - 4 + Math.cos(i * 1.9) * 8, 11, 7, i % 2 ? '#57b368' : '#7fd48a');
    }
    ctx.fillStyle = '#d8ffd8';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(m.x + Math.sin(i * 3.1 + S.time) * 14, m.y - 14 - (i % 3) * 6, 2.6, 0, 7); ctx.fill(); }
  }

  // Y-sorted scene: trees, houses, stalls, landmarks, people, vehicles.
  const drawables = [];
  for (const t of world.trees) if (t.x > vx0 && t.x < vx1 && t.y > vy0 && t.y < vy1) drawables.push({ y: t.y, fn: () => drawTree(ctx, t, S.time) });
  for (const b of world.buildings) if (b.x > vx0 - 120 && b.x < vx1 + 120 && b.y > vy0 && b.y < vy1 + 120) drawables.push({ y: b.y + b.h / 2, fn: () => drawBuilding(ctx, b, S.time, night) });
  for (const s of world.stalls) if (s.x > vx0 && s.x < vx1 && s.y > vy0 && s.y < vy1) drawables.push({ y: s.y + 30, fn: () => drawStall(ctx, s, S.time) });
  drawables.push({ y: 560, fn: () => drawLighthouse(ctx, S.time, S.litBeacons.has('b-light'), night) });
  drawables.push({ y: 1790, fn: () => drawWindmill(ctx, S.time, S.litBeacons.has('b-mill')) });
  drawables.push({ y: 1660, fn: () => drawBellTower(ctx, S.time, night) });
  drawables.push({ y: 640, fn: () => drawShrine(ctx, S.time, S.litBeacons.has('b-shrine')) });
  for (const b of BEACONS) drawables.push({ y: b.y + 28, fn: () => drawBeaconPost(ctx, b, S.litBeacons.has(b.id), S.time) });
  for (const l of LANTERNS) drawables.push({ y: l.y + 24, fn: () => drawLanternPost(ctx, l, S.litLanterns.has(l.id), S.time) });
  for (const npc of npcs) drawables.push({ y: npc.y + 20, fn: () => drawPerson(ctx, npc, S.time) });
  drawables.push({ y: boat.y + 18, fn: () => drawBoat(ctx, boat, S.time, player.vehicle === 'boat') });
  drawables.push({ y: cart.y + 26, fn: () => drawCart(ctx, cart, S.time, player.vehicle === 'cart') });
  drawables.push({
    y: player.y + (player.vehicle ? 34 : 20),
    fn: () => {
      if (player.vehicle === 'boat') drawPerson(ctx, { ...player, y: player.y - 16, moving: false }, S.time);
      else if (player.vehicle === 'cart') drawPerson(ctx, { ...player, x: player.x - Math.cos(cart.angle) * 26, y: player.y - Math.sin(cart.angle) * 26 - 18, moving: false }, S.time);
      else drawPerson(ctx, player, S.time);
      // The keeper's own lantern, always lit.
      const lx = player.x + 24, ly = player.y - 4 + Math.sin(S.time * 3) * 2;
      const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, 86);
      grad.addColorStop(0, `rgba(255,214,120,${0.28 + night * 0.4})`); grad.addColorStop(1, 'rgba(255,170,70,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(lx, ly, 86, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffca6a'; ellipse(ctx, lx, ly, 8, 10, '#ffca6a');
      ctx.strokeStyle = '#a03d34'; ctx.lineWidth = 2; ctx.stroke();
    },
  });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();

  // Objective beacon of light so the goal reads from anywhere nearby.
  const obj = objective();
  if (S.mode === 'play' && obj.x > vx0 && obj.x < vx1 && obj.y > vy0 && obj.y < vy1) {
    const bob = Math.sin(S.time * 3.2) * 7;
    ctx.fillStyle = 'rgba(255,190,70,0.16)';
    ctx.beginPath(); ctx.moveTo(obj.x - 26, obj.y); ctx.lineTo(obj.x, obj.y - 190); ctx.lineTo(obj.x + 26, obj.y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffbe46';
    ctx.beginPath();
    ctx.moveTo(obj.x, obj.y - 96 + bob); ctx.lineTo(obj.x + 17, obj.y - 70 + bob); ctx.lineTo(obj.x, obj.y - 78 + bob); ctx.lineTo(obj.x - 17, obj.y - 70 + bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff3d0'; ctx.lineWidth = 2.4; ctx.stroke();
  }

  // Speech bubbles and name plates.
  ctx.textAlign = 'center';
  for (const npc of npcs) {
    if (npc.x < vx0 || npc.x > vx1 || npc.y < vy0 || npc.y > vy1) continue;
    const near = dist(npc.x, npc.y, player.x, player.y) < 210;
    if (near || npc.name === 'Keeper Mara' || npc.name === 'Fen the Apothecary') {
      ctx.font = '700 17px system-ui, sans-serif';
      const w = ctx.measureText(npc.name).width + 18;
      ctx.fillStyle = 'rgba(24,32,28,0.72)';
      rr(ctx, npc.x - w / 2, npc.y - 84, w, 24, 12); ctx.fill();
      ctx.fillStyle = '#ffeec4';
      ctx.fillText(npc.name, npc.x, npc.y - 67);
    }
    if (npc.bubbleT > 0 && npc.bubble) {
      ctx.font = '16px system-ui, sans-serif';
      const words = npc.bubble.split(' ');
      const lines = [''];
      for (const word of words) {
        if (ctx.measureText(lines[lines.length - 1] + ' ' + word).width > 210) lines.push(word);
        else lines[lines.length - 1] += (lines[lines.length - 1] ? ' ' : '') + word;
      }
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 24;
      const h = lines.length * 20 + 16;
      const bx = npc.x - w / 2, by = npc.y - 96 - h;
      ctx.fillStyle = 'rgba(255,250,238,0.96)';
      rr(ctx, bx, by, w, h, 12); ctx.fill();
      ctx.beginPath(); ctx.moveTo(npc.x - 8, by + h); ctx.lineTo(npc.x + 8, by + h); ctx.lineTo(npc.x, by + h + 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#33413a';
      lines.forEach((l, i) => ctx.fillText(l, npc.x, by + 24 + i * 20));
    }
  }

  // Gulls over the harbor.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const g of S.gulls) {
    const x = g.cx + Math.cos(g.a) * g.r, y = g.cy + Math.sin(g.a) * g.r * 0.55 - 90;
    if (x < vx0 || x > vx1 || y < vy0 || y > vy1) continue;
    const flap = Math.sin(S.time * 7 + g.a * 9) * 7;
    ctx.beginPath();
    ctx.moveTo(x - 15, y + flap); ctx.quadraticCurveTo(x - 5, y - 5, x, y);
    ctx.quadraticCurveTo(x + 5, y - 5, x + 15, y + flap);
    ctx.stroke();
  }
  // Drifting petals / fireflies / sparks.
  for (const p of S.particles) {
    if (p.x < vx0 || p.x > vx1 || p.y < vy0 || p.y > vy1) continue;
    if (p.kind === 'spark') {
      ctx.fillStyle = p.color || '#ffd97a';
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.6, 0, 7); ctx.fill();
    } else if (p.kind === 'firefly' && night > 0.3) {
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(S.time * 2 + p.ph));
      ctx.fillStyle = `rgba(255,236,150,${tw * night})`;
      ctx.beginPath(); ctx.arc(p.x, p.y - 16 + Math.sin(S.time + p.ph) * 8, 3.2, 0, 7); ctx.fill();
    } else if (p.kind === 'petal') {
      ctx.fillStyle = 'rgba(244,190,205,0.75)';
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(S.time + p.ph);
      ellipse(ctx, 0, 0, 5, 3, 'rgba(244,190,205,0.75)');
      ctx.restore();
    }
  }
  // Soft cloud shadows.
  for (const c of S.clouds) {
    if (c.x < vx0 - 300 || c.x > vx1 + 300 || c.y < vy0 - 200 || c.y > vy1 + 200) continue;
    ellipse(ctx, c.x, c.y, 240 * c.s, 86 * c.s, 'rgba(30,50,40,0.10)');
    ellipse(ctx, c.x + 130 * c.s, c.y + 26 * c.s, 160 * c.s, 60 * c.s, 'rgba(30,50,40,0.08)');
  }
  ctx.restore();

  // Day-cycle tint and vignette.
  if (night > 0.02) {
    ctx.fillStyle = `rgba(18,26,58,${night * 0.42})`;
    ctx.fillRect(0, 0, W, H);
    // Stars fade in at night.
    ctx.fillStyle = `rgba(255,255,255,${night * 0.8})`;
    for (let i = 0; i < 70; i++) {
      const x = ((i * 613) % W), y = ((i * 389) % Math.round(H * 0.5));
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const dusk = clamp(1 - Math.abs(S.dayT - 0.74) / 0.09, 0, 1);
  if (dusk > 0) { ctx.fillStyle = `rgba(255,130,60,${dusk * 0.13})`; ctx.fillRect(0, 0, W, H); }
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,18,16,0.34)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- HUD
function panel(x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = `rgba(22,34,30,${alpha})`;
  rr(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
}
function drawMinimap(cx, cy, r) {
  const sx = (x) => cx - r + (x / WORLD.w) * r * 2;
  const sy = (y) => cy - r + (y / WORLD.h) * r * 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
  ctx.fillStyle = '#7fae56'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.fillStyle = '#2b84a3';
  ctx.beginPath(); ctx.moveTo(cx - r, cy - r);
  for (let y = 0; y <= WORLD.h; y += 160) ctx.lineTo(sx(coastX(y)), sy(y));
  ctx.lineTo(cx - r, cy + r); ctx.closePath(); ctx.fill();
  ellipse(ctx, sx(LAKE.x), sy(LAKE.y), (LAKE.rx / WORLD.w) * r * 2, (LAKE.ry / WORLD.h) * r * 2, '#3793b0');
  ctx.strokeStyle = '#3793b0'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const river of [RIVER_WEST, RIVER_SOUTH]) {
    ctx.beginPath();
    river.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke();
  }
  ctx.strokeStyle = '#e6d3a3'; ctx.lineWidth = 2.6;
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke();
  }
  // Route, districts, objective, player.
  if (S.route.length > 1) {
    ctx.strokeStyle = '#ffbe46'; ctx.lineWidth = 3.4; ctx.setLineDash([7, 6]);
    ctx.beginPath();
    S.route.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.fillStyle = '#fff3d0';
  for (const d of DISTRICTS) { ctx.beginPath(); ctx.arc(sx(d.x), sy(d.y), 3.4, 0, 7); ctx.fill(); }
  const obj = objective();
  const pulse = 6 + Math.sin(S.time * 4) * 2;
  ctx.fillStyle = '#ffbe46';
  ctx.beginPath(); ctx.arc(sx(obj.x), sy(obj.y), pulse, 0, 7); ctx.fill();
  ctx.fillStyle = '#7a4a00'; ctx.font = '700 10px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('★', sx(obj.x), sy(obj.y) + 3.5);
  ctx.save();
  ctx.translate(sx(player.x), sy(player.y));
  ctx.rotate(player.angle + Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2e6e6a'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,214,140,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  ctx.fillStyle = '#ffeec4'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - r - 8);
  ctx.font = '600 12px system-ui'; ctx.fillStyle = 'rgba(255,238,196,0.9)';
  ctx.fillText('M — full map', cx, cy + r + 19);
}

function drawHUD() {
  const obj = objective();
  const dMeters = Math.round(dist(player.x, player.y, obj.x, obj.y) / 9);
  // Objective banner, top-left.
  panel(18, 16, 402, obj.progress ? 96 : 78);
  ctx.textAlign = 'left';
  ctx.font = '26px system-ui'; ctx.fillText(obj.icon, 34, 52);
  ctx.fillStyle = '#ffe9b8'; ctx.font = '800 20px system-ui';
  ctx.fillText(obj.title, 72, 46);
  ctx.fillStyle = '#cfe3d2'; ctx.font = '600 15px system-ui';
  ctx.fillText(`${obj.place} · ${dMeters} m`, 72, 70);
  if (obj.progress) { ctx.fillStyle = '#ffca6a'; ctx.font = '700 15px system-ui'; ctx.fillText(obj.progress, 72, 94); }
  // Bearing arrow toward the objective.
  const bearing = Math.atan2(obj.y - player.y, obj.x - player.x);
  ctx.save(); ctx.translate(382, 48); ctx.rotate(bearing + Math.PI / 2);
  ctx.fillStyle = '#ffbe46';
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill();
  ctx.restore();

  // Compass strip, top-centre.
  const cw = 330, cx = W / 2 - cw / 2;
  panel(cx, 16, cw, 40, 0.66);
  ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
  const dirs = [['N', -Math.PI / 2], ['E', 0], ['S', Math.PI / 2], ['W', Math.PI]];
  for (const [label, ang] of dirs) {
    let rel = ((ang - player.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(rel) < 1.25) {
      ctx.fillStyle = label === 'N' ? '#ff8a7a' : '#ffeec4';
      ctx.fillText(label, W / 2 + rel * 128, 43);
    }
  }
  let relObj = ((bearing - player.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (Math.abs(relObj) < 1.25) {
    ctx.fillStyle = '#ffbe46'; ctx.font = '16px system-ui';
    ctx.fillText('★', W / 2 + relObj * 128, 43);
  }
  ctx.fillStyle = '#ffffff'; ctx.fillRect(W / 2 - 1, 20, 2, 10);

  drawMinimap(W - 112, 118, 86);

  // Hearts, stamina, inventory — bottom-left.
  panel(18, H - 108, 316, 90);
  ctx.textAlign = 'left'; ctx.font = '19px system-ui';
  ctx.fillText('❤️'.repeat(player.hearts) + '🤍'.repeat(5 - player.hearts), 34, H - 72);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(ctx, 34, H - 60, 190, 11, 6); ctx.fill();
  ctx.fillStyle = player.stamina > 0.25 ? '#7fd48a' : '#e8a13a';
  rr(ctx, 34, H - 60, 190 * player.stamina, 11, 6); ctx.fill();
  ctx.fillStyle = '#cfe3d2'; ctx.font = '600 12px system-ui';
  ctx.fillText('stamina', 232, H - 50);
  ctx.font = '700 16px system-ui'; ctx.fillStyle = '#ffeec4';
  ctx.fillText(`🔥 ${flamesLit()}/9    ◆ ${S.shards}/${world.shards.length}    🌿 ${S.moss}${S.oil ? '    🧪 flame-oil' : ''}`, 34, H - 30);

  // Clock + controls hint.
  const hour = Math.floor(((S.dayT * 24) + 2) % 24);
  const label = nightFactor() > 0.55 ? '🌙 night' : S.dayT > 0.68 && S.dayT < 0.82 ? '🌇 dusk' : S.dayT < 0.12 ? '🌅 dawn' : '☀️ day';
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,238,196,0.92)'; ctx.font = '700 15px system-ui';
  ctx.fillText(`${label} · ${String(hour).padStart(2, '0')}:00`, W - 22, H - 52);
  ctx.font = '600 13.5px system-ui'; ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.fillText('WASD move · Shift sprint · E interact · M map · H help · click to walk', W - 22, H - 28);
  if (isMuted()) ctx.fillText('🔇 muted (N)', W - 22, H - 76);

  // Interact prompt.
  const it = S.mode === 'play' && !S.dialogue ? nearestInteract() : null;
  if (it) {
    ctx.font = '700 17px system-ui';
    const label2 = `E — ${it.label}`;
    const w = ctx.measureText(label2).width + 40;
    panel(W / 2 - w / 2, H - 168, w, 44, 0.88);
    ctx.fillStyle = '#ffe9b8'; ctx.textAlign = 'center';
    ctx.fillText(label2, W / 2, H - 140);
  }
  // District discovery.
  if (S.districtT > 0 && S.districtName) {
    const a = clamp(S.districtT / 1.2, 0, 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(255,240,205,${a})`;
    ctx.font = '800 42px Georgia, serif';
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 12;
    ctx.fillText(`${S.districtName.icon} ${S.districtName.name}`, W / 2, 128);
    ctx.font = 'italic 600 18px Georgia, serif';
    ctx.fillText(S.districtName.blurb, W / 2, 156);
    ctx.shadowBlur = 0;
  }
  // Toast.
  if (S.toast) {
    const a = clamp(S.toast.t / 0.8, 0, 1);
    ctx.font = '800 21px system-ui';
    const w = Math.max(ctx.measureText(S.toast.text).width, ctx.measureText(S.toast.sub || '').width) + 52;
    ctx.globalAlpha = a;
    panel(W / 2 - w / 2, H - 262, w, S.toast.sub ? 72 : 50, 0.88);
    ctx.fillStyle = '#ffe9b8'; ctx.textAlign = 'center';
    ctx.fillText(S.toast.text, W / 2, H - 230);
    if (S.toast.sub) { ctx.font = '600 15px system-ui'; ctx.fillStyle = '#cfe3d2'; ctx.fillText(S.toast.sub, W / 2, H - 204); }
    ctx.globalAlpha = 1;
  }
  // Dialogue box.
  if (S.dialogue) {
    const bw = Math.min(860, W - 80), bx = W / 2 - bw / 2, by = H - 196;
    panel(bx, by, bw, 128, 0.92);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffca6a'; ctx.font = '800 19px system-ui';
    ctx.fillText(S.dialogue.name, bx + 28, by + 38);
    ctx.fillStyle = '#f4efe0'; ctx.font = '600 19px system-ui';
    wrapText(S.dialogue.lines[S.dialogue.i], bx + 28, by + 70, bw - 56, 26);
    ctx.fillStyle = '#9fc6b0'; ctx.font = '600 14px system-ui'; ctx.textAlign = 'right';
    ctx.fillText(`E / click ▸  ${S.dialogue.i + 1}/${S.dialogue.lines.length}`, bx + bw - 24, by + 112);
  }
}
function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + ' ' + word).width > maxW && line) { ctx.fillText(line, x, yy); line = word; yy += lh; }
    else line += (line ? ' ' : '') + word;
  }
  if (line) ctx.fillText(line, x, yy);
}

// ---------------------------------------------------------------- full map
function drawMap() {
  const m = 34, mw = W - m * 2, mh = H - m * 2;
  ctx.fillStyle = 'rgba(10,18,16,0.55)'; ctx.fillRect(0, 0, W, H);
  // Parchment.
  const grad = ctx.createLinearGradient(m, m, m + mw, m + mh);
  grad.addColorStop(0, '#f0dfb2'); grad.addColorStop(0.55, '#e9d6a8'); grad.addColorStop(1, '#dfc794');
  ctx.fillStyle = grad; rr(ctx, m, m, mw, mh, 22); ctx.fill();
  ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = 'rgba(138,106,72,0.5)'; ctx.lineWidth = 1.6;
  rr(ctx, m + 12, m + 12, mw - 24, mh - 24, 16); ctx.stroke();

  const mapW = mw - 330, mapH = mh - 130;
  const ox = m + 34, oy = m + 92;
  const sx = (x) => ox + (x / WORLD.w) * mapW;
  const sy = (y) => oy + (y / WORLD.h) * mapH;
  ctx.save();
  rr(ctx, ox, oy, mapW, mapH, 14); ctx.clip();
  ctx.fillStyle = '#9cc76a'; ctx.fillRect(ox, oy, mapW, mapH);
  ellipse(ctx, sx(950), sy(640), 120, 82, '#5d8f4e');
  ellipse(ctx, sx(2650), sy(560), 86, 62, '#a9c46e');
  ctx.fillStyle = '#d9b84a'; rr(ctx, sx(2260), sy(1500), sx(3260) - sx(2260), sy(2400) - sy(1500), 10); ctx.fill();
  ctx.fillStyle = '#3793b0';
  ctx.beginPath(); ctx.moveTo(ox, oy);
  for (let y = 0; y <= WORLD.h; y += 120) ctx.lineTo(sx(coastX(y)), sy(y));
  ctx.lineTo(ox, oy + mapH); ctx.closePath(); ctx.fill();
  ellipse(ctx, sx(LAKE.x), sy(LAKE.y), (LAKE.rx / WORLD.w) * mapW, (LAKE.ry / WORLD.h) * mapH, '#3793b0');
  ellipse(ctx, sx(2120), sy(800), 26, 17, '#8fbc5e');
  ctx.strokeStyle = '#3793b0'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  for (const river of [RIVER_WEST, RIVER_SOUTH]) {
    ctx.beginPath();
    river.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke();
  }
  ctx.strokeStyle = '#f4e7c2'; ctx.lineWidth = 6;
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke();
  }
  // The golden route, dashed and animated.
  if (S.route.length > 1) {
    ctx.strokeStyle = '#e8890c'; ctx.lineWidth = 5; ctx.setLineDash([13, 10]);
    ctx.lineDashOffset = -S.time * 42;
    ctx.beginPath();
    S.route.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke(); ctx.setLineDash([]);
  }
  // Flames: lit ones glow, unlit are hollow.
  for (const b of BEACONS) {
    ctx.font = '19px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(S.litBeacons.has(b.id) ? '🔥' : '○', sx(b.x), sy(b.y) + 6);
  }
  for (const l of LANTERNS) {
    ctx.font = '15px system-ui';
    ctx.fillText(S.litLanterns.has(l.id) ? '🏮' : '·', sx(l.x), sy(l.y) + 5);
  }
  for (const d of DISTRICTS) {
    ctx.font = '24px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(d.icon, sx(d.x), sy(d.y) - 12);
    ctx.font = '800 16.5px Georgia, serif';
    const w = ctx.measureText(d.name).width + 16;
    ctx.fillStyle = 'rgba(255,248,228,0.88)';
    rr(ctx, sx(d.x) - w / 2, sy(d.y) - 4, w, 24, 12); ctx.fill();
    ctx.fillStyle = '#4a3a24';
    ctx.fillText(d.name, sx(d.x), sy(d.y) + 13);
  }
  // Objective star and the keeper.
  const obj = objective();
  const pulse = 15 + Math.sin(S.time * 4) * 3.5;
  ctx.fillStyle = '#ffbe46';
  ctx.beginPath(); ctx.arc(sx(obj.x), sy(obj.y), pulse, 0, 7); ctx.fill();
  ctx.strokeStyle = '#a86a00'; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.fillStyle = '#7a4a00'; ctx.font = '800 17px system-ui';
  ctx.fillText('★', sx(obj.x), sy(obj.y) + 6);
  ctx.save();
  ctx.translate(sx(player.x), sy(player.y));
  ctx.rotate(player.angle + Math.PI / 2);
  ctx.fillStyle = '#c94f43';
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#4a3a24'; ctx.font = '800 14px system-ui';
  ctx.fillText('you', sx(player.x), sy(player.y) + 30);
  ctx.restore();
  ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 2.6;
  rr(ctx, ox, oy, mapW, mapH, 14); ctx.stroke();

  // Title, compass rose, legend and quest card.
  ctx.textAlign = 'left'; ctx.fillStyle = '#4a3a24';
  ctx.font = '800 34px Georgia, serif';
  ctx.fillText('🏮  Lantern Vale', m + 34, m + 56);
  ctx.font = 'italic 600 16px Georgia, serif'; ctx.fillStyle = '#7a5c38';
  ctx.fillText('Six districts, one river, nine flames to relight.', m + 36, m + 80);
  const roseX = m + mw - 66, roseY = m + 62;
  ctx.save(); ctx.translate(roseX, roseY);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i % 2 ? '#c9ad7c' : '#8a6a48';
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(6, 0); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#4a3a24'; ctx.font = '800 17px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('N', roseX, roseY - 38);

  const lx = ox + mapW + 26, lw = mw - mapW - 92;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,248,228,0.75)';
  rr(ctx, lx, oy, lw, 252, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(138,106,72,0.55)'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#4a3a24'; ctx.font = '800 19px Georgia, serif';
  ctx.fillText('Legend', lx + 20, oy + 36);
  ctx.font = '600 15.5px system-ui';
  const legend = [
    ['★', 'your current task'], ['- -', 'golden route'], ['🔥', 'great beacon'],
    ['🏮', 'wayside lantern'], ['⛵', 'skiff & lake'], ['🐴', 'market cart'],
  ];
  legend.forEach(([icon, text], i) => {
    ctx.fillText(icon, lx + 20, oy + 72 + i * 31);
    ctx.fillText(text, lx + 58, oy + 72 + i * 31);
  });
  ctx.fillStyle = 'rgba(46,74,62,0.92)';
  rr(ctx, lx, oy + 270, lw, 218, 16); ctx.fill();
  ctx.fillStyle = '#ffca6a'; ctx.font = '800 15px system-ui';
  ctx.fillText(`TASK ${Math.min(S.stage + 1, QUESTS.length)} / ${QUESTS.length}`, lx + 20, oy + 302);
  ctx.fillStyle = '#ffeec4'; ctx.font = '800 20px system-ui';
  wrapText(`${obj.icon} ${obj.title}`, lx + 20, oy + 334, lw - 40, 25);
  ctx.fillStyle = '#cfe3d2'; ctx.font = '600 15px system-ui';
  wrapText(obj.text, lx + 20, oy + 392, lw - 40, 21);
  if (obj.progress) { ctx.fillStyle = '#ffca6a'; ctx.font = '800 16px system-ui'; ctx.fillText(obj.progress, lx + 20, oy + 478); }
  ctx.fillStyle = '#7a5c38'; ctx.font = '700 15px system-ui';
  ctx.fillText('M / Esc — close map', m + 36, m + mh - 22);
  ctx.textAlign = 'right';
  ctx.fillText(`🔥 ${flamesLit()}/9 flames · ◆ ${S.shards}/${world.shards.length} shards`, m + mw - 36, m + mh - 22);
}

// ---------------------------------------------------------------- screens
let startBtn = null;
function drawTitle() {
  const pw = Math.min(560, W * 0.52);
  const grad = ctx.createLinearGradient(0, 0, pw + 190, 0);
  grad.addColorStop(0, 'rgba(16,30,28,0.93)');
  grad.addColorStop(0.78, 'rgba(16,30,28,0.82)');
  grad.addColorStop(1, 'rgba(16,30,28,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, pw + 190, H);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffca6a'; ctx.font = '700 16px system-ui';
  ctx.fillText('🏮  A N   O P E N - W O R L D   A D V E N T U R E', 46, 86);
  ctx.fillStyle = '#fff6dd'; ctx.font = '800 76px Georgia, serif';
  ctx.fillText('Lantern Vale', 42, 162);
  ctx.fillStyle = '#ffd97a'; ctx.font = 'italic 700 27px Georgia, serif';
  ctx.fillText('Keeper of the Nine Flames', 46, 204);
  ctx.fillStyle = '#e6efdf'; ctx.font = '600 18.5px system-ui';
  wrapText('Last night every flame in the valley went dark. Walk, ride the cart or sail river and lake between six districts, help its people, and relight all nine flames before the festival.',
    46, 248, pw - 90, 27);
  const rows = [
    ['✦', 'Full map & golden route', 'M'],
    ['💬', 'Talk, gather, deliver, light', 'E'],
    ['⛵', 'Sail the skiff · ride the cart', 'E to mount'],
    ['🏃', 'Walk & sprint the whole valley', 'WASD · Shift'],
  ];
  rows.forEach(([icon, text, key], i) => {
    const y = 424 + i * 44;
    ctx.font = '22px system-ui'; ctx.fillText(icon, 46, y);
    ctx.fillStyle = '#f4efe0'; ctx.font = '700 17.5px system-ui';
    ctx.fillText(text, 86, y);
    ctx.fillStyle = '#9fc6b0'; ctx.font = '700 15px system-ui'; ctx.textAlign = 'right';
    ctx.fillText(key, pw - 44, y);
    ctx.textAlign = 'left';
  });
  startBtn = { x: 46, y: 612, w: 300, h: 62 };
  const hover = mouse.x > startBtn.x && mouse.x < startBtn.x + startBtn.w && mouse.y > startBtn.y && mouse.y < startBtn.y + startBtn.h;
  ctx.fillStyle = hover ? '#ffb84d' : '#f2a93b';
  rr(ctx, startBtn.x, startBtn.y, startBtn.w, startBtn.h, 18); ctx.fill();
  ctx.strokeStyle = '#ffe1a3'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#4a2c00'; ctx.font = '800 23px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('▶  Begin the journey', startBtn.x + startBtn.w / 2, startBtn.y + 40);
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(230,239,223,0.75)'; ctx.font = '600 14.5px system-ui';
  ctx.fillText('Enter to start · H for help · sound on first key (N mutes)', 46, 712);
  ctx.fillText('First task: speak with Keeper Mara at Emberwick Harbor ⚓', 46, 740);
}

function drawHelp() {
  ctx.fillStyle = 'rgba(10,18,16,0.62)'; ctx.fillRect(0, 0, W, H);
  const bw = 620, bh = 520, bx = W / 2 - bw / 2, by = H / 2 - bh / 2;
  panel(bx, by, bw, bh, 0.96);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9b8'; ctx.font = '800 30px Georgia, serif';
  ctx.fillText('🏮 Keeper\'s handbook', bx + 38, by + 58);
  const rows = [
    ['WASD / ←↑↓→', 'Walk the valley'],
    ['Shift', 'Sprint (uses stamina)'],
    ['E', 'Talk · gather · light flames · mount / dismount'],
    ['Mouse click', 'Walk to a spot'],
    ['M', 'Full map with the golden route'],
    ['⛵ Skiff', 'Sail sea, river and Lake Mirren from Emberwick dock'],
    ['🐴 Cart', 'Ride fast from Bell Market'],
    ['◆ Amber shards', '24 hidden by shores and paths'],
    ['H / P / N', 'Help · pause · mute'],
  ];
  rows.forEach(([k, v], i) => {
    const y = by + 108 + i * 42;
    ctx.fillStyle = '#ffca6a'; ctx.font = '800 16.5px system-ui';
    ctx.fillText(k, bx + 38, y);
    ctx.fillStyle = '#eef3e4'; ctx.font = '600 16.5px system-ui';
    ctx.fillText(v, bx + 238, y);
  });
  ctx.fillStyle = '#9fc6b0'; ctx.font = '600 15px system-ui';
  ctx.fillText('Follow the gold dots and the ★ — the route always leads to your task.  H / Esc to close.', bx + 38, by + bh - 30);
}

function drawWin() {
  ctx.fillStyle = 'rgba(12,22,20,0.55)'; ctx.fillRect(0, 0, W, H);
  const bw = 680, bh = 440, bx = W / 2 - bw / 2, by = H / 2 - bh / 2;
  panel(bx, by, bw, bh, 0.95);
  ctx.textAlign = 'center';
  ctx.font = '52px system-ui'; ctx.fillText('🎉🏮🔥', W / 2, by + 84);
  ctx.fillStyle = '#fff6dd'; ctx.font = '800 44px Georgia, serif';
  ctx.fillText('The Festival of Lanterns', W / 2, by + 146);
  ctx.fillStyle = '#e6efdf'; ctx.font = '600 18px system-ui';
  wrapTextCenter('Nine flames burn over harbor, market, pinewood, terraces, shrine and lighthouse. Ilsa rings the great bell, and Lantern Vale glows again — because of you, keeper.', by + 188, bw - 110, 26);
  const mins = Math.floor(S.finishedIn / 60), secs = Math.floor(S.finishedIn % 60);
  ctx.fillStyle = '#ffca6a'; ctx.font = '800 20px system-ui';
  ctx.fillText(`🔥 9/9 flames    ◆ ${S.shards}/${world.shards.length} amber shards    ⏱ ${mins}:${String(secs).padStart(2, '0')}`, W / 2, by + 300);
  ctx.fillStyle = '#cfe3d2'; ctx.font = '700 17px system-ui';
  ctx.fillText('Enter — keep exploring the valley      R — play again', W / 2, by + 356);
}
function wrapTextCenter(text, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + ' ' + word).width > maxW && line) { ctx.fillText(line, W / 2, yy); line = word; yy += lh; }
    else line += (line ? ' ' : '') + word;
  }
  if (line) ctx.fillText(line, W / 2, yy);
}

// ---------------------------------------------------------------- input
function startGame() {
  if (S.mode !== 'title') return;
  ensureAudio();
  S.mode = 'play';
  S.startedAt = S.time;
  toast('Speak with Keeper Mara ⚓', 'She waits by the harbor, just ahead. Follow the gold route.');
  statusEl.textContent = 'Lantern Vale started. Speak with Keeper Mara.';
}
window.addEventListener('keydown', (e) => {
  ensureAudio();
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k === ' ' ? 'space' : k);
  if (S.mode === 'title' && (k === 'enter' || k === ' ')) { startGame(); return; }
  if (S.mode === 'win') {
    if (k === 'enter') { S.mode = 'play'; S.stage = QUESTS.length; toast('Free roam 🏮', 'The valley is yours — hunt the remaining amber shards.'); }
    if (k === 'r') location.reload();
    return;
  }
  if (k === 'm') { S.mapOpen = !S.mapOpen; sfx.talk(); }
  else if (k === 'h') S.help = !S.help;
  else if (k === 'p') S.paused = !S.paused;
  else if (k === 'n') toast(toggleMute() ? '🔇 Sound muted' : '🔊 Sound on');
  else if (k === 'escape') { S.mapOpen = false; S.help = false; S.paused = false; }
  else if ((k === 'e' || k === 'f' || k === ' ') && S.mode === 'play' && !S.mapOpen && !S.help) interact();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase() === ' ' ? 'space' : e.key.toLowerCase()));
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', (e) => {
  ensureAudio();
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.down = true;
  if (S.mode === 'title') {
    if (startBtn && mouse.x > startBtn.x && mouse.x < startBtn.x + startBtn.w && mouse.y > startBtn.y && mouse.y < startBtn.y + startBtn.h) startGame();
    return;
  }
  if (S.mapOpen) { S.mapOpen = false; return; }
  if (S.dialogue) { interact(); return; }
  if (S.mode !== 'play') return;
  const z = zoom();
  const wx = S.cam.x + (mouse.x - W / 2) / z;
  const wy = S.cam.y + (mouse.y - H / 2) / z;
  const it = nearestInteract();
  if (it && dist(wx, wy, it.x, it.y) < 90) { interact(); return; }
  if (!blocked(wx, wy, player.vehicle)) {
    player.moveTarget = { x: wx, y: wy };
    burst(wx, wy - 6, '#ffca6a', 6);
  }
});
window.addEventListener('mouseup', () => { mouse.down = false; });

// ---------------------------------------------------------------- shot setups
// Deterministic scenes for screenshots: real game state, posed for the camera.
function applyShot() {
  if (!shot) return;
  const mara = npcs[0], fen = npcs[1];
  if (shot === 'start') {
    S.mode = 'title'; S.dayT = 0.16;
    player.x = 962; player.y = 1936; player.angle = -0.7;
    mara.x = 806; mara.y = 1796; npcs[7].x = 676; npcs[7].y = 2064; mara.bubble = 'Keeper! The flames went dark last night…'; mara.bubbleT = 99;
    S.cam.x = 668; S.cam.y = 1796;
    S.route = routeTo(player.x, player.y, mara.x, mara.y);
  } else if (shot === 'play') {
    S.mode = 'play'; S.stage = 2; S.moss = 3; S.dayT = 0.40;
    player.x = 1642; player.y = 1752; player.angle = -0.9;
    fen.x = 1706; fen.y = 1662; fen.bubble = 'Glowmoss! You found it — bring it here, keeper!'; fen.bubbleT = 99;
    npcs[6].x = 1472; npcs[6].y = 1696; npcs[6].bubble = 'When all nine burn, I ring the festival peal!'; npcs[6].bubbleT = 99;
    npcs[8].x = 1468; npcs[8].y = 1664;
    cart.x = 1786; cart.y = 1816; cart.angle = -0.25;
    S.cam.x = 1646; S.cam.y = 1672;
    S.route = routeTo(player.x, player.y, fen.x, fen.y);
    S.district = 'market';
  } else if (shot === 'map') {
    S.mode = 'play'; S.stage = 3; S.oil = true; S.dayT = 0.46;
    S.litBeacons.add('b-light');
    player.x = 1650; player.y = 1700; player.angle = 0;
    S.cam.x = 1650; S.cam.y = 1650;
    S.mapOpen = true;
    S.route = routeTo(player.x, player.y, 2740, 1680);
  } else if (shot === 'vehicle') {
    S.mode = 'play'; S.stage = 3; S.oil = true; S.dayT = 0.71;
    S.litBeacons.add('b-light');
    player.vehicle = 'boat';
    player.x = 1962; player.y = 884; player.angle = -0.42; player.moving = true; player.walk = 2;
    boat.x = player.x; boat.y = player.y; boat.angle = -0.42; boat.moving = true; boat.wake = true;
    npcs[11].x = 1872; npcs[11].y = 1108; npcs[11].bubble = 'Sail slow through the reeds, keeper!'; npcs[11].bubbleT = 99;
    S.cam.x = 2072; S.cam.y = 806;
    S.route = routeTo(player.x, player.y, 2650, 500);
    S.district = 'lake'; toast('Sailing Lake Mirren ⛵', 'Crossing to Shrine Hill — light the shrine flame.');
  }
  for (const npc of npcs) { npc.wait = 999; npc.tx = npc.x; npc.ty = npc.y; }
}
applyShot();

// ---------------------------------------------------------------- main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!S.paused) update(dt);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawWorld();
  if (S.mapOpen) drawMap();
  else if (S.mode === 'title') {
    drawHUDTitleExtras();
    drawTitle();
  } else {
    drawHUD();
  }
  if (S.help) drawHelp();
  if (S.mode === 'win') drawWin();
  if (S.paused && S.mode === 'play') {
    ctx.fillStyle = 'rgba(10,18,16,0.5)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffeec4'; ctx.font = '800 42px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('⏸ Paused', W / 2, H / 2);
    ctx.font = '600 17px system-ui';
    ctx.fillText('P to resume · M map · H help', W / 2, H / 2 + 40);
  }
  requestAnimationFrame(frame);
}
// On the title screen the minimap and task banner still show, proving the
// world, route and task behind the cover panel.
function drawHUDTitleExtras() {
  drawMinimap(W - 112, 118, 86);
  const obj = objective();
  panel(W / 2 - 210, 16, 420, 64, 0.8);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b8'; ctx.font = '800 18px system-ui';
  ctx.fillText(`${obj.icon} First task: ${obj.title}`, W / 2, 44);
  ctx.fillStyle = '#cfe3d2'; ctx.font = '600 14.5px system-ui';
  ctx.fillText(`${obj.place} · follow the golden route ★`, W / 2, 67);
}
requestAnimationFrame(frame);
