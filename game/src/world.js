// Lantern Vale — world data and geography.
// Everything here is invented for this game: the valley, its six districts,
// the River Sarn, Lake Mirren and the people who live along them. A seeded
// generator scatters trees, houses and collectibles so ?seed= reshuffles the
// small details while the landmarks and roads always stay where the map says.

export const WORLD = { w: 3400, h: 2500 };

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

export function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return dist(px, py, ax + dx * t, ay + dy * t);
}
export function distToPath(px, py, path) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    best = Math.min(best, distToSeg(px, py, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]));
  }
  return best;
}

// --- Water: the western sea, Lake Mirren, and two arms of the River Sarn ---
export const LAKE = { x: 2120, y: 800, rx: 540, ry: 300 };
export const RIVER_WEST = [[1680, 860], [1380, 960], [1080, 1060], [760, 1170], [470, 1240], [300, 1280]];
export const RIVER_SOUTH = [[2380, 1040], [2480, 1360], [2380, 1720], [2160, 2080], [1980, 2520]];
export const coastX = (y) => 400 + Math.sin(y * 0.0016) * 90 + Math.sin(y * 0.004 + 2) * 40;

export function isWater(x, y) {
  if (x < coastX(y)) return true;
  const ex = (x - LAKE.x) / LAKE.rx, ey = (y - LAKE.y) / LAKE.ry;
  if (ex * ex + ey * ey < 1) return true;
  if (distToPath(x, y, RIVER_WEST) < 74) return true;
  if (distToPath(x, y, RIVER_SOUTH) < 66) return true;
  return false;
}
export function nearWater(x, y, pad = 26) {
  return isWater(x, y) || isWater(x + pad, y) || isWater(x - pad, y) || isWater(x, y + pad) || isWater(x, y - pad);
}

// --- Roads (also the route graph the map draws quest routes along) ---
export const ROADS = [
  [[700, 1850], [1050, 1780], [1350, 1720], [1650, 1650], [2050, 1700], [2400, 1760], [2620, 1800]], // harbor -> market -> fields
  [[1650, 1650], [1980, 1420], [2380, 1180], [2560, 900], [2650, 620]],                                  // market -> shrine hill
  [[700, 1850], [720, 1500], [820, 1180], [950, 760], [700, 600], [470, 540]],                            // harbor -> pinehollow -> lighthouse
  [[950, 760], [1150, 1020], [1400, 1400], [1650, 1650]],                                                 // pinehollow -> market (bridge road)
  [[1650, 1650], [1820, 1300], [1900, 1080]],                                                             // market -> lake dock
  [[2620, 1800], [2700, 1400], [2650, 900], [2650, 620]],                                                 // fields -> shrine (east road)
];
export const BRIDGES = [
  { x: 1140, y: 1010, a: 0.72 },  // pinehollow road over the west river
  { x: 2405, y: 1745, a: -0.12 }, // fields road over the south river
  { x: 2410, y: 1210, a: -0.85 }, // shrine road over the south river head
];
export const onBridge = (x, y) => BRIDGES.some((b) => dist(x, y, b.x, b.y) < 105);
export const onRoad = (x, y) => ROADS.some((r) => distToPath(x, y, r) < 46);

// Route graph nodes: district hubs and junctions, joined along the roads.
export const NODES = [
  [700, 1850], [1050, 1780], [1650, 1650], [2400, 1760], [2620, 1800],
  [1980, 1420], [2560, 900], [2650, 620], [720, 1500], [950, 760],
  [470, 540], [1400, 1400], [1900, 1080], [2700, 1400],
];
const EDGES = [[0,1],[1,2],[2,3],[3,4],[2,5],[5,6],[6,7],[0,8],[8,9],[9,10],[9,11],[11,2],[2,12],[4,13],[13,7],[5,12]];
export function routeTo(sx, sy, tx, ty) {
  const nearest = (x, y) => NODES.reduce((b, n, i) => (dist(x, y, n[0], n[1]) < dist(x, y, NODES[b][0], NODES[b][1]) ? i : b), 0);
  const a = nearest(sx, sy), b = nearest(tx, ty);
  const prev = new Array(NODES.length).fill(-1), cost = new Array(NODES.length).fill(Infinity);
  cost[a] = 0;
  const open = [a];
  while (open.length) {
    open.sort((p, q) => cost[p] - cost[q]);
    const cur = open.shift();
    if (cur === b) break;
    for (const [u, v] of EDGES) {
      const nxt = u === cur ? v : v === cur ? u : -1;
      if (nxt < 0) continue;
      const c = cost[cur] + dist(NODES[cur][0], NODES[cur][1], NODES[nxt][0], NODES[nxt][1]);
      if (c < cost[nxt]) { cost[nxt] = c; prev[nxt] = cur; open.push(nxt); }
    }
  }
  const chain = [];
  for (let cur = b; cur !== -1; cur = prev[cur]) chain.unshift(NODES[cur]);
  return [[sx, sy], ...chain, [tx, ty]];
}

// --- Districts and landmarks ---
export const DISTRICTS = [
  { id: 'harbor', name: 'Emberwick Harbor', x: 700, y: 1850, icon: '⚓', blurb: 'Fishing boats, tar and gulls' },
  { id: 'market', name: 'Bell Market', x: 1650, y: 1650, icon: '🔔', blurb: 'Stalls under the great bell tower' },
  { id: 'pine', name: 'Pinehollow', x: 950, y: 700, icon: '🌲', blurb: 'Woodcutters in the deep pinewood' },
  { id: 'fields', name: 'Terraced Fields', x: 2620, y: 1820, icon: '🌾', blurb: 'Gold steps and the old windmill' },
  { id: 'shrine', name: 'Shrine Hill', x: 2650, y: 560, icon: '⛩', blurb: 'Nine flames above the lake' },
  { id: 'light', name: 'Lighthouse Point', x: 470, y: 540, icon: '🗼', blurb: 'The striped tower over the sea' },
  { id: 'lake', name: 'Lake Mirren', x: 2120, y: 800, icon: '⛵', blurb: 'Still water, reed beds, one island' },
];

// The nine flames: three great beacons plus six wayside lanterns to relight.
export const BEACONS = [
  { id: 'b-light', name: 'Lighthouse Flame', x: 470, y: 470 },
  { id: 'b-shrine', name: 'Shrine Flame', x: 2650, y: 500 },
  { id: 'b-mill', name: 'Windmill Flame', x: 2740, y: 1680 },
];
export const LANTERNS = [
  { id: 'l1', name: 'Harbor Lantern', x: 640, y: 1760 },
  { id: 'l2', name: 'Bridge Lantern', x: 1140, y: 940 },
  { id: 'l3', name: 'Market Lantern', x: 1580, y: 1560 },
  { id: 'l4', name: 'Lake Lantern', x: 1900, y: 1030 },
  { id: 'l5', name: 'Fields Lantern', x: 2480, y: 1880 },
  { id: 'l6', name: 'Pine Lantern', x: 900, y: 820 },
];

const HOUSE_SPOTS = {
  harbor: [[600,1720],[800,1740],[580,1960],[820,1980],[700,2050],[520,1850],[900,1860],[760,1620]],
  market: [[1500,1520],[1800,1540],[1480,1800],[1830,1790],[1650,1450],[1400,1660],[1920,1660],[1560,1900],[1760,1920]],
  pine: [[850,620],[1060,640],[880,830],[1080,840],[950,520],[760,730]],
  fields: [[2500,1660],[2820,1900],[2560,1980],[2880,1720],[2400,1920]],
  shrine: [[2520,700],[2800,700],[2650,760]],
};
const ROOFS = ['#b5523c', '#c96f3f', '#8a5a44', '#a03d34', '#cf8a4a', '#7d4a3a'];
const WALLS = ['#f2e3c2', '#e8d5ae', '#f6ecd4', '#e2cfa4', '#efe0bd'];

export function buildWorld(seed) {
  const rng = makeRng(seed);
  const buildings = [];
  for (const [district, spots] of Object.entries(HOUSE_SPOTS)) {
    for (const [x, y] of spots) {
      buildings.push({
        x: x + (rng() - 0.5) * 30, y: y + (rng() - 0.5) * 24,
        w: 92 + rng() * 46, h: 74 + rng() * 34,
        roof: ROOFS[(rng() * ROOFS.length) | 0], wall: WALLS[(rng() * WALLS.length) | 0],
        district, chimney: rng() > 0.4, seed: rng() * 100,
      });
    }
  }
  // Market stalls ring the bell tower plaza.
  const stalls = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    stalls.push({ x: 1650 + Math.cos(a) * 210, y: 1650 + Math.sin(a) * 165, hue: ['#c94f43', '#3f7f8c', '#d9a441', '#6d8f4e', '#8c5aa0'][i % 5], seed: rng() * 9 });
  }

  const trees = [];
  const plant = (x, y, kind) => {
    if (isWater(x, y) || onRoad(x, y) || onBridge(x, y)) return;
    if (buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 26 && Math.abs(b.y - y) < b.h / 2 + 30)) return;
    if (DISTRICTS.some((d) => dist(x, y, d.x, d.y) < 130 && d.id !== 'pine')) return;
    trees.push({ x, y, kind, s: 0.75 + rng() * 0.7, seed: rng() * 100 });
  };
  for (let i = 0; i < 420; i++) { // the pinewood
    const x = 520 + rng() * 1050, y = 120 + rng() * 950;
    if (dist(x, y, 950, 700) < 620) plant(x, y, 'pine');
  }
  for (let i = 0; i < 260; i++) plant(420 + rng() * 2900, 90 + rng() * 2320, rng() > 0.45 ? 'oak' : 'pine');
  for (let i = 0; i < 60; i++) plant(2280 + rng() * 900, 1500 + rng() * 800, 'blossom');
  for (let i = 0; i < 17; i++) { // lake island grove
    const a = rng() * Math.PI * 2, r = 26 + rng() * 78;
    trees.push({ x: 2120 + Math.cos(a) * r, y: 790 + Math.sin(a) * r * 0.7, kind: 'blossom', s: 0.8 + rng() * 0.5, seed: rng() * 9 });
  }

  const rocks = [], flowers = [], reeds = [];
  for (let i = 0; i < 130; i++) {
    const x = 380 + rng() * 2950, y = 80 + rng() * 2340;
    if (!isWater(x, y) && !onRoad(x, y)) rocks.push({ x, y, s: 0.5 + rng(), seed: rng() * 9 });
  }
  for (let i = 0; i < 900; i++) {
    const x = 420 + rng() * 2900, y = 80 + rng() * 2340;
    if (!isWater(x, y)) flowers.push({ x, y, c: ['#e8e3f2', '#f2c14e', '#e58bb1', '#ffffff'][(rng() * 4) | 0] });
  }
  for (let i = 0; i < 220; i++) {
    const a = rng() * Math.PI * 2;
    const x = LAKE.x + Math.cos(a) * LAKE.rx * (0.97 + rng() * 0.05);
    const y = LAKE.y + Math.sin(a) * LAKE.ry * (0.97 + rng() * 0.05);
    reeds.push({ x, y, seed: rng() * 9 });
  }

  // Amber shards: the valley's collectible, tucked along shores and paths.
  const shards = [];
  const shardSpots = [[470,700],[620,1500],[950,420],[1250,850],[1650,1300],[1900,1150],[2120,790],[2450,700],
    [2900,500],[2950,1100],[2750,2050],[2300,2150],[1750,2050],[1200,2050],[700,2250],[500,1050],
    [1500,500],[2050,350],[1050,1350],[2850,1550],[330,1750],[1980,1500],[850,950],[2600,1000]];
  shardSpots.forEach(([x, y], i) => shards.push({ id: 's' + i, x, y, taken: false }));

  // Glowmoss for the quest chain, deep in Pinehollow.
  const moss = [[820, 520], [1080, 560], [920, 900], [760, 660], [1120, 780]]
    .map(([x, y], i) => ({ id: 'm' + i, x, y, taken: false }));

  return { buildings, stalls, trees, rocks, flowers, reeds, shards, moss };
}

export const NPC_DEFS = [
  { name: 'Keeper Mara', role: 'Harbor keeper', x: 660, y: 1810, home: [660, 1810], coat: '#31556e', hat: '#d9a441', lines: ['The nine flames went dark in one night, keeper.', 'Bring me light again, and Emberwick will sing.'] },
  { name: 'Fen the Apothecary', role: 'Bell Market', x: 1720, y: 1580, home: [1720, 1580], coat: '#5d7a3a', hat: '#e8dcc0', lines: ['Glowmoss from Pinehollow, that is the cure.', 'Mind the river crossing — use the old bridge.'] },
  { name: 'Old Tam', role: 'Ferryman', x: 560, y: 1900, home: [560, 1900], coat: '#7a4a2e', hat: '#4a3a2a', lines: ['My skiff is yours. Sail the lake, mind the reeds.', 'The island blossom tree hides an amber shard.'] },
  { name: 'Sister Wren', role: 'Shrine keeper', x: 2600, y: 600, home: [2600, 600], coat: '#8c4a5e', hat: '#f2e3c2', lines: ['Climb gently. The hill remembers every footstep.', 'Light the shrine flame and the lake will mirror it.'] },
  { name: 'Bram', role: 'Woodcutter', x: 980, y: 730, home: [980, 730], coat: '#6e3b2a', hat: '#31556e', lines: ['Glowmoss glows greenest where pines crowd close.', 'Wolves? No. Only owls with opinions.'] },
  { name: 'Pell', role: 'Miller', x: 2680, y: 1740, home: [2680, 1740], coat: '#a06a2c', hat: '#e8dcc0', lines: ['The windmill flame guides the harvest carts home.', 'Terraces took my grandfather forty summers.'] },
  { name: 'Ilsa', role: 'Bell ringer', x: 1620, y: 1600, home: [1620, 1600], coat: '#4a5e8c', hat: '#c94f43', lines: ['I ring for market, for weddings, for lost sheep.', 'When all nine burn, I ring the festival peal!'] },
  { name: 'Dockhand Rue', role: 'Emberwick', x: 760, y: 1920, home: [760, 1920], coat: '#3f7f8c', hat: '#d9a441', lines: ['Gulls stole my lunch. Again. Every day.', 'Cart by the market runs faster than my legs.'] },
  { name: 'Mina', role: 'Stall keeper', x: 1560, y: 1700, home: [1560, 1700], coat: '#c94f43', hat: '#f2e3c2', lines: ['Lantern oil! Honey! Maps drawn from memory!', 'Press M, traveller — the valley fits on one page.'] },
  { name: 'Young Tob', role: 'Fields runner', x: 2540, y: 1860, home: [2540, 1860], coat: '#6d8f4e', hat: '#a03d34', lines: ['Race you to the windmill! No? Suit yourself.', 'Amber shards hide by shores and old paths.'] },
  { name: 'Captain Sef', role: 'Lighthouse Point', x: 520, y: 620, home: [520, 620], coat: '#2e3a4a', hat: '#e8dcc0', lines: ['Ships steer by our flame. Keep it tall and bright.', 'Sunset from the point beats any tavern song.'] },
  { name: 'Nia', role: 'Lake fisher', x: 1880, y: 1120, home: [1880, 1120], coat: '#8c5aa0', hat: '#3f7f8c', lines: ['Lake Mirren keeps secrets and one good island.', 'Sail slow through the reeds, the fish are shy.'] },
];

// The quest chain: one visible task at a time, always with a map route.
export const QUESTS = [
  { id: 'mara', title: 'Speak with Keeper Mara', place: 'Emberwick Harbor', x: 660, y: 1810, icon: '💬',
    text: 'The nine flames of Lantern Vale have gone dark. Keeper Mara waits by the harbor.' },
  { id: 'moss', title: 'Gather 3 glowmoss', place: 'Pinehollow forest', x: 920, y: 700, icon: '🌿', need: 3,
    text: 'Fen needs glowmoss to brew flame-oil. It grows deep in the pinewood, north-west.' },
  { id: 'fen', title: 'Deliver the glowmoss to Fen', place: 'Bell Market', x: 1720, y: 1580, icon: '🧪',
    text: 'Carry the glowmoss south-east to Fen the Apothecary under the bell tower.' },
  { id: 'beacons', title: 'Light the 3 great beacons', place: 'Lighthouse · Shrine · Windmill', x: 2650, y: 500, icon: '🔥', need: 3,
    text: 'With flame-oil in hand, relight the Lighthouse, Shrine Hill and Windmill beacons.' },
  { id: 'lanterns', title: 'Light the 6 wayside lanterns', place: 'Roads of the valley', x: 1580, y: 1560, icon: '🏮', need: 6,
    text: 'Six roadside lanterns remain. Follow the golden route on your map (M).' },
  { id: 'festival', title: 'Return to Keeper Mara', place: 'Emberwick Harbor', x: 660, y: 1810, icon: '🎉',
    text: 'All nine flames burn. Return to Mara and ring in the Festival of Lanterns!' },
];
