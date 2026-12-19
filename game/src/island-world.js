// The archipelago of Terbang Sakti: islands, runway, lighthouse, volcano,
// town, golden-ring course, fuel stars, balloons and the storm cell.
// Pure data + terrain height queries; drawing lives in terrain-render.js.

import { makeSeededRandom, clamp } from './config.js';

export const RUNWAY = { x: 0, zMin: -270, zMax: 270, halfWidth: 19, elevation: 14 };
export const LIGHTHOUSE = { x: 880, z: -1120, height: 86 };

export const ISLANDS = [
  { name: 'Pulau Utama', x: 0, z: 0, radius: 1020, height: 46, kind: 'home' },
  { name: 'Gunung Api', x: -1580, z: 980, radius: 680, height: 430, kind: 'volcano' },
  { name: 'Pulau Palma', x: 1480, z: 760, radius: 540, height: 96, kind: 'palm' },
  { name: 'Karang Mercusuar', x: 900, z: -1140, radius: 330, height: 40, kind: 'lighthouse' },
  { name: 'Pulau Kecil', x: -980, z: -760, radius: 360, height: 58, kind: 'palm' },
  { name: 'Bukit Timur', x: 620, z: 1560, radius: 470, height: 130, kind: 'hill' },
  { name: 'Atol Selatan', x: -420, z: -1680, radius: 420, height: 26, kind: 'atol' },
];

// Golden ring course: a sweeping loop east over Palma, north past the hill,
// west toward the volcano shoulder, then home. normal = direction of travel.
export const RING_COURSE = [
  { x: 60, y: 150, z: 620, nx: 0.15, nz: 0.99 },
  { x: 620, y: 190, z: 980, nx: 0.85, nz: 0.53 },
  { x: 1240, y: 230, z: 900, nx: 0.94, nz: -0.34 },
  { x: 1520, y: 200, z: 320, nx: 0.24, nz: -0.97 },
  { x: 1080, y: 260, z: -260, nx: -0.75, nz: -0.66 },
  { x: 420, y: 300, z: -620, nx: -0.97, nz: -0.24 },
  { x: -520, y: 270, z: -420, nx: -0.82, nz: 0.57 },
  { x: -760, y: 210, z: 380, nx: 0.55, nz: 0.84 },
].map((ring) => ({ ...ring, passed: false, flash: 0 }));

export const FUEL_STARS = [
  { x: 900, y: 210, z: 1180, taken: false },
  { x: 760, y: 240, z: -520, taken: false },
  { x: -540, y: 205, z: 260, taken: false },
];

export const BALLOONS = [
  { x: 720, y: 255, z: 360, hue: 8, drift: 0.7 },
  { x: 1180, y: 300, z: -80, hue: 205, drift: 1.1 },
  { x: -680, y: 275, z: 920, hue: 130, drift: 0.5 },
];

export const STORM_CELL = { x: 1050, y: 345, z: 1650, radius: 420 };

const rng = makeSeededRandom(20261219);

// Palm / jungle trees scattered on every island (kept off the runway strip).
export const TREES = [];
for (const island of ISLANDS) {
  const count = island.kind === 'volcano' ? 90 : 170;
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * island.radius * 0.88;
    const x = island.x + Math.cos(a) * r;
    const z = island.z + Math.sin(a) * r;
    if (Math.abs(x - RUNWAY.x) < 70 && z > RUNWAY.zMin - 90 && z < RUNWAY.zMax + 90) continue;
    if (Math.hypot(x - 430, z + 60) < 210) continue; // keep the town clearing open
    TREES.push({ x, z, size: 9 + rng() * 13, palm: rng() < 0.45, sway: rng() * 6.28 });
  }
}

// Little harbour town east of the runway: white walls, terracotta roofs.
export const TOWN_BUILDINGS = [];
for (let i = 0; i < 46; i++) {
  const a = rng() * Math.PI * 2;
  const r = Math.sqrt(rng()) * 185;
  TOWN_BUILDINGS.push({
    x: 430 + Math.cos(a) * r,
    z: -60 + Math.sin(a) * r * 0.8,
    w: 22 + rng() * 26,
    h: 16 + rng() * 42,
    roof: ['#c65b39', '#a84a30', '#d97742', '#8c5a3c'][Math.floor(rng() * 4)],
    wall: ['#f7efe0', '#f2e3c8', '#e9f0ee', '#f6dcc0'][Math.floor(rng() * 4)],
  });
}

// Boats bobbing in the harbour and between islands.
export const BOATS = [
  { x: 760, z: -420, heading: 0.6 }, { x: -620, z: 240, heading: 2.4 },
  { x: 1120, z: 240, heading: 1.2 }, { x: 240, z: -980, heading: -0.4 },
  { x: -1080, z: -240, heading: 1.9 },
];

export function terrainHeightAt(x, z) {
  let height = 0;
  for (const island of ISLANDS) {
    const d = Math.hypot(x - island.x, z - island.z) / island.radius;
    if (d >= 1) continue;
    const profile = island.kind === 'volcano'
      ? Math.pow(1 - d, 1.35)
      : Math.pow(Math.cos(d * Math.PI * 0.5), 1.25);
    height = Math.max(height, island.height * profile);
  }
  // Flatten the airfield plateau so the runway sits on honest flat ground.
  const runwayBlend = clamp(1 - Math.max(0, Math.abs(x - RUNWAY.x) - 60) / 190, 0, 1)
    * clamp(1 - Math.max(0, Math.abs(z) - 330) / 220, 0, 1);
  if (runwayBlend > 0) height = height * (1 - runwayBlend) + RUNWAY.elevation * runwayBlend;
  const townBlend = clamp(1 - Math.max(0, Math.hypot(x - 430, z + 60) - 150) / 160, 0, 1);
  if (townBlend > 0) height = height * (1 - townBlend * 0.8) + 16 * townBlend * 0.8;
  return height;
}

export function isOnRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && z >= RUNWAY.zMin && z <= RUNWAY.zMax;
}

export function resetWorldPickups() {
  for (const ring of RING_COURSE) { ring.passed = false; ring.flash = 0; }
  for (const star of FUEL_STARS) star.taken = false;
}
