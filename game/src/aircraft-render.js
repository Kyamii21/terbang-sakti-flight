// The hero aeroplane, drawn large in chase view: red-and-cream island
// hopper with spinning propeller, glass canopy with pilot, striped wings,
// tail feathers, wheel spats, blinking nav lights, exhaust puffs and a
// ground shadow that sells altitude. Bank and pitch move the whole craft
// so the camera never fights the pilot.

import { VIEW, clamp } from './config.js';
import { projectPoint } from './terrain-render.js';
import { terrainHeightAt } from './island-world.js';

const W = VIEW.width, H = VIEW.height;

export function drawAircraftShadow(ctx, cam, plane) {
  const ground = Math.max(terrainHeightAt(plane.x, plane.z), 0);
  const heightAbove = plane.y - ground;
  if (heightAbove > 420) return;
  const p = projectPoint(cam, plane.x, ground + 0.8, plane.z);
  if (p.behind) return;
  const w = clamp(30 * p.scale, 4, 190) * (1 - heightAbove / 900);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.22, 0, 0, 6.29);
  ctx.fillStyle = `rgba(6,30,44,${clamp(0.42 - heightAbove / 1100, 0.05, 0.42)})`;
  ctx.fill();
}

export function drawChaseAircraft(ctx, plane, time, dayPhase) {
  const shakeX = plane.shake ? Math.sin(time * 61) * plane.shake * 4 : 0;
  const shakeY = plane.shake ? Math.cos(time * 53) * plane.shake * 3.4 : 0;
  const cx = W / 2 + Math.sin(plane.bank) * 46 + shakeX;
  const cy = H * 0.665 - plane.pitch * 118 + Math.sin(time * 2.1) * 2.2 + shakeY;
  const s = 1.06; // overall craft scale at 1280×800

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.82);
  ctx.scale(s, s * (1 - Math.abs(plane.pitch) * 0.1));

  // Speed streaks at the wingtips when fast.
  if (plane.speed > 74) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2.4;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const y = -6 + i * 13;
        ctx.beginPath();
        ctx.moveTo(side * 196, y);
        ctx.lineTo(side * (238 + plane.speed * 0.5), y + 7);
        ctx.stroke();
      }
    }
  }

  drawWing(ctx, -1, dayPhase);
  drawWing(ctx, 1, dayPhase);
  drawTail(ctx);
  drawFuselage(ctx, plane, time, dayPhase);

  // Nav lights: red left, green right, white tail strobe.
  const blink = (time % 1.4) < 0.12;
  lightDot(ctx, -198, -4, '#ff3b30', 5);
  lightDot(ctx, 198, -4, '#2ee66b', 5);
  if (blink) lightDot(ctx, 0, 44, '#ffffff', 6);

  ctx.restore();

  // Exhaust puffs trail behind when the throttle is working.
  if (plane.throttle > 0.25) {
    for (let i = 0; i < 5; i++) {
      const t = (time * 2.4 + i / 5) % 1;
      const px = cx + Math.sin(plane.bank) * 30 + (i % 2 ? 14 : -14);
      const py = cy + 52 + t * 74;
      ctx.beginPath(); ctx.arc(px, py, 4 + t * 13, 0, 6.29);
      ctx.fillStyle = `rgba(235,242,246,${0.34 * (1 - t)})`;
      ctx.fill();
    }
  }
}

function lightDot(ctx, x, y, colour, r) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
  glow.addColorStop(0, colour);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, 6.29);
  ctx.fillStyle = '#ffffff'; ctx.fill();
}

function drawWing(ctx, side, dayPhase) {
  // Main wing with dihedral, cream top, red tip band, aileron line.
  const rootX = side * 26, tipX = side * 202;
  const rootY = 6, tipY = -16;
  ctx.beginPath();
  ctx.moveTo(rootX, rootY - 17);
  ctx.quadraticCurveTo(side * 120, -22, tipX, tipY - 7);
  ctx.quadraticCurveTo(side * 212, tipY + 2, tipX, tipY + 13);
  ctx.quadraticCurveTo(side * 118, 16, rootX, rootY + 19);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, -24, 0, 26);
  grad.addColorStop(0, '#fff6e3');
  grad.addColorStop(0.55, '#f3dfba');
  grad.addColorStop(1, '#d9b983');
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(120,80,40,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Red tip band + roundel.
  ctx.beginPath();
  ctx.moveTo(side * 164, -19);
  ctx.quadraticCurveTo(side * 196, -22, tipX, tipY - 7);
  ctx.quadraticCurveTo(side * 212, tipY + 2, tipX, tipY + 13);
  ctx.quadraticCurveTo(side * 182, 9, side * 164, 11);
  ctx.closePath();
  ctx.fillStyle = '#d63a2e'; ctx.fill();
  ctx.beginPath(); ctx.arc(side * 122, -3, 15, 0, 6.29);
  ctx.fillStyle = '#1d6fb8'; ctx.fill();
  ctx.beginPath(); ctx.arc(side * 122, -3, 9, 0, 6.29);
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.beginPath(); ctx.arc(side * 122, -3, 4.4, 0, 6.29);
  ctx.fillStyle = '#d63a2e'; ctx.fill();
  // Aileron hinge line.
  ctx.strokeStyle = 'rgba(120,80,40,0.5)'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(side * 92, 12); ctx.quadraticCurveTo(side * 150, 8, side * 196, 6);
  ctx.stroke();
  // Wing strut down to the fuselage.
  ctx.strokeStyle = '#8c5a3c'; ctx.lineWidth = 4.4;
  ctx.beginPath(); ctx.moveTo(side * 104, 4); ctx.lineTo(side * 24, 40); ctx.stroke();
  void dayPhase;
}

function drawTail(ctx) {
  // Horizontal stabiliser + red rudder fin with sun emblem.
  ctx.beginPath();
  ctx.moveTo(-72, 40);
  ctx.quadraticCurveTo(0, 30, 72, 40);
  ctx.quadraticCurveTo(76, 52, 66, 56);
  ctx.quadraticCurveTo(0, 48, -66, 56);
  ctx.quadraticCurveTo(-76, 52, -72, 40);
  ctx.closePath();
  ctx.fillStyle = '#f3dfba'; ctx.fill();
  ctx.strokeStyle = 'rgba(120,80,40,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-7, 46);
  ctx.quadraticCurveTo(-9, 2, -3, -26);
  ctx.quadraticCurveTo(0, -34, 5, -27);
  ctx.quadraticCurveTo(10, 4, 8, 46);
  ctx.closePath();
  ctx.fillStyle = '#d63a2e'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 8, 8.5, 0, 6.29);
  ctx.fillStyle = '#ffc93c'; ctx.fill();
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 10, 8 + Math.sin(a) * 10);
    ctx.lineTo(Math.cos(a) * 14.5, 8 + Math.sin(a) * 14.5);
    ctx.stroke();
  }
}

function drawFuselage(ctx, plane, time, dayPhase) {
  // Propeller disc at the nose (far side, seen around the cowling).
  const propR = 74;
  ctx.beginPath(); ctx.ellipse(0, -58, propR, propR * 0.94, 0, 0, 6.29);
  ctx.fillStyle = 'rgba(210,230,240,0.13)'; ctx.fill();
  ctx.strokeStyle = 'rgba(230,245,252,0.4)'; ctx.lineWidth = 2.4; ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const a = plane.propAngle + i * Math.PI;
    ctx.strokeStyle = 'rgba(70,48,30,0.75)';
    ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12, -58 + Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a) * (propR - 6), -58 + Math.sin(a) * (propR - 6) * 0.94);
    ctx.stroke();
    ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (propR - 22), -58 + Math.sin(a) * (propR - 22) * 0.94);
    ctx.lineTo(Math.cos(a) * (propR - 6), -58 + Math.sin(a) * (propR - 6) * 0.94);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  // Fuselage body: tapered teardrop from cowling to tail.
  ctx.beginPath();
  ctx.moveTo(0, -84);
  ctx.bezierCurveTo(30, -80, 40, -48, 38, -14);
  ctx.bezierCurveTo(36, 22, 20, 44, 0, 52);
  ctx.bezierCurveTo(-20, 44, -36, 22, -38, -14);
  ctx.bezierCurveTo(-40, -48, -30, -80, 0, -84);
  ctx.closePath();
  const body = ctx.createLinearGradient(-40, 0, 40, 0);
  body.addColorStop(0, '#c93327');
  body.addColorStop(0.32, '#e8493a');
  body.addColorStop(0.52, '#ff7a5c');
  body.addColorStop(0.78, '#d63a2e');
  body.addColorStop(1, '#a8261d');
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(90,20,14,0.6)'; ctx.lineWidth = 1.8; ctx.stroke();

  // Cream cheatline + cowling ring + spinner.
  ctx.beginPath();
  ctx.moveTo(-37, -2);
  ctx.quadraticCurveTo(0, 10, 37, -2);
  ctx.quadraticCurveTo(34, 14, 0, 24);
  ctx.quadraticCurveTo(-34, 14, -37, -2);
  ctx.closePath();
  ctx.fillStyle = '#fff3d9'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -66, 27, 19, 0, 0, 6.29);
  ctx.fillStyle = '#8c2b21'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -70, 11, 9, 0, 0, 6.29);
  ctx.fillStyle = '#ffc93c'; ctx.fill();

  // Glass canopy with pilot silhouette and sky reflection.
  ctx.beginPath();
  ctx.moveTo(-21, -8);
  ctx.bezierCurveTo(-22, -42, -12, -58, 0, -59);
  ctx.bezierCurveTo(12, -58, 22, -42, 21, -8);
  ctx.quadraticCurveTo(0, 2, -21, -8);
  ctx.closePath();
  const glass = ctx.createLinearGradient(-22, -58, 22, 0);
  glass.addColorStop(0, dayPhase > 1 ? '#3d5a8f' : '#bfe8fa');
  glass.addColorStop(0.45, dayPhase > 0.5 ? '#7a6a9e' : '#5fb6dd');
  glass.addColorStop(1, '#1d4e6e');
  ctx.fillStyle = glass; ctx.fill();
  ctx.strokeStyle = 'rgba(20,50,70,0.8)'; ctx.lineWidth = 2.2; ctx.stroke();
  // Pilot head + shoulders.
  ctx.beginPath(); ctx.arc(0, -30, 9.5, 0, 6.29);
  ctx.fillStyle = '#5c3d2a'; ctx.fill(); // leather helmet
  ctx.beginPath(); ctx.arc(0, -27, 6.4, 0.15, Math.PI - 0.15);
  ctx.fillStyle = '#e8b48c'; ctx.fill(); // face
  ctx.beginPath(); ctx.ellipse(0, -12, 13, 8, 0, 0, 6.29);
  ctx.fillStyle = '#31556e'; ctx.fill(); // jacket
  // Canopy frame + glint.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-14, -48); ctx.quadraticCurveTo(-7, -30, -9, -14); ctx.stroke();
  ctx.strokeStyle = 'rgba(20,50,70,0.65)';
  ctx.beginPath(); ctx.moveTo(0, -59); ctx.lineTo(0, -4); ctx.stroke();

  // Landing gear: legs + spatted wheels (visible in chase view).
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#4a3a2c'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(side * 20, 34); ctx.lineTo(side * 44, 66); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(side * 47, 74, 13, 17, side * 0.18, 0, 6.29);
    ctx.fillStyle = '#d63a2e'; ctx.fill();
    ctx.strokeStyle = 'rgba(90,20,14,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(side * 47, 80, 8, 10, side * 0.18, 0, 6.29);
    ctx.fillStyle = '#22262b'; ctx.fill();
  }
  void time;
}
