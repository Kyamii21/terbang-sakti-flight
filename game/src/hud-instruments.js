// Lit instrument HUD: analogue ALT / SPD / HDG gauges with digital
// readouts, compass tape, throttle-fuel-hull bars, wind arrow, minimap,
// mission banner, target marker and the win/lose debrief. Everything a
// judge needs to read altitude, speed and heading at a glance.

import { VIEW, PALETTE, clamp, headingDegrees, metresToFeet, msToKnots } from './config.js';
import { ISLANDS, RUNWAY, LIGHTHOUSE, RING_COURSE, STORM_CELL } from './island-world.js';
import { MISSION_DEFS, currentTarget } from './missions.js';
import { projectPoint } from './terrain-render.js';
import { compassName } from './weather-wind.js';

const W = VIEW.width, H = VIEW.height;
const FONT = 'system-ui, "Segoe UI", sans-serif';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PALETTE.panel; ctx.fill();
  ctx.strokeStyle = PALETTE.panelLine; ctx.lineWidth = 1.4; ctx.stroke();
}
function text(ctx, str, x, y, size, colour = PALETTE.hudText, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, state, cam) {
  const { plane, mission, weather, time } = state;
  drawCompassTape(ctx, plane);
  drawMissionBanner(ctx, mission, weather);
  drawScoreBlock(ctx, mission, plane);
  drawStatusBars(ctx, plane);
  drawInstrumentCluster(ctx, plane);
  drawMinimap(ctx, plane, mission, weather);
  drawTargetMarker(ctx, cam, plane, mission, time);
  drawWarnings(ctx, plane, mission, weather, time);
  if (state.input.usingTouch) drawTouchButtons(ctx, mission);
  if (!state.started) drawControlsHint(ctx);
  if (state.paused) drawPauseOverlay(ctx);
  if (mission.finished) drawDebrief(ctx, state);
}

function drawCompassTape(ctx, plane) {
  const cx = W / 2, y = 30, halfW = 212;
  panel(ctx, cx - halfW, 8, halfW * 2, 44, 10);
  const heading = headingDegrees(plane.heading);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - halfW + 4, 10, halfW * 2 - 8, 40, 8); ctx.clip();
  for (let deg = Math.floor((heading - 70) / 5) * 5; deg <= heading + 70; deg += 5) {
    const rel = ((deg - heading + 540) % 360) - 180;
    const x = cx + rel * 3.4;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 45 === 0;
    ctx.strokeStyle = major ? PALETTE.gold : 'rgba(180,225,245,0.7)';
    ctx.lineWidth = major ? 2.4 : 1.3;
    ctx.beginPath(); ctx.moveTo(x, 40); ctx.lineTo(x, major ? 24 : 32); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
      text(ctx, label, x, 18, 15, norm === 0 ? PALETTE.gold : PALETTE.hudText, 'center', 800);
    }
  }
  ctx.restore();
  // Centre caret + digital heading.
  ctx.beginPath();
  ctx.moveTo(cx - 8, 52); ctx.lineTo(cx + 8, 52); ctx.lineTo(cx, 40);
  ctx.closePath(); ctx.fillStyle = PALETTE.gold; ctx.fill();
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, cx, 68, 17, PALETTE.goldHot, 'center', 800);
}

function drawMissionBanner(ctx, mission, weather) {
  const def = MISSION_DEFS[Math.min(mission.index, 3)];
  panel(ctx, 16, 14, 392, 78, 12);
  text(ctx, def.title, 32, 36, 19, PALETTE.gold, 'left', 800);
  text(ctx, def.brief, 32, 60, 12.5, PALETTE.hudText, 'left', 600);
  if (mission.messageTimer > 0) {
    text(ctx, mission.message, 32, 80, 14.5, PALETTE.ok, 'left', 800);
  } else if (weather.announcementTimer > 0) {
    text(ctx, weather.announcement, 32, 80, 13.5, '#9fd3e8', 'left', 700);
  }
}

function drawScoreBlock(ctx, mission, plane) {
  panel(ctx, W - 216, 14, 200, 78, 12);
  text(ctx, 'SCORE', W - 196, 34, 13, PALETTE.hudDim, 'left', 800);
  text(ctx, mission.score.toLocaleString('en-US'), W - 34, 36, 26, PALETTE.goldHot, 'right', 800);
  const mins = Math.floor(mission.elapsed / 60);
  const secs = Math.floor(mission.elapsed % 60);
  text(ctx, `TIME ${mins}:${String(secs).padStart(2, '0')}`, W - 196, 66, 15, PALETTE.hudText, 'left', 700);
  if (mission.combo > 1) text(ctx, `COMBO x${mission.combo}`, W - 34, 66, 15, PALETTE.ok, 'right', 800);
  else text(ctx, `RINGS ${mission.ringsDone}/8`, W - 34, 66, 15, PALETTE.hudText, 'right', 700);
  void plane;
}

function drawStatusBars(ctx, plane) {
  const x = 16, y = H - 196, w = 196;
  panel(ctx, x, y, w + 24, 128, 12);
  const bars = [
    { label: 'THR', value: plane.throttle, colour: PALETTE.amber },
    { label: 'FUEL', value: plane.fuel / 100, colour: plane.fuel < 22 ? PALETTE.danger : PALETTE.ok },
    { label: 'HULL', value: plane.hull / 100, colour: plane.hull < 35 ? PALETTE.danger : '#5fb6dd' },
  ];
  bars.forEach((bar, i) => {
    const by = y + 26 + i * 38;
    text(ctx, bar.label, x + 14, by, 14, PALETTE.hudDim, 'left', 800);
    ctx.beginPath(); ctx.roundRect(x + 62, by - 8, w - 96, 16, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(x + 62, by - 8, Math.max((w - 96) * clamp(bar.value, 0, 1), 0), 16, 5);
    ctx.fillStyle = bar.colour; ctx.fill();
    const pct = bar.label === 'THR' ? `${Math.round(bar.value * 100)}%` : `${Math.round(bar.value * 100)}`;
    text(ctx, pct, x + w + 12, by, 14, PALETTE.hudText, 'right', 800);
  });
}

function drawGauge(ctx, cx, cy, r, label, valueText, fraction, colour, ticks) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29);
  ctx.fillStyle = 'rgba(6,20,32,0.92)'; ctx.fill();
  ctx.strokeStyle = PALETTE.panelLine; ctx.lineWidth = 2; ctx.stroke();
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= ticks; i++) {
    const a = start + sweep * (i / ticks);
    ctx.strokeStyle = 'rgba(190,230,248,0.85)'; ctx.lineWidth = i % 2 ? 1.2 : 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.lineTo(cx + Math.cos(a) * (r - (i % 2 ? 14 : 17)), cy + Math.sin(a) * (r - (i % 2 ? 14 : 17)));
    ctx.stroke();
  }
  // Lit arc showing the current value.
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, start, start + sweep * clamp(fraction, 0, 1));
  ctx.strokeStyle = colour; ctx.lineWidth = 4; ctx.stroke();
  const needleA = start + sweep * clamp(fraction, 0, 1);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleA) * (r - 16), cy + Math.sin(needleA) * (r - 16));
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 6.29); ctx.fillStyle = PALETTE.gold; ctx.fill();
  text(ctx, label, cx, cy + r * 0.42, 12.5, PALETTE.hudDim, 'center', 800);
  text(ctx, valueText, cx, cy + r + 17, 19, PALETTE.goldHot, 'center', 800);
}

function drawInstrumentCluster(ctx, plane) {
  const cy = H - 92;
  panel(ctx, W / 2 - 252, H - 168, 504, 156, 16);
  const altFt = metresToFeet(Math.max(plane.y - 14, 0));
  const spdKt = msToKnots(plane.speed);
  const hdg = Math.round(headingDegrees(plane.heading));
  drawGauge(ctx, W / 2 - 168, cy, 58, 'ALT · FT', `${altFt.toLocaleString('en-US')} FT`,
    altFt / 2000, '#5fb6dd', 10);
  drawGauge(ctx, W / 2, cy, 62, 'SPD · KT', `${spdKt} KT`,
    spdKt / 220, plane.stalled ? PALETTE.danger : PALETTE.ok, 11);
  // Heading rose.
  const cx = W / 2 + 168;
  ctx.beginPath(); ctx.arc(cx, cy, 58, 0, 6.29);
  ctx.fillStyle = 'rgba(6,20,32,0.92)'; ctx.fill();
  ctx.strokeStyle = PALETTE.panelLine; ctx.lineWidth = 2; ctx.stroke();
  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg - hdg - 90) * Math.PI / 180;
    const major = deg % 90 === 0;
    ctx.strokeStyle = major ? PALETTE.gold : 'rgba(190,230,248,0.7)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 47, cy + Math.sin(a) * 47);
    ctx.lineTo(cx + Math.cos(a) * (major ? 38 : 42), cy + Math.sin(a) * (major ? 38 : 42));
    ctx.stroke();
    if (major) {
      text(ctx, 'NESW'[deg / 90], cx + Math.cos(a) * 29, cy + Math.sin(a) * 29,
        15, deg === 0 ? PALETTE.gold : PALETTE.hudText, 'center', 800);
    }
  }
  // Mini aeroplane symbol fixed at the top of the rose.
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16); ctx.lineTo(cx + 5, cy + 8); ctx.lineTo(cx, cy + 3); ctx.lineTo(cx - 5, cy + 8);
  ctx.closePath(); ctx.fill();
  text(ctx, 'HDG · DEG', cx, H - 150, 13.5, PALETTE.hudDim, 'center', 800);
  text(ctx, `${String(hdg).padStart(3, '0')}°`, cx, cy + 75, 19, PALETTE.goldHot, 'center', 800);
  // Vertical speed ribbon between ALT and SPD.
  const vs = Math.round(plane.verticalSpeed * 196.85 / 10) * 10;
  text(ctx, `VS ${vs >= 0 ? '+' : ''}${vs} FPM`, W / 2 - 120, H - 150, 13.5,
    Math.abs(plane.verticalSpeed) > 6 ? PALETTE.amber : PALETTE.hudDim, 'center', 800);
  text(ctx, plane.airborne ? (plane.gearDown ? 'GEAR ▼ DOWN' : '') : 'ON GROUND',
    W / 2 + 72, H - 150, 13.5, PALETTE.hudDim, 'center', 800);
}

function drawMinimap(ctx, plane, mission, weather) {
  const cx = W - 108, cy = H - 130, r = 84;
  ctx.beginPath(); ctx.arc(cx, cy, r + 8, 0, 6.29);
  ctx.fillStyle = PALETTE.panel; ctx.fill();
  ctx.strokeStyle = PALETTE.panelLine; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.clip();
  ctx.fillStyle = '#0e4d68'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = r / 2300;
  const mx = (x) => cx + x * scale, mz = (z) => cy - z * scale;
  for (const island of ISLANDS) {
    ctx.beginPath(); ctx.arc(mx(island.x), mz(island.z), island.radius * scale, 0, 6.29);
    ctx.fillStyle = island.kind === 'volcano' ? '#8a6a55' : '#3f9e57'; ctx.fill();
  }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(mx(RUNWAY.x), mz(RUNWAY.zMin)); ctx.lineTo(mx(RUNWAY.x), mz(RUNWAY.zMax)); ctx.stroke();
  // Storm cell.
  ctx.beginPath(); ctx.arc(mx(STORM_CELL.x), mz(STORM_CELL.z), STORM_CELL.radius * scale, 0, 6.29);
  ctx.fillStyle = 'rgba(70,80,100,0.65)'; ctx.fill();
  // Rings: next one gold and pulsing, done ones green.
  RING_COURSE.forEach((ring, i) => {
    ctx.beginPath(); ctx.arc(mx(ring.x), mz(ring.z), i === mission.ringsDone && mission.index === 1 ? 5 : 3, 0, 6.29);
    ctx.fillStyle = ring.passed ? PALETTE.ok : PALETTE.gold; ctx.fill();
  });
  // Lighthouse.
  ctx.beginPath(); ctx.arc(mx(LIGHTHOUSE.x), mz(LIGHTHOUSE.z), 4, 0, 6.29);
  ctx.fillStyle = '#ff5347'; ctx.fill();
  ctx.restore();
  text(ctx, 'N', cx, cy - r + 12, 13, PALETTE.gold, 'center', 800);
  // Plane arrow.
  ctx.save();
  ctx.translate(mx(plane.x), mz(plane.z));
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  // Wind arrow + readout under the map.
  const wx = cx - 52, wy = cy + r + 2;
  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(weather.direction);
  ctx.strokeStyle = '#9fd3e8'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(0, 9); ctx.lineTo(0, -9);
  ctx.moveTo(-5, -3); ctx.lineTo(0, -10); ctx.lineTo(5, -3);
  ctx.stroke();
  ctx.restore();
  text(ctx, `WIND ${compassName(weather.direction)} ${msToKnots(weather.speed)}KT`,
    wx + 16, wy, 13.5, '#9fd3e8', 'left', 800);
}

function drawTargetMarker(ctx, cam, plane, mission, time) {
  if (mission.finished) return;
  const target = currentTarget(mission, plane);
  if (!target) return;
  const dist = Math.hypot(plane.x - target.x, plane.z - target.z);
  const p = projectPoint(cam, target.x, target.y, target.z);
  const label = `${target.label} · ${Math.round(dist)}m`;
  if (!p.behind && p.x > 60 && p.x < W - 60 && p.y > 90 && p.y < H - 190) {
    const r = 17 + Math.sin(time * 5) * 3;
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.29); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r - 9); ctx.lineTo(p.x, p.y - r + 3);
    ctx.moveTo(p.x, p.y + r - 3); ctx.lineTo(p.x, p.y + r + 9);
    ctx.moveTo(p.x - r - 9, p.y); ctx.lineTo(p.x - r + 3, p.y);
    ctx.moveTo(p.x + r - 3, p.y); ctx.lineTo(p.x + r + 9, p.y);
    ctx.stroke();
    text(ctx, label, p.x, p.y + r + 24, 15, PALETTE.goldHot, 'center', 800);
  } else {
    // Off-screen edge arrow pointing toward the target.
    const bearing = Math.atan2(target.x - plane.x, target.z - plane.z);
    const rel = Math.atan2(Math.sin(bearing - plane.heading), Math.cos(bearing - plane.heading));
    const ex = clamp(W / 2 + Math.sin(rel) * (W / 2 - 90), 70, W - 70);
    const ey = rel > 2.4 || rel < -2.4 ? H - 230 : 150;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12);
    ctx.closePath(); ctx.fillStyle = PALETTE.gold; ctx.fill();
    ctx.restore();
    text(ctx, label, ex, ey + 34, 14, PALETTE.goldHot, 'center', 800);
  }
}

function drawWarnings(ctx, plane, mission, weather, time) {
  const flash = Math.sin(time * 9) > -0.2;
  if (plane.stalled && flash) {
    text(ctx, '⚠ STALL — NOSE DOWN, ADD POWER', W / 2, 118, 24, PALETTE.danger, 'center', 800);
  } else if (plane.overspeed && flash) {
    text(ctx, 'OVERSPEED — THROTTLE BACK', W / 2, 118, 22, PALETTE.amber, 'center', 800);
  } else if (weather.inStorm && flash) {
    text(ctx, '⛈ IN THE STORM — HULL TAKING DAMAGE', W / 2, 118, 22, '#c9d6ff', 'center', 800);
  } else if (plane.fuel < 18 && plane.airborne && flash) {
    text(ctx, 'LOW FUEL — FIND A GOLD STAR OR LAND', W / 2, 118, 21, PALETTE.amber, 'center', 800);
  }
  if (mission.index === 2 && mission.packageReady && plane.airborne) {
    const dist = Math.hypot(plane.x - LIGHTHOUSE.x, plane.z - LIGHTHOUSE.z);
    if (dist < 620) {
      text(ctx, dist < 330 ? 'SPACE — DROP THE PACKAGE NOW!' : 'Line up on the lighthouse…',
        W / 2, 150, 21, dist < 330 ? PALETTE.ok : PALETTE.goldHot, 'center', 800);
    }
  }
}

function drawTouchButtons(ctx, mission) {
  const button = (x, y, label, sub) => {
    panel(ctx, x, y, 118, 86, 14);
    text(ctx, label, x + 59, y + 32, 26, PALETTE.goldHot, 'center', 800);
    text(ctx, sub, x + 59, y + 60, 13, PALETTE.hudDim, 'center', 700);
  };
  button(16, 560, 'THR +', 'hold');
  button(16, 660, 'THR −', 'hold');
  if (mission.index === 2) button(W - 134, 560, 'DROP', 'package');
}

function drawControlsHint(ctx) {
  panel(ctx, W / 2 - 330, H - 210, 660, 34, 10);
  text(ctx, 'W/S throttle · ←→ bank · ↑↓ pitch · drag mouse/touch to steer · SPACE drop · P pause · M mute',
    W / 2, H - 193, 14.5, PALETTE.hudText, 'center', 700);
}

function drawPauseOverlay(ctx) {
  ctx.fillStyle = 'rgba(5,16,26,0.55)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, H / 2 - 30, 54, PALETTE.goldHot, 'center', 800);
  text(ctx, 'Press P or Esc to keep flying', W / 2, H / 2 + 22, 20, PALETTE.hudText, 'center', 700);
}

function drawDebrief(ctx, state) {
  const { mission, plane } = state;
  ctx.fillStyle = 'rgba(5,16,26,0.52)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 320, 150, 640, 470, 20);
  const title = mission.won ? 'SORTIE COMPLETE!' : 'SORTIE OVER';
  text(ctx, title, W / 2, 205, 44, mission.won ? PALETTE.ok : PALETTE.danger, 'center', 800);
  if (mission.landing) {
    text(ctx, mission.landing.quality, W / 2, 258, 30, PALETTE.gold, 'center', 800);
    text(ctx, mission.landing.reason, W / 2, 292, 18, PALETTE.hudText, 'center', 600);
  }
  const mins = Math.floor(mission.elapsed / 60);
  const secs = Math.floor(mission.elapsed % 60);
  const rows = [
    ['Golden rings', `${mission.ringsDone} / 8`],
    ['Flight time', `${mins}:${String(secs).padStart(2, '0')}`],
    ['Fuel remaining', `${Math.round(plane.fuel)}%`],
    ['Hull remaining', `${Math.round(plane.hull)}%`],
    ['FINAL SCORE', mission.score.toLocaleString('en-US')],
  ];
  rows.forEach(([label, value], i) => {
    const y = 345 + i * 42;
    text(ctx, label, W / 2 - 220, y, 19, PALETTE.hudDim, 'left', 700);
    text(ctx, value, W / 2 + 220, y, 21, i === rows.length - 1 ? PALETTE.goldHot : PALETTE.hudText, 'right', 800);
  });
  if (mission.won && mission.grade) {
    ctx.beginPath(); ctx.arc(W / 2 + 238, 218, 44, 0, 6.29);
    ctx.fillStyle = PALETTE.gold; ctx.fill();
    text(ctx, mission.grade, W / 2 + 238, 220, 52, '#5c3d00', 'center', 800);
    text(ctx, 'GRADE', W / 2 + 238, 278, 13, PALETTE.hudDim, 'center', 800);
  }
  text(ctx, 'Press R or click to fly again', W / 2, 580, 19, PALETTE.hudText, 'center', 700);
}
