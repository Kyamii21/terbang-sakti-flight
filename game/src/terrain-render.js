// Chase-camera pseudo-3D renderer: sky, sea, layered islands, runway,
// harbour town, lighthouse, volcano, trees, boats, golden rings, fuel
// stars, balloons, birds and the storm cell — all hand-drawn Canvas 2D.
// World polygons are clipped against the camera near plane so flying low
// over an island never flips geometry behind the viewer.

import { VIEW, PALETTE, clamp, lerp, makeSeededRandom } from './config.js';
import {
  ISLANDS, RUNWAY, LIGHTHOUSE, RING_COURSE, FUEL_STARS, BALLOONS,
  STORM_CELL, TREES, TOWN_BUILDINGS, BOATS, terrainHeightAt,
} from './island-world.js';

const W = VIEW.width, H = VIEW.height;
const FOCAL = H * 1.02;
const HORIZON_Y = H * 0.405;

// dayPhase: 0 = midday, 1 = sunset, 2 = dusk. Keyframed sky/sea colours.
const SKY_KEYS = [
  { top: '#2e7fd6', mid: '#79c4ec', low: '#dff4fb', sea: '#12809e', seaFar: '#7fd0dd', sun: '#fff3c4' },
  { top: '#47479b', mid: '#e8703a', low: '#ffd9a0', sea: '#275d7d', seaFar: '#e8a06a', sun: '#ffdf8a' },
  { top: '#101c3f', mid: '#33477e', low: '#c96f4a', sea: '#123a52', seaFar: '#7a5a6e', sun: '#ffb37a' },
];

function hexLerp(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], t))).join(',')})`;
}
function skyAt(phase) {
  const i = clamp(Math.floor(phase), 0, 1);
  const t = clamp(phase - i, 0, 1);
  const out = {};
  for (const key of Object.keys(SKY_KEYS[0])) out[key] = hexLerp(SKY_KEYS[i][key], SKY_KEYS[i + 1][key], t);
  return out;
}

export function makeChaseCamera(plane) {
  const back = 58, up = 17;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  return {
    x: plane.x - fx * back, y: plane.y + up, z: plane.z - fz * back,
    fx, fz, rx: fz, rz: -fx, heading: plane.heading,
  };
}

function toCamera(cam, x, y, z) {
  const dx = x - cam.x, dz = z - cam.z;
  return { right: dx * cam.rx + dz * cam.rz, up: y - cam.y, fwd: dx * cam.fx + dz * cam.fz };
}
function projectCam(c) {
  const scale = FOCAL / Math.max(c.fwd, 1);
  return { x: W / 2 + c.right * scale, y: HORIZON_Y - c.up * scale, scale, fwd: c.fwd };
}
export function projectPoint(cam, x, y, z) {
  const c = toCamera(cam, x, y, z);
  return { ...projectCam(c), behind: c.fwd < 6 };
}

// Sutherland–Hodgman clip of a camera-space polygon against fwd >= near.
function clipNear(points, near = 14) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const cur = points[i], prev = points[(i + points.length - 1) % points.length];
    const curIn = cur.fwd >= near, prevIn = prev.fwd >= near;
    if (curIn !== prevIn) {
      const t = (near - prev.fwd) / (cur.fwd - prev.fwd);
      out.push({
        right: lerp(prev.right, cur.right, t),
        up: lerp(prev.up, cur.up, t),
        fwd: near,
      });
    }
    if (curIn) out.push(cur);
  }
  return out;
}

function fillWorldPolygon(ctx, cam, points, fillStyle) {
  const clipped = clipNear(points.map((p) => toCamera(cam, p.x, p.y, p.z)));
  if (clipped.length < 3) return false;
  ctx.beginPath();
  clipped.forEach((c, i) => {
    const s = projectCam(c);
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  return true;
}

const cloudRng = makeSeededRandom(777);
const CLOUDS = Array.from({ length: 42 }, () => ({
  x: (cloudRng() - 0.5) * 6400, y: 430 + cloudRng() * 260,
  z: (cloudRng() - 0.5) * 6400, size: 130 + cloudRng() * 230,
}));
const BIRDS = Array.from({ length: 9 }, (_, i) => ({
  angle: i * 0.7, radius: 260 + (i % 3) * 90, height: 210 + (i % 4) * 26, speed: 0.05 + (i % 3) * 0.012,
}));

export function drawWorld(ctx, state) {
  const { plane, time, dayPhase, mission } = state;
  const cam = makeChaseCamera(plane);
  const sky = skyAt(dayPhase);
  drawSkyAndSea(ctx, cam, sky, dayPhase, time);
  drawClouds(ctx, cam, dayPhase, time);

  // Islands far → near, each as stacked contour rings (beach→peak).
  const islands = [...ISLANDS].sort((a, b) =>
    Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  for (const island of islands) drawIsland(ctx, cam, island, dayPhase, time);

  drawRunway(ctx, cam, dayPhase, time, state.weather);
  drawTown(ctx, cam, dayPhase);
  drawLighthouse(ctx, cam, dayPhase, time, mission);
  drawBoats(ctx, cam, time);
  drawTrees(ctx, cam, time);
  drawStormCell(ctx, cam, time, state.weather);
  drawBalloons(ctx, cam, time);
  drawBirds(ctx, cam, time);
  drawFuelStars(ctx, cam, time);
  drawGoldenRings(ctx, cam, time, mission);
  if (mission.packageFalling) drawFallingPackage(ctx, cam, mission.packageFalling);
  if (state.weather.lightning > 0) {
    ctx.fillStyle = `rgba(230,240,255,${state.weather.lightning * 2.4})`;
    ctx.fillRect(0, 0, W, H);
  }
  return cam;
}

function drawSkyAndSea(ctx, cam, sky, dayPhase, time) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y + 30);
  skyGrad.addColorStop(0, sky.top);
  skyGrad.addColorStop(0.62, sky.mid);
  skyGrad.addColorStop(1, sky.low);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, HORIZON_Y + 2);

  // Sun sits in the west; it slides across the sky as the pilot turns.
  const sunAzimuth = -1.9; // west-northwest
  const rel = Math.atan2(Math.sin(sunAzimuth - cam.heading), Math.cos(sunAzimuth - cam.heading));
  if (Math.abs(rel) < 1.25) {
    const sx = W / 2 + Math.tan(rel) * FOCAL;
    const sy = HORIZON_Y - lerp(250, 26, clamp(dayPhase, 0, 1.6) / 1.6);
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
    glow.addColorStop(0, sky.sun);
    glow.addColorStop(0.25, 'rgba(255,220,150,0.55)');
    glow.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 200, sy - 200, 400, 400);
    ctx.beginPath(); ctx.arc(sx, sy, 30, 0, 6.29);
    ctx.fillStyle = sky.sun; ctx.fill();
  }
  // Early stars at dusk.
  if (dayPhase > 1.15) {
    ctx.fillStyle = `rgba(255,255,255,${(dayPhase - 1.15) * 0.8})`;
    const starRng = makeSeededRandom(42);
    for (let i = 0; i < 90; i++) {
      ctx.fillRect(starRng() * W, starRng() * HORIZON_Y * 0.8, 2, 2);
    }
  }

  const seaGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, H);
  seaGrad.addColorStop(0, sky.seaFar);
  seaGrad.addColorStop(0.18, sky.sea);
  seaGrad.addColorStop(1, dayPhase > 1 ? '#0a2c42' : PALETTE.seaDeep);
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, HORIZON_Y, W, H - HORIZON_Y);

  // Sun glitter + wave sparkle: deterministic dashes that drift with time.
  ctx.strokeStyle = dayPhase > 0.6 ? 'rgba(255,190,120,0.5)' : 'rgba(220,250,255,0.45)';
  ctx.lineWidth = 2;
  const sparkle = makeSeededRandom(1234);
  for (let i = 0; i < 130; i++) {
    const gx = sparkle() * W;
    const gy = HORIZON_Y + 8 + Math.pow(sparkle(), 1.7) * (H - HORIZON_Y - 16);
    const len = 6 + (gy - HORIZON_Y) * 0.09;
    const drift = Math.sin(time * 1.4 + i * 1.7) * 5;
    ctx.beginPath(); ctx.moveTo(gx + drift, gy); ctx.lineTo(gx + drift + len, gy); ctx.stroke();
  }
}

function drawClouds(ctx, cam, dayPhase, time) {
  for (const cloud of CLOUDS) {
    const x = cloud.x + Math.sin(time * 0.01 + cloud.z) * 40;
    const p = projectPoint(cam, x, cloud.y, cloud.z);
    if (p.behind || p.fwd > 5200 || p.x < -320 || p.x > W + 320) continue;
    const w = cloud.size * p.scale;
    if (w < 14) continue;
    const shade = dayPhase > 1 ? 'rgba(70,80,120,0.75)' : dayPhase > 0.4 ? 'rgba(255,205,170,0.88)' : 'rgba(255,255,255,0.92)';
    ctx.fillStyle = shade;
    for (const [ox, oy, r] of [[0, 0, 0.5], [-0.42, 0.1, 0.36], [0.44, 0.08, 0.38], [0.1, -0.22, 0.34]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.4, r * w, r * w * 0.42, 0, 0, 6.29);
      ctx.fill();
    }
  }
}

const ISLAND_LAYERS = [
  { t: 1.04, colour: '#bfeef2' },  // shallow reef halo
  { t: 1.0, colour: PALETTE.sand },
  { t: 0.87, colour: PALETTE.grass },
  { t: 0.64, colour: PALETTE.forest },
  { t: 0.4, colour: PALETTE.jungle },
  { t: 0.2, colour: PALETTE.rock },
  { t: 0.09, colour: PALETTE.peak },
];

function drawIsland(ctx, cam, island, dayPhase, time) {
  const dist = Math.hypot(island.x - cam.x, island.z - cam.z);
  if (dist > 5600) return;
  const duskTint = clamp(dayPhase, 0, 2) / 2;
  for (const layer of ISLAND_LAYERS) {
    if (island.kind === 'atol' && layer.t < 0.6) continue;
    const points = [];
    const segments = 44;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      // Wobbly coastline so islands read as land, not coins.
      const wobble = 1 + Math.sin(a * 3 + island.x * 0.01) * 0.07 + Math.sin(a * 5 + island.z * 0.013) * 0.045;
      const x = island.x + Math.cos(a) * island.radius * layer.t * wobble;
      const z = island.z + Math.sin(a) * island.radius * layer.t * wobble;
      const y = layer.t > 1 ? 0.6 : Math.max(1.5, terrainHeightAt(x, z));
      points.push({ x, y, z });
    }
    let colour = layer.colour;
    if (island.kind === 'volcano' && layer.t <= 0.2) colour = '#5d4a42';
    if (duskTint > 0.05) colour = hexLerp(colour.startsWith('#') ? colour : '#888888', '#2c3550', duskTint * 0.52);
    fillWorldPolygon(ctx, cam, points, colour);
  }
  if (island.kind === 'volcano') drawVolcanoSmoke(ctx, cam, island, time);
}

function drawVolcanoSmoke(ctx, cam, island, time) {
  const top = projectPoint(cam, island.x, island.height + 6, island.z);
  if (top.behind) return;
  ctx.beginPath(); ctx.ellipse(top.x, top.y, 26 * top.scale, 8 * top.scale, 0, 0, 6.29);
  ctx.fillStyle = '#ff7a33'; ctx.fill();
  for (let i = 0; i < 7; i++) {
    const rise = ((time * 14 + i * 34) % 240);
    const p = projectPoint(cam, island.x + rise * 0.35, island.height + 16 + rise, island.z);
    if (p.behind) continue;
    const r = (16 + rise * 0.22) * p.scale;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(r, 2), 0, 6.29);
    ctx.fillStyle = `rgba(240,240,245,${0.5 - rise / 560})`;
    ctx.fill();
  }
}

function drawRunway(ctx, cam, dayPhase, time, weather) {
  const { x, zMin, zMax, halfWidth, elevation } = RUNWAY;
  const y = elevation + 0.6;
  // Apron + strip.
  fillWorldPolygon(ctx, cam, [
    { x: x - halfWidth - 26, y: y - 0.4, z: zMin - 30 }, { x: x + halfWidth + 26, y: y - 0.4, z: zMin - 30 },
    { x: x + halfWidth + 26, y: y - 0.4, z: zMax + 30 }, { x: x - halfWidth - 26, y: y - 0.4, z: zMax + 30 },
  ], '#8a8f7a');
  fillWorldPolygon(ctx, cam, [
    { x: x - halfWidth, y, z: zMin }, { x: x + halfWidth, y, z: zMin },
    { x: x + halfWidth, y, z: zMax }, { x: x - halfWidth, y, z: zMax },
  ], PALETTE.runway);
  // Edge lines, threshold bars, centreline dashes.
  const strip = (x0, x1, z0, z1, colour) => fillWorldPolygon(ctx, cam, [
    { x: x0, y: y + 0.25, z: z0 }, { x: x1, y: y + 0.25, z: z0 },
    { x: x1, y: y + 0.25, z: z1 }, { x: x0, y: y + 0.25, z: z1 },
  ], colour);
  strip(x - halfWidth + 1, x - halfWidth + 2.6, zMin, zMax, '#ffffff');
  strip(x + halfWidth - 2.6, x + halfWidth - 1, zMin, zMax, '#ffffff');
  for (let z = zMin + 26; z < zMax - 20; z += 46) strip(x - 1.1, x + 1.1, z, z + 24, '#ffffff');
  for (const zEnd of [zMin + 8, zMax - 34]) {
    for (let i = -3; i <= 3; i++) if (i !== 0) strip(x + i * 4.6 - 1.4, x + i * 4.6 + 1.4, zEnd, zEnd + 26, '#ffffff');
  }
  // Runway edge lights (glow at dusk) + PAPI-style approach lights.
  for (let z = zMin; z <= zMax; z += 54) {
    for (const side of [-1, 1]) {
      const p = projectPoint(cam, x + side * (halfWidth + 3), y + 1.4, z);
      if (p.behind || p.fwd > 2600) continue;
      const r = clamp(1.7 * p.scale, 1, 5);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.29);
      ctx.fillStyle = dayPhase > 0.5 ? '#ffd98a' : '#eaf6ff'; ctx.fill();
      if (dayPhase > 0.5) {
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, 6.29);
        ctx.fillStyle = 'rgba(255,205,110,0.22)'; ctx.fill();
      }
    }
  }
  // Hangar + windsock beside the threshold.
  drawBoxBuilding(ctx, cam, x - 92, zMin + 70, 58, 26, '#b9c4cc', '#7d4a35', dayPhase);
  const sockBase = projectPoint(cam, x + 52, y, zMin + 60);
  const sockTop = projectPoint(cam, x + 52, y + 17, zMin + 60);
  if (!sockBase.behind && sockBase.fwd < 2200) {
    ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = Math.max(1.5, 1.1 * sockBase.scale);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const wx = Math.sin(weather.direction), wz = Math.cos(weather.direction);
    const sockEnd = projectPoint(cam, x + 52 + wx * 15, y + 15.4, zMin + 60 + wz * 15);
    ctx.strokeStyle = '#ff7a33'; ctx.lineWidth = Math.max(2.5, 2.6 * sockBase.scale);
    ctx.beginPath(); ctx.moveTo(sockTop.x, sockTop.y); ctx.lineTo(sockEnd.x, sockEnd.y); ctx.stroke();
  }
  void time;
}

// A building as a camera-facing quad with roof cap and lit windows.
function drawBoxBuilding(ctx, cam, x, z, width, height, wall, roof, dayPhase) {
  const ground = terrainHeightAt(x, z);
  const base = projectPoint(cam, x, ground, z);
  if (base.behind || base.fwd > 3400) return;
  const top = projectPoint(cam, x, ground + height, z);
  const halfW = Math.max(width * 0.5 * base.scale, 1.2);
  ctx.fillStyle = wall;
  ctx.fillRect(base.x - halfW, top.y, halfW * 2, base.y - top.y);
  ctx.beginPath();
  ctx.moveTo(base.x - halfW * 1.14, top.y);
  ctx.lineTo(base.x, top.y - halfW * 0.52);
  ctx.lineTo(base.x + halfW * 1.14, top.y);
  ctx.closePath();
  ctx.fillStyle = roof; ctx.fill();
  if (base.fwd < 1900 && halfW > 5) {
    ctx.fillStyle = dayPhase > 0.45 ? '#ffd98a' : 'rgba(40,70,90,0.75)';
    const cols = Math.max(2, Math.floor(halfW / 7));
    const rows = Math.max(1, Math.floor((base.y - top.y) / 13));
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      ctx.fillRect(base.x - halfW + 4 + c * (halfW * 2 - 8) / cols,
        top.y + 5 + r * 13, 3.4, 4.6);
    }
  }
}

function drawTown(ctx, cam, dayPhase) {
  const sorted = [...TOWN_BUILDINGS].sort((a, b) =>
    Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  for (const b of sorted) drawBoxBuilding(ctx, cam, b.x, b.z, b.w, b.h, b.wall, b.roof, dayPhase);
}

function drawLighthouse(ctx, cam, dayPhase, time, mission) {
  const ground = terrainHeightAt(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const base = projectPoint(cam, LIGHTHOUSE.x, ground, LIGHTHOUSE.z);
  if (base.behind || base.fwd > 4200) return;
  const topY = ground + LIGHTHOUSE.height;
  const top = projectPoint(cam, LIGHTHOUSE.x, topY, LIGHTHOUSE.z);
  const halfBase = Math.max(11 * base.scale, 1.6);
  const halfTop = Math.max(6.5 * base.scale, 1.1);
  // Red/white bands.
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const y0 = lerp(base.y, top.y, t0), y1 = lerp(base.y, top.y, t1);
    const w0 = lerp(halfBase, halfTop, t0), w1 = lerp(halfBase, halfTop, t1);
    ctx.beginPath();
    ctx.moveTo(base.x - w0, y0); ctx.lineTo(base.x + w0, y0);
    ctx.lineTo(base.x + w1, y1); ctx.lineTo(base.x - w1, y1);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? '#e33f36' : '#f7f3ea';
    ctx.fill();
  }
  // Lamp room + rotating beam (strong at sunset/dusk).
  ctx.fillStyle = '#22303c';
  ctx.fillRect(top.x - halfTop * 1.25, top.y - halfTop * 1.5, halfTop * 2.5, halfTop * 1.6);
  ctx.beginPath(); ctx.arc(top.x, top.y - halfTop * 0.7, Math.max(halfTop * 0.62, 2), 0, 6.29);
  ctx.fillStyle = '#ffe9a3'; ctx.fill();
  const beamAlpha = 0.1 + clamp(dayPhase, 0, 1.6) * 0.22;
  const beamAngle = time * 0.55;
  for (const dir of [beamAngle, beamAngle + Math.PI]) {
    const end = projectPoint(cam,
      LIGHTHOUSE.x + Math.sin(dir) * 620, topY - 8, LIGHTHOUSE.z + Math.cos(dir) * 620);
    if (end.behind) continue;
    const grad = ctx.createLinearGradient(top.x, top.y, end.x, end.y);
    grad.addColorStop(0, `rgba(255,233,163,${beamAlpha})`);
    grad.addColorStop(1, 'rgba(255,233,163,0)');
    ctx.beginPath();
    ctx.moveTo(top.x, top.y - halfTop * 0.7);
    ctx.lineTo(end.x, end.y - 26 * end.scale);
    ctx.lineTo(end.x, end.y + 26 * end.scale);
    ctx.closePath();
    ctx.fillStyle = grad; ctx.fill();
  }
  // Delivery target ring on the ground during mission 3.
  if (mission.index === 2) {
    const points = [];
    for (let i = 0; i <= 40; i++) {
      const a = i / 40 * Math.PI * 2;
      points.push({ x: LIGHTHOUSE.x + Math.cos(a) * 120, y: ground + 2, z: LIGHTHOUSE.z + Math.sin(a) * 120 });
    }
    const clipped = clipNear(points.map((p) => toCamera(cam, p.x, p.y, p.z)));
    if (clipped.length > 2) {
      ctx.beginPath();
      clipped.forEach((c, i) => { const s = projectCam(c); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
      ctx.strokeStyle = `rgba(255,201,60,${0.65 + Math.sin(time * 4) * 0.3})`;
      ctx.lineWidth = 4; ctx.stroke();
    }
  }
}

function drawBoats(ctx, cam, time) {
  for (const boat of BOATS) {
    const bob = Math.sin(time * 1.3 + boat.x) * 0.8;
    const p = projectPoint(cam, boat.x, 2 + bob, boat.z);
    if (p.behind || p.fwd > 3200) continue;
    const w = Math.max(30 * p.scale, 2);
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y); ctx.lineTo(p.x + w, p.y);
    ctx.lineTo(p.x + w * 0.7, p.y + w * 0.3); ctx.lineTo(p.x - w * 0.7, p.y + w * 0.3);
    ctx.closePath(); ctx.fillStyle = '#8c4a2f'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - w * 1.5); ctx.lineTo(p.x + w * 0.85, p.y - w * 0.1);
    ctx.closePath(); ctx.fillStyle = '#fff8ea'; ctx.fill();
  }
}

function drawTrees(ctx, cam, time) {
  const visible = [];
  for (const tree of TREES) {
    const c = toCamera(cam, tree.x, 0, tree.z);
    if (c.fwd < 30 || c.fwd > 2400) continue;
    visible.push({ tree, fwd: c.fwd });
  }
  visible.sort((a, b) => b.fwd - a.fwd);
  for (const { tree } of visible.slice(0, 340)) {
    const ground = terrainHeightAt(tree.x, tree.z);
    if (ground < 2.5) continue;
    const base = projectPoint(cam, tree.x, ground, tree.z);
    const top = projectPoint(cam, tree.x, ground + tree.size, tree.z);
    const w = Math.max(tree.size * 0.62 * base.scale, 1);
    if (tree.palm) {
      ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = Math.max(1, w * 0.14);
      ctx.beginPath(); ctx.moveTo(base.x, base.y);
      ctx.quadraticCurveTo(base.x + w * 0.3, (base.y + top.y) / 2, top.x + w * 0.4, top.y);
      ctx.stroke();
      ctx.strokeStyle = '#2f9e57'; ctx.lineWidth = Math.max(1, w * 0.16);
      for (let i = 0; i < 5; i++) {
        const a = -2.6 + i * 0.62 + Math.sin(time * 1.6 + tree.sway) * 0.05;
        ctx.beginPath(); ctx.moveTo(top.x + w * 0.4, top.y);
        ctx.quadraticCurveTo(top.x + w * 0.4 + Math.cos(a) * w * 0.8, top.y + Math.sin(a) * w * 0.55 - w * 0.3,
          top.x + w * 0.4 + Math.cos(a) * w * 1.25, top.y + Math.sin(a) * w * 0.8 + w * 0.25);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.7, base.y);
      ctx.lineTo(base.x, top.y);
      ctx.lineTo(base.x + w * 0.7, base.y);
      ctx.closePath();
      ctx.fillStyle = '#1e6b3c'; ctx.fill();
      ctx.beginPath(); ctx.arc(base.x, top.y + w * 0.45, w * 0.55, 0, 6.29);
      ctx.fillStyle = '#2c8a4c'; ctx.fill();
    }
  }
}

function drawStormCell(ctx, cam, time, weather) {
  const p = projectPoint(cam, STORM_CELL.x, STORM_CELL.y, STORM_CELL.z);
  if (p.behind || p.fwd > 5200) return;
  const w = STORM_CELL.radius * 1.15 * p.scale;
  const puffs = [[0, 0, 0.52], [-0.45, 0.08, 0.4], [0.48, 0.05, 0.42], [-0.2, -0.24, 0.38], [0.24, -0.26, 0.4], [0, 0.16, 0.46]];
  for (const [ox, oy, r] of puffs) {
    const grad = ctx.createRadialGradient(p.x + ox * w, p.y + oy * w * 0.5, 2, p.x + ox * w, p.y + oy * w * 0.5, r * w);
    grad.addColorStop(0, 'rgba(52,60,78,0.96)');
    grad.addColorStop(0.75, 'rgba(74,84,104,0.88)');
    grad.addColorStop(1, 'rgba(90,100,120,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.5, r * w, r * w * 0.55, 0, 0, 6.29); ctx.fill();
  }
  // Rain curtain under the cell.
  ctx.strokeStyle = 'rgba(170,205,230,0.4)';
  ctx.lineWidth = Math.max(1, w * 0.006);
  for (let i = 0; i < 46; i++) {
    const rx = p.x + (Math.sin(i * 37.3) * 0.72) * w;
    const ry = p.y + w * 0.18 + ((time * 340 + i * 53) % (w * 0.85));
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - w * 0.03, ry + w * 0.09); ctx.stroke();
  }
  if (weather.lightning > 0.05) {
    ctx.strokeStyle = 'rgba(255,250,200,0.95)';
    ctx.lineWidth = Math.max(2, w * 0.012);
    ctx.beginPath();
    let lx = p.x + w * 0.1, ly = p.y + w * 0.2;
    ctx.moveTo(lx, ly);
    for (let i = 0; i < 5; i++) { lx += (Math.sin(i * 9.1) * w * 0.09); ly += w * 0.17; ctx.lineTo(lx, ly); }
    ctx.stroke();
  }
}

function drawBalloons(ctx, cam, time) {
  for (const balloon of BALLOONS) {
    const bobY = balloon.y + Math.sin(time * 0.5 + balloon.x) * 7;
    const p = projectPoint(cam, balloon.x + Math.sin(time * 0.05 * balloon.drift) * 40, bobY, balloon.z);
    if (p.behind || p.fwd > 3600) continue;
    const r = Math.max(30 * p.scale, 2);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * Math.abs(Math.cos(i * Math.PI / 6)) + 1, r * 1.12, 0, 0, 6.29);
      ctx.fillStyle = `hsl(${balloon.hue + i * 22}, 78%, ${i % 2 ? 58 : 46}%)`;
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(60,40,25,0.8)'; ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.4, p.y + r); ctx.lineTo(p.x - r * 0.22, p.y + r * 1.55);
    ctx.moveTo(p.x + r * 0.4, p.y + r); ctx.lineTo(p.x + r * 0.22, p.y + r * 1.55);
    ctx.stroke();
    ctx.fillStyle = '#8c5a3c';
    ctx.fillRect(p.x - r * 0.3, p.y + r * 1.5, r * 0.6, r * 0.42);
  }
}

function drawBirds(ctx, cam, time) {
  ctx.strokeStyle = 'rgba(30,45,60,0.85)';
  for (const bird of BIRDS) {
    const a = bird.angle + time * bird.speed;
    const x = 300 + Math.cos(a) * bird.radius;
    const z = 500 + Math.sin(a) * bird.radius;
    const p = projectPoint(cam, x, bird.height + Math.sin(time + bird.angle) * 6, z);
    if (p.behind || p.fwd > 2200) continue;
    const w = clamp(9 * p.scale, 2, 22);
    const flap = Math.sin(time * 9 + bird.angle * 7) * w * 0.45;
    ctx.lineWidth = Math.max(1.2, w * 0.14);
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y - flap);
    ctx.quadraticCurveTo(p.x - w * 0.3, p.y + w * 0.2, p.x, p.y);
    ctx.quadraticCurveTo(p.x + w * 0.3, p.y + w * 0.2, p.x + w, p.y - flap);
    ctx.stroke();
  }
}

function drawFuelStars(ctx, cam, time) {
  for (const star of FUEL_STARS) {
    if (star.taken) continue;
    const bob = Math.sin(time * 2.2 + star.x) * 6;
    const p = projectPoint(cam, star.x, star.y + bob, star.z);
    if (p.behind || p.fwd > 3800) continue;
    const r = clamp(24 * p.scale, 3, 64);
    const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * 2.1);
    glow.addColorStop(0, 'rgba(255,215,90,0.75)');
    glow.addColorStop(1, 'rgba(255,215,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - r * 2.1, p.y - r * 2.1, r * 4.2, r * 4.2);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = time * 1.4 + i * Math.PI / 5 - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      const sx = p.x + Math.cos(a) * rr, sy = p.y + Math.sin(a) * rr;
      i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = PALETTE.gold; ctx.fill();
    ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = Math.max(1.4, r * 0.09); ctx.stroke();
    if (r > 15) {
      ctx.fillStyle = '#7a4d00';
      ctx.font = `bold ${Math.round(r * 0.52)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('F', p.x, p.y + 1);
    }
  }
}

function drawGoldenRings(ctx, cam, time, mission) {
  const order = RING_COURSE.map((ring, i) => ({
    ring, i, dist: Math.hypot(ring.x - cam.x, ring.z - cam.z),
  })).sort((a, b) => b.dist - a.dist);
  for (const { ring, i } of order) {
    const c = toCamera(cam, ring.x, ring.y, ring.z);
    if (c.fwd < 12 || c.fwd > 4600) continue;
    const isNext = mission.index === 1 && i === mission.ringsDone;
    const radius = 46;
    // Ring plane faces its direction of travel.
    const rx = ring.nz, rz = -ring.nx;
    const points = [];
    for (let s = 0; s <= 36; s++) {
      const a = s / 36 * Math.PI * 2;
      points.push({
        x: ring.x + rx * Math.cos(a) * radius,
        y: ring.y + Math.sin(a) * radius,
        z: ring.z + rz * Math.cos(a) * radius,
      });
    }
    const clipped = clipNear(points.map((p) => toCamera(cam, p.x, p.y, p.z)));
    if (clipped.length < 3) continue;
    const centre = projectCam(c);
    const pulse = isNext ? 1 + Math.sin(time * 5) * 0.06 : 1;
    const trace = () => {
      ctx.beginPath();
      clipped.forEach((pt, j) => {
        const s = projectCam(pt);
        const px = centre.x + (s.x - centre.x) * pulse;
        const py = centre.y + (s.y - centre.y) * pulse;
        j ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      });
    };
    if (isNext) { // halo
      trace();
      ctx.strokeStyle = 'rgba(255,201,60,0.3)';
      ctx.lineWidth = clamp(17 * centre.scale, 3, 30);
      ctx.stroke();
    }
    trace();
    ctx.strokeStyle = ring.passed ? 'rgba(81,224,138,0.85)'
      : isNext ? PALETTE.gold : 'rgba(255,201,60,0.55)';
    ctx.lineWidth = clamp(7.5 * centre.scale, 1.6, 15);
    ctx.stroke();
    trace();
    ctx.strokeStyle = ring.passed ? 'rgba(220,255,235,0.9)' : 'rgba(255,243,196,0.95)';
    ctx.lineWidth = clamp(2.6 * centre.scale, 0.8, 5);
    ctx.stroke();
    // Number badge at the top of the ring.
    const top = projectPoint(cam, ring.x, ring.y + radius + 13, ring.z);
    if (!top.behind && centre.scale > 0.16) {
      const r = clamp(13 * centre.scale, 6, 22);
      ctx.beginPath(); ctx.arc(top.x, top.y, r, 0, 6.29);
      ctx.fillStyle = isNext ? PALETTE.gold : 'rgba(20,40,56,0.8)'; ctx.fill();
      ctx.fillStyle = isNext ? '#5c3d00' : '#ffe9a3';
      ctx.font = `bold ${Math.round(r * 1.15)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), top.x, top.y + 1);
    }
  }
}

function drawFallingPackage(ctx, cam, pkg) {
  const p = projectPoint(cam, pkg.x, pkg.y, pkg.z);
  if (p.behind) return;
  const s = clamp(11 * p.scale, 2, 30);
  ctx.fillStyle = '#c98d4b';
  ctx.fillRect(p.x - s, p.y - s * 0.7, s * 2, s * 1.4);
  ctx.strokeStyle = '#7a4d1e'; ctx.lineWidth = Math.max(1, s * 0.16);
  ctx.strokeRect(p.x - s, p.y - s * 0.7, s * 2, s * 1.4);
  ctx.beginPath();
  ctx.moveTo(p.x - s, p.y); ctx.lineTo(p.x + s, p.y);
  ctx.moveTo(p.x, p.y - s * 0.7); ctx.lineTo(p.x, p.y + s * 0.7);
  ctx.stroke();
  // Little parachute.
  ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.5, s * 1.25, Math.PI, 0);
  ctx.fillStyle = '#e33f36'; ctx.fill();
}
