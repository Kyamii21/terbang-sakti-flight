// Terbang Sakti — Cincin Angin: shared tuning constants and palette.
// One place for every number the flight model, world and HUD agree on.

export const VIEW = { width: 1280, height: 800 };

export const FLIGHT = {
  stallSpeed: 24,        // m/s — below this the wing stops flying
  rotateSpeed: 30,       // m/s — pitch authority lifts the nose off the runway
  cruiseSpeed: 62,       // m/s — comfortable ring-running speed
  maxSpeed: 96,          // m/s — overspeed shake begins past this
  maxPitch: 0.62,        // rad
  maxBank: 1.05,         // rad
  ceiling: 620,          // m
  fuelCapacity: 100,
  fuelBurnPerSecond: 0.29, // at full throttle; a clean run lands with margin
  ringRadius: 46,        // m — generous, readable golden rings
  deliveryRadius: 330,   // m from the lighthouse for a scoring package drop
};

export const PALETTE = {
  seaDeep: '#0b5e7a', seaShallow: '#19a7b8', foam: '#e8fbff',
  sand: '#f2d492', grass: '#57a64b', forest: '#2e7d46', jungle: '#1d5c38',
  rock: '#7a6a5f', peak: '#9b8b7d', runway: '#3c4148', runwayEdge: '#f5f7fa',
  gold: '#ffc93c', goldHot: '#ffe9a3', danger: '#ff5347', ok: '#51e08a',
  ink: '#0d1b26', panel: 'rgba(8,24,36,0.72)', panelLine: 'rgba(140,220,255,0.45)',
  hudText: '#eaf7ff', hudDim: '#9fd3e8', amber: '#ffb02e',
};

// Deterministic seeded random so the archipelago is identical every visit.
export function makeSeededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return function nextRandom() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const headingDegrees = (h) => ((h * 180 / Math.PI) % 360 + 360) % 360;
export const metresToFeet = (m) => Math.round(m * 3.28084);
export const msToKnots = (ms) => Math.round(ms * 1.94384);
