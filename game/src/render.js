// Lantern Vale rendering: the static valley (grass, sea, river, roads, fields,
// plazas, docks, bridges) is painted once onto an offscreen canvas; everything
// that moves or glows — trees, houses, people, boats, flames, fireflies — is
// drawn per frame in y order so the keeper can walk behind a roof or a pine.

import { WORLD, LAKE, RIVER_WEST, RIVER_SOUTH, ROADS, BRIDGES, coastX, makeRng, clamp, isWater } from './world.js';

export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
export function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}
function strokePath(ctx, path, width, color) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

export function makeTerrain(seed) {
  const c = document.createElement('canvas');
  c.width = WORLD.w; c.height = WORLD.h;
  const g = c.getContext('2d');
  const rng = makeRng(seed * 7 + 13);

  // Meadow base with soft patchwork.
  const base = g.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  base.addColorStop(0, '#7fae56'); base.addColorStop(0.5, '#8fbc5e'); base.addColorStop(1, '#a8bf5f');
  g.fillStyle = base; g.fillRect(0, 0, WORLD.w, WORLD.h);
  const patchCols = ['#86b45c', '#79a84f', '#97c168', '#a9c46a', '#7cab54'];
  for (let i = 0; i < 700; i++) {
    ellipse(g, rng() * WORLD.w, rng() * WORLD.h, 40 + rng() * 150, 26 + rng() * 80,
      patchCols[(rng() * patchCols.length) | 0] + '55');
  }
  // Pinewood floor and Shrine Hill rise.
  ellipse(g, 950, 640, 640, 500, '#4e7d46aa');
  ellipse(g, 950, 640, 470, 360, '#45703f88');
  for (let i = 0; i < 6; i++) ellipse(g, 2650, 560, 430 - i * 62, 330 - i * 48, i % 2 ? '#8fb45e' : '#7fa855');
  ellipse(g, 2650, 560, 120, 92, '#a9c46e');

  // Terraced fields: stepped gold and green bands south-east.
  const fieldCols = ['#d9b84a', '#b5c25e', '#e3c65e', '#93b957', '#cdb254', '#a8bf5f'];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 4; col++) {
      const x = 2260 + col * 265 + (row % 2) * 40, y = 1500 + row * 128;
      if (x > 3260) continue;
      g.fillStyle = fieldCols[(row + col) % fieldCols.length];
      rr(g, x, y, 248, 112, 16); g.fill();
      g.strokeStyle = '#00000018'; g.lineWidth = 3; g.stroke();
      g.strokeStyle = '#00000014'; g.lineWidth = 4;
      for (let r2 = 14; r2 < 112; r2 += 16) { g.beginPath(); g.moveTo(x + 10, y + r2); g.lineTo(x + 238, y + r2); g.stroke(); }
    }
  }

  // Sea, with a sandy shore following the coastline curve.
  const sea = g.createLinearGradient(0, 0, 520, 0);
  sea.addColorStop(0, '#1d5f7a'); sea.addColorStop(0.75, '#2b84a3'); sea.addColorStop(1, '#57b3c4');
  g.fillStyle = sea;
  g.beginPath(); g.moveTo(0, 0);
  for (let y = 0; y <= WORLD.h; y += 40) g.lineTo(coastX(y), y);
  g.lineTo(0, WORLD.h); g.closePath(); g.fill();
  g.strokeStyle = '#e9d9a8'; g.lineWidth = 46; g.lineCap = 'round';
  g.beginPath();
  for (let y = 0; y <= WORLD.h; y += 40) { const x = coastX(y) + 14; y ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  g.strokeStyle = '#ffffff88'; g.lineWidth = 5;
  g.beginPath();
  for (let y = 0; y <= WORLD.h; y += 40) { const x = coastX(y) - 8; y ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();

  // Lake Mirren and the two river arms, with pale banks.
  const waterGrad = g.createRadialGradient(LAKE.x, LAKE.y, 60, LAKE.x, LAKE.y, LAKE.rx);
  waterGrad.addColorStop(0, '#63c0cf'); waterGrad.addColorStop(0.8, '#3793b0'); waterGrad.addColorStop(1, '#2b7d9c');
  ellipse(g, LAKE.x, LAKE.y, LAKE.rx + 26, LAKE.ry + 22, '#e9d9a8');
  ellipse(g, LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, waterGrad);
  for (const river of [RIVER_WEST, RIVER_SOUTH]) {
    strokePath(g, river, 168, '#e9d9a8');
    strokePath(g, river, 146, '#3793b0');
    strokePath(g, river, 92, '#4aa8c0');
  }
  // Blossom island in the lake.
  ellipse(g, 2120, 800, 150, 104, '#e9d9a8');
  ellipse(g, 2120, 794, 132, 90, '#8fbc5e');
  ellipse(g, 2120, 786, 92, 60, '#9cc76a');

  // Roads: pale dirt with a darker worn edge and centre dashes.
  for (const road of ROADS) {
    strokePath(g, road, 62, '#c9ad7c');
    strokePath(g, road, 50, '#dec493');
    g.setLineDash([4, 26]);
    strokePath(g, road, 7, '#c3a26e');
    g.setLineDash([]);
  }
  // Town plazas.
  for (const [x, y, r] of [[700, 1850, 210], [1650, 1650, 250], [950, 720, 170], [2620, 1820, 170], [2650, 610, 150]]) {
    ellipse(g, x, y, r, r * 0.78, '#e2cd9c');
    ellipse(g, x, y, r * 0.82, r * 0.63, '#e9d6a8');
    g.strokeStyle = '#c9ad7c88'; g.lineWidth = 4;
    g.beginPath(); g.ellipse(x, y, r * 0.55, r * 0.42, 0, 0, Math.PI * 2); g.stroke();
  }
  // Harbor dock planks reaching into the sea, lake dock, shrine steps.
  g.fillStyle = '#8a6a48';
  rr(g, 330, 1866, 300, 34, 6); g.fill();
  rr(g, 330, 1966, 240, 30, 6); g.fill();
  rr(g, 1852, 1010, 34, 130, 6); g.fill();
  g.strokeStyle = '#6e5438'; g.lineWidth = 3;
  for (let x = 344; x < 626; x += 26) { g.beginPath(); g.moveTo(x, 1866); g.lineTo(x, 1900); g.stroke(); }
  for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#cfc4ae' : '#bfb298'; rr(g, 2586, 640 + i * 26, 128, 22, 5); g.fill(); }
  // Bridges: arched plank decks over the rivers.
  for (const b of BRIDGES) {
    g.save(); g.translate(b.x, b.y); g.rotate(b.a);
    g.fillStyle = '#9a7a52'; rr(g, -118, -34, 236, 68, 10); g.fill();
    g.strokeStyle = '#755a3a'; g.lineWidth = 4;
    for (let x = -104; x <= 104; x += 26) { g.beginPath(); g.moveTo(x, -34); g.lineTo(x, 34); g.stroke(); }
    g.fillStyle = '#6e5438'; rr(g, -118, -42, 236, 10, 5); g.fill(); rr(g, -118, 32, 236, 10, 5); g.fill();
    g.restore();
  }
  // Scattered grass tufts for texture.
  g.strokeStyle = '#5d8f4288'; g.lineWidth = 3; g.lineCap = 'round';
  for (let i = 0; i < 1600; i++) {
    const x = 420 + rng() * 2920, y = 60 + rng() * 2380;
    if (isWater(x, y)) continue;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y - 11); g.moveTo(x + 5, y); g.lineTo(x + 8, y - 12); g.stroke();
  }
  return c;
}

export function drawTree(ctx, t, time) {
  const sway = Math.sin(time * 0.9 + t.seed) * 2.2;
  ellipse(ctx, t.x + 14, t.y + 8, 34 * t.s, 12 * t.s, '#1e3a1e33');
  ctx.fillStyle = '#6e4a2e';
  rr(ctx, t.x - 5 * t.s, t.y - 26 * t.s, 10 * t.s, 30 * t.s, 4); ctx.fill();
  if (t.kind === 'pine') {
    const greens = ['#2e5d3a', '#386e44', '#428050'];
    for (let i = 0; i < 3; i++) {
      const w = (56 - i * 13) * t.s, top = t.y - (52 + i * 34) * t.s;
      ctx.fillStyle = greens[i];
      ctx.beginPath();
      ctx.moveTo(t.x - w / 2 + sway * i * 0.4, top + 52 * t.s);
      ctx.lineTo(t.x + sway * (i + 1) * 0.4, top);
      ctx.lineTo(t.x + w / 2 + sway * i * 0.4, top + 52 * t.s);
      ctx.closePath(); ctx.fill();
    }
  } else {
    const cols = t.kind === 'blossom' ? ['#e8a7bf', '#f0bccd', '#e58bb1'] : ['#4e7d3a', '#5d8f42', '#6da34e'];
    ellipse(ctx, t.x + sway, t.y - 52 * t.s, 38 * t.s, 32 * t.s, cols[0]);
    ellipse(ctx, t.x - 24 * t.s + sway, t.y - 38 * t.s, 26 * t.s, 22 * t.s, cols[1]);
    ellipse(ctx, t.x + 25 * t.s + sway, t.y - 40 * t.s, 27 * t.s, 23 * t.s, cols[2]);
    ellipse(ctx, t.x - 8 * t.s + sway, t.y - 62 * t.s, 20 * t.s, 15 * t.s, '#ffffff33');
    if (t.kind === 'oak') { ctx.fillStyle = '#d94f43'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(t.x + Math.sin(t.seed + i * 2.4) * 28 * t.s, t.y - (38 + (i % 3) * 13) * t.s, 4, 0, 7); ctx.fill(); } }
  }
}

export function drawBuilding(ctx, b, time, night) {
  const { x, y, w, h } = b;
  ellipse(ctx, x + 16, y + h / 2 + 8, w * 0.62, 16, '#1e3a1e2e');
  ctx.fillStyle = b.wall;
  rr(ctx, x - w / 2, y - h / 2, w, h, 6); ctx.fill();
  ctx.strokeStyle = '#00000022'; ctx.lineWidth = 3; ctx.stroke();
  // Timber framing.
  ctx.strokeStyle = '#8a6a4833'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x + w / 2, y); ctx.stroke();
  // Roof: two slabs meeting at a ridge, with a soft highlight.
  ctx.fillStyle = b.roof;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 14, y - h / 2 + 6); ctx.lineTo(x, y - h / 2 - 44); ctx.lineTo(x + w / 2 + 14, y - h / 2 + 6);
  ctx.lineTo(x + w / 2 + 8, y - h / 2 + 26); ctx.lineTo(x - w / 2 - 8, y - h / 2 + 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff2e';
  ctx.beginPath();
  ctx.moveTo(x, y - h / 2 - 44); ctx.lineTo(x + w / 2 + 14, y - h / 2 + 6); ctx.lineTo(x + w / 2 + 8, y - h / 2 + 26); ctx.lineTo(x, y - h / 2 - 18);
  ctx.closePath(); ctx.fill();
  if (b.chimney) {
    ctx.fillStyle = '#9a8a7a'; rr(ctx, x + w * 0.24, y - h / 2 - 40, 16, 30, 3); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const p = ((time * 0.24 + b.seed + i / 3) % 1);
      ellipse(ctx, x + w * 0.24 + 8 + p * 22, y - h / 2 - 48 - p * 44, 7 + p * 13, 5 + p * 9, `rgba(255,255,255,${0.34 * (1 - p)})`);
    }
  }
  // Door and windows; windows glow as night falls.
  ctx.fillStyle = '#6e4a2e'; rr(ctx, x - 11, y + h / 2 - 38, 22, 38, 9); ctx.fill();
  ctx.fillStyle = '#d9a441'; ctx.beginPath(); ctx.arc(x + 6, y + h / 2 - 19, 2.6, 0, 7); ctx.fill();
  for (const dx of [-w * 0.3, w * 0.3]) {
    ctx.fillStyle = night > 0.25 ? '#ffd97a' : '#9fc6d4';
    rr(ctx, x + dx - 10, y - 8, 20, 24, 4); ctx.fill();
    ctx.strokeStyle = '#6e4a2e'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + dx, y - 8); ctx.lineTo(x + dx, y + 16); ctx.stroke();
  }
  // Flower box under one window.
  ctx.fillStyle = '#7a4a2e'; rr(ctx, x - w * 0.3 - 13, y + 18, 26, 8, 3); ctx.fill();
  ctx.fillStyle = '#e58bb1';
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(x - w * 0.3 - 8 + i * 6, y + 17, 3.4, 0, 7); ctx.fill(); }
}

export function drawStall(ctx, s, time) {
  ellipse(ctx, s.x + 10, s.y + 30, 52, 13, '#1e3a1e2e');
  ctx.fillStyle = '#8a6a48'; rr(ctx, s.x - 42, s.y - 6, 84, 36, 5); ctx.fill();
  const goods = ['#e8a13a', '#c94f43', '#6d8f4e', '#f2d06b', '#8c5aa0'];
  for (let i = 0; i < 6; i++) { ctx.fillStyle = goods[(i + (s.seed | 0)) % 5]; ctx.beginPath(); ctx.arc(s.x - 32 + i * 13, s.y + 4 + Math.sin(time * 2 + i) * 0.6, 6, 0, 7); ctx.fill(); }
  ctx.strokeStyle = '#6e4a2e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(s.x - 44, s.y + 28); ctx.lineTo(s.x - 44, s.y - 34); ctx.moveTo(s.x + 44, s.y + 28); ctx.lineTo(s.x + 44, s.y - 34); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#f6ecd4' : s.hue;
    ctx.beginPath();
    ctx.moveTo(s.x - 54 + i * 18, s.y - 34); ctx.lineTo(s.x - 36 + i * 18, s.y - 34);
    ctx.lineTo(s.x - 30 + i * 18, s.y - 58); ctx.lineTo(s.x - 48 + i * 18, s.y - 58);
    ctx.closePath(); ctx.fill();
  }
}

// Big landmarks, drawn in y order with everything else.
export function drawLighthouse(ctx, time, lit, night) {
  const x = 470, y = 540;
  ellipse(ctx, x + 20, y + 16, 74, 18, '#1e3a1e33');
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? '#c94f43' : '#f6ecd4';
    const wTop = 34 - i * 3.4, wBot = 38 - i * 3.4, top = y - 34 - i * 44;
    ctx.beginPath();
    ctx.moveTo(x - wBot, top + 44); ctx.lineTo(x - wTop, top); ctx.lineTo(x + wTop, top); ctx.lineTo(x + wBot, top + 44);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#2e3a4a'; rr(ctx, x - 26, y - 282, 52, 16, 5); ctx.fill();
  ctx.fillStyle = lit ? '#ffe9a3' : '#5a6a7a'; rr(ctx, x - 17, y - 266, 34, 30, 4); ctx.fill();
  ctx.fillStyle = '#a03d34';
  ctx.beginPath(); ctx.moveTo(x - 30, y - 282); ctx.lineTo(x, y - 322); ctx.lineTo(x + 30, y - 282); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6e4a2e'; rr(ctx, x - 11, y - 40, 22, 40, 9); ctx.fill();
  if (lit) {
    const a = Math.sin(time * 0.35) * 0.7 + 2.6;
    const grad = ctx.createRadialGradient(x, y - 251, 6, x, y - 251, 420);
    grad.addColorStop(0, `rgba(255,233,163,${0.34 + night * 0.3})`); grad.addColorStop(1, 'rgba(255,233,163,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(x, y - 251);
    ctx.arc(x, y - 251, 420, a - 0.16, a + 0.16); ctx.closePath(); ctx.fill();
    ellipse(ctx, x, y - 251, 26, 20, 'rgba(255,233,163,0.5)');
  }
}

export function drawWindmill(ctx, time, lit) {
  const x = 2740, y = 1760;
  ellipse(ctx, x + 18, y + 14, 66, 16, '#1e3a1e2e');
  ctx.fillStyle = '#e8d5ae';
  ctx.beginPath(); ctx.moveTo(x - 46, y + 10); ctx.lineTo(x - 30, y - 150); ctx.lineTo(x + 30, y - 150); ctx.lineTo(x + 46, y + 10); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#0000001c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#8a5a44';
  ctx.beginPath(); ctx.moveTo(x - 40, y - 148); ctx.lineTo(x, y - 196); ctx.lineTo(x + 40, y - 148); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6e4a2e'; rr(ctx, x - 12, y - 34, 24, 44, 10); ctx.fill();
  ctx.fillStyle = lit ? '#ffd97a' : '#9fc6d4'; rr(ctx, x - 10, y - 112, 20, 24, 4); ctx.fill();
  ctx.save(); ctx.translate(x, y - 168); ctx.rotate(time * 0.45);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#f6ecd4'; rr(ctx, -7, -118, 26, 104, 6); ctx.fill();
    ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#6e4a2e'; ctx.beginPath(); ctx.arc(x, y - 168, 11, 0, 7); ctx.fill();
}

export function drawBellTower(ctx, time, night) {
  const x = 1650, y = 1560;
  ellipse(ctx, x + 18, y + 96, 72, 17, '#1e3a1e2e');
  ctx.fillStyle = '#d8c9a8'; rr(ctx, x - 42, y - 130, 84, 226, 8); ctx.fill();
  ctx.strokeStyle = '#0000001c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#c9b48c'; rr(ctx, x - 42, y - 30, 84, 12, 4); ctx.fill(); rr(ctx, x - 42, y + 40, 84, 12, 4); ctx.fill();
  ctx.fillStyle = '#31556e';
  ctx.beginPath(); ctx.moveTo(x - 58, y - 128); ctx.lineTo(x, y - 206); ctx.lineTo(x + 58, y - 128); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9a441'; ctx.beginPath(); ctx.arc(x, y - 212, 8, 0, 7); ctx.fill();
  // Arched bell opening with the great bell swaying.
  ctx.fillStyle = '#2e2a24'; rr(ctx, x - 24, y - 122, 48, 66, 22); ctx.fill();
  ctx.save(); ctx.translate(x, y - 118); ctx.rotate(Math.sin(time * 0.8) * 0.07);
  ctx.fillStyle = '#d9a441';
  ctx.beginPath(); ctx.moveTo(-7, 0); ctx.quadraticCurveTo(-20, 26, -22, 44); ctx.lineTo(22, 44); ctx.quadraticCurveTo(20, 26, 7, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8762a'; rr(ctx, -24, 42, 48, 8, 4); ctx.fill();
  ctx.restore();
  ctx.fillStyle = night > 0.25 ? '#ffd97a' : '#9fc6d4'; rr(ctx, x - 11, y - 6, 22, 30, 10); ctx.fill();
  ctx.fillStyle = '#6e4a2e'; rr(ctx, x - 14, y + 52, 28, 44, 12); ctx.fill();
}

export function drawShrine(ctx, time, lit) {
  const x = 2650, y = 560;
  ellipse(ctx, x + 16, y + 62, 96, 18, '#1e3a1e2e');
  // Stone platform and vermilion gate.
  ctx.fillStyle = '#cfc4ae'; rr(ctx, x - 92, y + 34, 184, 30, 8); ctx.fill();
  ctx.fillStyle = '#b5523c';
  rr(ctx, x - 74, y - 96, 17, 142, 6); ctx.fill();
  rr(ctx, x + 57, y - 96, 17, 142, 6); ctx.fill();
  ctx.fillStyle = '#a03d34';
  rr(ctx, x - 104, y - 128, 208, 20, 8); ctx.fill();
  rr(ctx, x - 84, y - 88, 168, 14, 6); ctx.fill();
  ctx.fillStyle = '#d9a441'; rr(ctx, x - 8, y - 112, 16, 26, 4); ctx.fill();
  // Little shrine house behind the gate.
  ctx.fillStyle = '#f2e3c2'; rr(ctx, x - 46, y - 34, 92, 72, 6); ctx.fill();
  ctx.fillStyle = '#31556e';
  ctx.beginPath(); ctx.moveTo(x - 60, y - 32); ctx.lineTo(x, y - 78); ctx.lineTo(x + 60, y - 32); ctx.closePath(); ctx.fill();
  ctx.fillStyle = lit ? '#ffd97a' : '#4a3a2a'; rr(ctx, x - 15, y - 12, 30, 50, 6); ctx.fill();
  // Stone lanterns flanking the steps.
  for (const dx of [-118, 118]) {
    ctx.fillStyle = '#b8ac94'; rr(ctx, x + dx - 7, y + 6, 14, 44, 4); ctx.fill();
    ctx.fillStyle = lit ? '#ffe9a3' : '#8a7f6a'; rr(ctx, x + dx - 13, y - 16, 26, 24, 5); ctx.fill();
    ctx.fillStyle = '#9a8a72'; rr(ctx, x + dx - 17, y - 24, 34, 10, 4); ctx.fill();
  }
}

export function drawFlame(ctx, x, y, time, scale = 1) {
  const flick = 1 + Math.sin(time * 11 + x) * 0.12 + Math.sin(time * 23 + y) * 0.07;
  const grad = ctx.createRadialGradient(x, y, 2, x, y, 90 * scale);
  grad.addColorStop(0, 'rgba(255,214,120,0.55)'); grad.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y, 90 * scale, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff9a3c';
  ctx.beginPath();
  ctx.moveTo(x - 11 * scale, y + 8 * scale);
  ctx.quadraticCurveTo(x - 13 * scale, y - 16 * scale * flick, x, y - 34 * scale * flick);
  ctx.quadraticCurveTo(x + 13 * scale, y - 16 * scale * flick, x + 11 * scale, y + 8 * scale);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath();
  ctx.moveTo(x - 6 * scale, y + 7 * scale);
  ctx.quadraticCurveTo(x - 6 * scale, y - 8 * scale * flick, x, y - 20 * scale * flick);
  ctx.quadraticCurveTo(x + 6 * scale, y - 8 * scale * flick, x + 6 * scale, y + 7 * scale);
  ctx.closePath(); ctx.fill();
}

export function drawBeaconPost(ctx, b, lit, time) {
  ellipse(ctx, b.x + 8, b.y + 26, 30, 9, '#1e3a1e2e');
  ctx.fillStyle = '#6e4a2e'; rr(ctx, b.x - 5, b.y - 6, 10, 36, 4); ctx.fill();
  ctx.fillStyle = '#4a3a2a';
  ctx.beginPath(); ctx.moveTo(b.x - 24, b.y - 4); ctx.lineTo(b.x + 24, b.y - 4); ctx.lineTo(b.x + 14, b.y - 24); ctx.lineTo(b.x - 14, b.y - 24); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2e2a24'; ellipse(ctx, b.x, b.y - 22, 17, 6, '#2e2a24');
  if (lit) drawFlame(ctx, b.x, b.y - 26, time, 1.15);
  else { ctx.fillStyle = '#5a5148'; ellipse(ctx, b.x, b.y - 24, 12, 5, '#5a5148'); }
}

export function drawLanternPost(ctx, l, lit, time) {
  ellipse(ctx, l.x + 6, l.y + 22, 22, 7, '#1e3a1e2e');
  ctx.fillStyle = '#4a3a2a'; rr(ctx, l.x - 4, l.y - 34, 8, 58, 3); ctx.fill();
  rr(ctx, l.x - 4, l.y - 44, 30, 7, 3); ctx.fill();
  const hx = l.x + 22, hy = l.y - 22;
  ctx.strokeStyle = '#4a3a2a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(hx, l.y - 38); ctx.lineTo(hx, hy - 14); ctx.stroke();
  if (lit) {
    const grad = ctx.createRadialGradient(hx, hy, 2, hx, hy, 74);
    grad.addColorStop(0, 'rgba(255,214,120,0.5)'); grad.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(hx, hy, 74, 0, 7); ctx.fill();
  }
  ctx.fillStyle = lit ? '#ffca6a' : '#cfc4ae';
  ellipse(ctx, hx, hy, 14, 17, ctx.fillStyle);
  ctx.strokeStyle = '#a03d34'; ctx.lineWidth = 2.4;
  for (const dy of [-9, 0, 9]) { ctx.beginPath(); ctx.ellipse(hx, hy + dy, 13 - Math.abs(dy) * 0.5, 4.5, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#a03d34'; rr(ctx, hx - 7, hy - 20, 14, 6, 2); ctx.fill(); rr(ctx, hx - 7, hy + 15, 14, 6, 2); ctx.fill();
}

// A little person: coat, head, hat, swinging arms and legs while walking.
export function drawPerson(ctx, p, time) {
  const bob = p.moving ? Math.abs(Math.sin(p.walk)) * 3.4 : Math.sin(time * 1.6 + p.seed) * 0.8;
  const swing = p.moving ? Math.sin(p.walk) * 7 : 0;
  ellipse(ctx, p.x + 4, p.y + 20, 17, 6, '#1e3a1e38');
  ctx.strokeStyle = '#3a3230'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x - 5, p.y + 8 - bob); ctx.lineTo(p.x - 5 + swing * 0.7, p.y + 20);
  ctx.moveTo(p.x + 5, p.y + 8 - bob); ctx.lineTo(p.x + 5 - swing * 0.7, p.y + 20);
  ctx.stroke();
  ctx.fillStyle = p.coat;
  rr(ctx, p.x - 12, p.y - 20 - bob, 24, 32, 9); ctx.fill();
  ctx.fillStyle = '#ffffff2a'; rr(ctx, p.x - 12, p.y - 20 - bob, 9, 32, 8); ctx.fill();
  ctx.fillStyle = p.belt || '#6e4a2e'; rr(ctx, p.x - 12, p.y - 2 - bob, 24, 6, 3); ctx.fill();
  ctx.strokeStyle = p.coat; ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(p.x - 12, p.y - 14 - bob); ctx.lineTo(p.x - 17, p.y + 2 - bob - swing * 0.8);
  ctx.moveTo(p.x + 12, p.y - 14 - bob); ctx.lineTo(p.x + 17, p.y + 2 - bob + swing * 0.8);
  ctx.stroke();
  ctx.fillStyle = p.skin || '#e8b98a';
  ctx.beginPath(); ctx.arc(p.x, p.y - 30 - bob, 10.5, 0, 7); ctx.fill();
  // Hair / hat and a friendly face toward the viewer.
  if (p.hat) {
    ctx.fillStyle = p.hat;
    ellipse(ctx, p.x, p.y - 38 - bob, 15, 5.5, p.hat);
    rr(ctx, p.x - 9, p.y - 48 - bob, 18, 12, 6); ctx.fill();
  } else {
    ctx.fillStyle = p.hair || '#4a3220';
    ctx.beginPath(); ctx.arc(p.x, p.y - 33 - bob, 10.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  }
  ctx.fillStyle = '#2e2a24';
  ctx.beginPath(); ctx.arc(p.x - 3.6, p.y - 29 - bob, 1.5, 0, 7); ctx.arc(p.x + 3.6, p.y - 29 - bob, 1.5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2e2a24'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(p.x, p.y - 25.5 - bob, 3.4, 0.25, Math.PI - 0.25); ctx.stroke();
  if (p.scarf) { ctx.fillStyle = p.scarf; rr(ctx, p.x - 10, p.y - 22 - bob, 20, 7, 3.5); ctx.fill(); }
}

export function drawBoat(ctx, boat, time, occupied) {
  const { x, y, angle } = boat;
  const bob = Math.sin(time * 1.7 + x * 0.01) * 2.4;
  ctx.save(); ctx.translate(x, y + bob); ctx.rotate(angle); ctx.scale(1.32, 1.32);
  ellipse(ctx, 0, 16, 58, 15, 'rgba(20,60,80,0.35)');
  ctx.fillStyle = '#7a4a2e';
  ctx.beginPath();
  ctx.moveTo(-56, -8); ctx.quadraticCurveTo(0, 26, 58, -8); ctx.quadraticCurveTo(34, -20, 0, -20); ctx.quadraticCurveTo(-34, -20, -56, -8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#9a6a42';
  ctx.beginPath();
  ctx.moveTo(-46, -10); ctx.quadraticCurveTo(0, 14, 48, -10); ctx.quadraticCurveTo(28, -18, 0, -18); ctx.quadraticCurveTo(-28, -18, -46, -10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9a26e'; rr(ctx, -30, -13, 60, 7, 3); ctx.fill(); rr(ctx, -18, 0, 36, 6, 3); ctx.fill();
  // Mast, striped sail and a bow lantern.
  ctx.strokeStyle = '#5d3d24'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(2, -12); ctx.lineTo(2, -112); ctx.stroke();
  const billow = Math.sin(time * 2.2) * 5;
  ctx.fillStyle = '#f6ecd4';
  ctx.beginPath(); ctx.moveTo(5, -110); ctx.quadraticCurveTo(56 + billow, -64, 6, -20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c94f43';
  ctx.beginPath(); ctx.moveTo(5, -88); ctx.quadraticCurveTo(40 + billow * 0.7, -62, 6, -36); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffca6a'; ctx.beginPath(); ctx.arc(52, -14, 6, 0, 7); ctx.fill();
  ctx.strokeStyle = '#a03d34'; ctx.lineWidth = 2; ctx.stroke();
  if (occupied) { /* keeper drawn by caller, seated amidships */ }
  ctx.restore();
  if (boat.wake) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 3;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.ellipse(x - Math.cos(angle) * i * 34, y - Math.sin(angle) * i * 34 + 8, 16 + i * 13, 6 + i * 4, angle, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

export function drawCart(ctx, cart, time, occupied) {
  const { x, y, angle } = cart;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ellipse(ctx, 0, 24, 62, 15, '#1e3a1e30');
  // Pony.
  const trot = cart.moving ? Math.sin(time * 11) * 5 : 0;
  ctx.strokeStyle = '#5d4630'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(38, 6); ctx.lineTo(38 + trot, 24); ctx.moveTo(52, 6); ctx.lineTo(52 - trot, 24);
  ctx.moveTo(66, 6); ctx.lineTo(66 - trot, 24); ctx.moveTo(78, 6); ctx.lineTo(78 + trot, 24);
  ctx.stroke();
  ctx.fillStyle = '#8a6a4e'; ellipse(ctx, 58, -4, 30, 16, '#8a6a4e');
  ctx.fillStyle = '#7a5c40';
  ctx.beginPath(); ctx.moveTo(80, -14); ctx.lineTo(102, -26); ctx.lineTo(108, -12); ctx.lineTo(88, 2); ctx.closePath(); ctx.fill();
  ellipse(ctx, 102, -20, 13, 9, '#8a6a4e');
  ctx.fillStyle = '#4a3420';
  ctx.beginPath(); ctx.moveTo(88, -26); ctx.lineTo(78, -8); ctx.lineTo(90, -6); ctx.closePath(); ctx.fill(); // mane
  ctx.beginPath(); ctx.moveTo(30, -12); ctx.quadraticCurveTo(18, 4, 24, 20); ctx.lineTo(34, 6); ctx.closePath(); ctx.fill(); // tail
  ctx.fillStyle = '#2e2a24'; ctx.beginPath(); ctx.arc(104, -22, 2, 0, 7); ctx.fill();
  ctx.fillStyle = '#c94f43'; rr(ctx, 44, -22, 26, 12, 5); ctx.fill(); // saddle blanket
  // Shafts and cart bed with lanterns and crates.
  ctx.strokeStyle = '#6e4a2e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(34, -8); ctx.lineTo(-6, -12); ctx.moveTo(34, 8); ctx.lineTo(-6, 12); ctx.stroke();
  ctx.fillStyle = '#9a6a42'; rr(ctx, -58, -26, 62, 52, 7); ctx.fill();
  ctx.strokeStyle = '#6e4a2e'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#c9a26e'; rr(ctx, -52, -20, 24, 18, 4); ctx.fill(); rr(ctx, -24, -2, 22, 18, 4); ctx.fill();
  ctx.fillStyle = '#e8a13a'; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-46 + i * 7, -14, 4.4, 0, 7); ctx.fill(); }
  for (const wy of [-30, 30]) {
    ctx.save(); ctx.translate(-28, wy); ctx.rotate(cart.wheel || 0);
    ctx.strokeStyle = '#5d3d24'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, 17, 0, 7); ctx.stroke();
    ctx.lineWidth = 3.4;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(-Math.cos(a) * 16, -Math.sin(a) * 16); ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16); ctx.stroke(); }
    ctx.restore();
  }
  for (const ly of [-30, 24]) { ctx.fillStyle = '#ffca6a'; ctx.beginPath(); ctx.arc(-56, ly, 6.5, 0, 7); ctx.fill(); ctx.strokeStyle = '#a03d34'; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.restore();
}

export { clamp };
