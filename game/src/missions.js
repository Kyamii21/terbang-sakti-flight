// Mission chain for one short sortie (~3–5 minutes) with a clear ending:
//   1. Take off from the island strip
//   2. Thread the 8 golden rings (combo timer rewards a clean line)
//   3. Drop the supply package by the lighthouse at sunset
//   4. Come home and land — the landing judge grades the arrival
// Fuel stars, balloons, birds and the storm are the decisions in between.

import { FLIGHT, clamp } from './config.js';
import { RING_COURSE, FUEL_STARS, BALLOONS, LIGHTHOUSE, RUNWAY, isOnRunway } from './island-world.js';

export const MISSION_DEFS = [
  { id: 'takeoff', title: 'MISSION 1 · TAKE OFF', brief: 'Full throttle (W), pull up past 60 kt, climb to 400 ft' },
  { id: 'rings', title: 'MISSION 2 · CINCIN ANGIN', brief: 'Thread the 8 golden rings — chain them for combo' },
  { id: 'delivery', title: 'MISSION 3 · LIGHTHOUSE DROP', brief: 'Press SPACE over the lighthouse to drop the package' },
  { id: 'landing', title: 'MISSION 4 · COME HOME', brief: 'Land on the home strip — gentle, aligned, fuel permitting' },
];

export function createMissionState() {
  return {
    index: 0, score: 0, combo: 0, comboTimer: 0, ringsDone: 0,
    packageReady: true, packageTimer: 0, packageFalling: null,
    message: '', messageTimer: 0, finished: false, won: false,
    grade: '', landing: null, elapsed: 0,
  };
}

export function currentTarget(mission, plane) {
  if (mission.index === 1) {
    const ring = RING_COURSE[mission.ringsDone];
    return ring ? { x: ring.x, y: ring.y, z: ring.z, label: `RING ${mission.ringsDone + 1}/8` } : null;
  }
  if (mission.index === 2) return { x: LIGHTHOUSE.x, y: 190, z: LIGHTHOUSE.z, label: 'LIGHTHOUSE' };
  if (mission.index === 3) {
    // Approach gate south of the strip, then the threshold itself.
    const gate = { x: RUNWAY.x, y: 130, z: RUNWAY.zMin - 620, label: 'APPROACH GATE' };
    const threshold = { x: RUNWAY.x, y: RUNWAY.elevation + 4, z: RUNWAY.zMin + 120, label: 'RUNWAY 36' };
    const gateDist = Math.hypot(plane.x - gate.x, plane.z - gate.z);
    return (plane.z < gate.z + 120 && gateDist > 240 && plane.heading > -1.2 && plane.heading < 1.2)
      ? threshold : (Math.hypot(plane.x - threshold.x, plane.z - threshold.z) < 700 && Math.abs(plane.heading) < 0.9 ? threshold : gate);
  }
  return { x: 0, y: 160, z: 700, label: 'CLIMB OUT' };
}

function say(mission, text, seconds = 3.2) {
  mission.message = text;
  mission.messageTimer = seconds;
}

// Advance missions, rings, pickups, collisions. Returns sound cues to play.
export function updateMissions(mission, plane, events, dt, dropPressed) {
  const cues = [];
  if (mission.finished) return cues;
  mission.elapsed += dt;
  mission.messageTimer = Math.max(0, mission.messageTimer - dt);
  mission.comboTimer = Math.max(0, mission.comboTimer - dt);
  if (mission.comboTimer === 0) mission.combo = 0;
  for (const ring of RING_COURSE) ring.flash = Math.max(0, ring.flash - dt);

  if (events.liftedOff && mission.index === 0) say(mission, 'Airborne! Climb to 400 ft');
  if (mission.index === 0 && plane.airborne && plane.y > 122) {
    mission.index = 1;
    mission.score += 300;
    say(mission, 'Mission 2 — thread the golden rings!', 4);
    cues.push('mission');
  }

  // --- golden rings ---------------------------------------------------------
  if (mission.index === 1) {
    const ring = RING_COURSE[mission.ringsDone];
    if (ring) {
      const dist = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
      if (dist < FLIGHT.ringRadius) {
        ring.passed = true; ring.flash = 1;
        mission.ringsDone += 1;
        mission.combo = mission.comboTimer > 0 ? mission.combo + 1 : 1;
        mission.comboTimer = 26;
        const gained = 500 + (mission.combo - 1) * 150;
        mission.score += gained;
        say(mission, `Ring ${mission.ringsDone}/8  +${gained}${mission.combo > 1 ? `  COMBO x${mission.combo}` : ''}`);
        cues.push('ring');
        if (mission.ringsDone >= RING_COURSE.length) {
          mission.index = 2;
          say(mission, 'All rings! Sunset delivery — to the lighthouse', 4.5);
          cues.push('mission');
        }
      }
    }
  }

  // --- fuel stars -------------------------------------------------------------
  for (const star of FUEL_STARS) {
    if (!star.taken && Math.hypot(plane.x - star.x, plane.y - star.y, plane.z - star.z) < 52) {
      star.taken = true;
      plane.fuel = clamp(plane.fuel + 28, 0, FLIGHT.fuelCapacity);
      mission.score += 150;
      say(mission, 'Fuel star +28 — tank topped up');
      cues.push('fuel');
    }
  }

  // --- balloons & birds: soft obstacles that cost hull ------------------------
  for (const balloon of BALLOONS) {
    if (!balloon.hit && Math.hypot(plane.x - balloon.x, plane.y - balloon.y, plane.z - balloon.z) < 34) {
      balloon.hit = true;
      plane.hull = Math.max(0, plane.hull - 14);
      plane.speed *= 0.82;
      balloon.y += 130; // knocked upward, out of the way
      say(mission, 'Balloon strike! Hull damaged');
      cues.push('thud');
    }
  }

  // --- package drop -------------------------------------------------------------
  if (mission.index === 2) {
    if (!mission.packageReady) {
      mission.packageTimer -= dt;
      if (mission.packageTimer <= 0) { mission.packageReady = true; say(mission, 'Spare package loaded — try again'); }
    }
    if (dropPressed && mission.packageReady && plane.airborne) {
      mission.packageReady = false;
      mission.packageFalling = {
        x: plane.x, y: plane.y - 4, z: plane.z,
        vx: Math.sin(plane.heading) * plane.speed * 0.55,
        vz: Math.cos(plane.heading) * plane.speed * 0.55, vy: 0,
      };
      cues.push('drop');
    }
  }
  if (mission.packageFalling) {
    const p = mission.packageFalling;
    p.vy -= 22 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    p.vx *= (1 - dt * 0.7); p.vz *= (1 - dt * 0.7);
    if (p.y <= 46) {
      const miss = Math.hypot(p.x - LIGHTHOUSE.x, p.z - LIGHTHOUSE.z);
      mission.packageFalling = null;
      if (miss < FLIGHT.deliveryRadius) {
        const accuracy = Math.round(1200 * (1 - miss / FLIGHT.deliveryRadius)) + 300;
        mission.score += accuracy;
        mission.index = 3;
        say(mission, `Package delivered ${Math.round(miss)} m from the lighthouse  +${accuracy}`, 4.5);
        cues.push('mission');
      } else {
        mission.packageTimer = 9;
        say(mission, `Package missed by ${Math.round(miss)} m — spare in 9 s`, 4);
        cues.push('thud');
      }
    }
  }

  // --- endings --------------------------------------------------------------------
  if (events.crashed) {
    mission.finished = true; mission.won = false;
    mission.landing = events.crashed;
    cues.push('crash');
  } else if (events.touchedDown && mission.index === 3) {
    // Home strip or rough field alike: a survivable arrival that rolls to
    // a stop ends the sortie; the landing quality sets the score.
    if (plane.speed < 16) finishSortie(mission, plane, events.touchedDown, cues);
    else mission.pendingLanding = events.touchedDown;
  } else if (mission.pendingLanding && !plane.airborne && plane.speed < 16) {
    finishSortie(mission, plane, mission.pendingLanding, cues);
  } else if (events.touchedDown && mission.index < 3 && plane.speed < 10 && !plane.airborne) {
    say(mission, 'Back on the ground — throttle up and take off again');
  }
  if (!mission.finished && plane.hull <= 0) {
    mission.finished = true; mission.won = false;
    mission.landing = { quality: 'AIRFRAME LOST', reason: 'Hull damage tore the little hopper apart' };
    cues.push('crash');
  }
  if (!mission.finished && plane.fuel <= 0 && !plane.airborne && plane.speed < 6 && mission.index > 0) {
    mission.finished = true; mission.won = false;
    mission.landing = { quality: 'OUT OF FUEL', reason: 'The tank ran dry short of home' };
  }
  return cues;
}

function finishSortie(mission, plane, landing, cues) {
  mission.finished = true;
  mission.won = true;
  mission.landing = landing;
  const timeBonus = Math.max(0, Math.round((300 - mission.elapsed) * 4));
  mission.score += landing.score + timeBonus
    + Math.round(plane.fuel) * 6 + Math.round(plane.hull) * 5;
  mission.grade = mission.score >= 8200 ? 'S' : mission.score >= 6800 ? 'A'
    : mission.score >= 5200 ? 'B' : 'C';
  cues.push('win');
}
