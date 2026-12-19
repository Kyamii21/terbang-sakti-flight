// Flight model for the little island hopper: throttle discipline, pitch,
// bank-to-turn, stall, overspeed, wind drift, ground handling and the
// landing judge. Pure simulation — no canvas, no DOM — so it can be
// stepped headlessly by the autopilot test harness.

import { FLIGHT, clamp, wrapAngle } from './config.js';
import { RUNWAY, terrainHeightAt, isOnRunway } from './island-world.js';

export function createAircraft() {
  return {
    x: RUNWAY.x, y: RUNWAY.elevation + 2.2, z: RUNWAY.zMin + 46,
    heading: 0, pitch: 0, bank: 0,
    speed: 0, verticalSpeed: 0, throttle: 0,
    fuel: FLIGHT.fuelCapacity, hull: 100,
    airborne: false, stalled: false, overspeed: false,
    propAngle: 0, shake: 0, gearDown: true,
  };
}

// input: { pitch: -1..1 (pull up positive), bank: -1..1, throttleDelta, throttleSet }
// wind:  { x, z, gust } ground-velocity drift in m/s.
// Returns events: { touchedDown, crashed, scraped } for mission/sound logic.
export function updateFlightPhysics(plane, input, wind, dt, turbulence = 0) {
  const events = {};
  if (input.throttleSet !== undefined) plane.throttle = clamp(input.throttleSet, 0, 1);
  plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;

  // --- attitude -----------------------------------------------------------
  const authority = clamp(plane.speed / FLIGHT.cruiseSpeed, 0.25, 1.15);
  const targetBank = (input.bank || 0) * FLIGHT.maxBank;
  plane.bank += (targetBank - plane.bank) * Math.min(1, dt * 3.4);
  const targetPitch = (input.pitch || 0) * FLIGHT.maxPitch;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 2.6 * authority);

  plane.stalled = plane.airborne && plane.speed < FLIGHT.stallSpeed;
  if (plane.stalled) {
    plane.pitch += (-0.34 - plane.pitch) * Math.min(1, dt * 1.8); // nose drops
    plane.bank += Math.sin(performanceNow() * 0.011) * dt * 0.35; // wing rock
  }
  if (turbulence > 0) {
    plane.bank += Math.sin(performanceNow() * 0.017) * dt * turbulence * 1.6;
    plane.pitch += Math.cos(performanceNow() * 0.013) * dt * turbulence * 0.7;
  }

  // Bank turns the aeroplane; steeper bank at lower speed turns tighter.
  if (plane.airborne) {
    const turnRate = Math.tan(clamp(plane.bank, -1.1, 1.1)) * 9.81
      / Math.max(plane.speed, 26);
    plane.heading = wrapAngle(plane.heading + clamp(turnRate, -0.85, 0.85) * dt);
  }

  // --- energy: thrust, drag, gravity along the flight path ----------------
  const thrust = plane.throttle * 26;
  const drag = 0.0038 * plane.speed * plane.speed + (plane.airborne ? 0 : 2.2);
  const gravityAlongPath = plane.airborne ? -Math.sin(plane.pitch) * 17 : 0;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityAlongPath) * dt, 0, 128);
  plane.overspeed = plane.speed > FLIGHT.maxSpeed;

  // --- vertical motion ------------------------------------------------------
  const groundHere = terrainHeightAt(plane.x, plane.z);
  if (!plane.airborne) {
    plane.verticalSpeed = 0;
    plane.y = groundHere + 2.2;
    if (plane.speed >= FLIGHT.rotateSpeed && plane.pitch > 0.1) {
      plane.airborne = true;
      plane.verticalSpeed = 3.5;
      events.liftedOff = true;
    }
  } else {
    const liftSink = plane.stalled ? -9.5
      : plane.speed < FLIGHT.rotateSpeed ? -(FLIGHT.rotateSpeed - plane.speed) * 0.45 : 0;
    plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed * 0.82 + liftSink;
    plane.y += plane.verticalSpeed * dt;
    if (plane.y > FLIGHT.ceiling) { plane.y = FLIGHT.ceiling; plane.pitch = Math.min(plane.pitch, 0); }
  }

  // --- ground track: airspeed along heading plus wind drift ----------------
  const driftScale = plane.airborne ? 1 : 0; // brakes hold on the ground
  plane.x += (Math.sin(plane.heading) * plane.speed + wind.x * driftScale) * dt;
  plane.z += (Math.cos(plane.heading) * plane.speed + wind.z * driftScale) * dt;

  // Keep the play area honest: soft turn-back warning handled by missions.
  const range = Math.hypot(plane.x, plane.z);
  if (range > 3400) {
    plane.x *= 3400 / range; plane.z *= 3400 / range;
    events.outOfBounds = true;
  }

  // --- fuel, propeller, shake ----------------------------------------------
  if (plane.throttle > 0 && plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - FLIGHT.fuelBurnPerSecond * (0.25 + plane.throttle) * dt);
  }
  plane.propAngle += dt * (4 + plane.throttle * 46 + plane.speed * 0.12);
  plane.shake = (plane.stalled ? 0.7 : 0) + (plane.overspeed ? 0.5 : 0) + turbulence * 0.8;

  // --- touchdown / crash -----------------------------------------------------
  if (plane.airborne) {
    const ground = terrainHeightAt(plane.x, plane.z);
    // Only judge a touchdown while actually descending — the step right
    // after lift-off still has y == ground + gear height.
    if (plane.y <= ground + 2.2 && plane.verticalSpeed < 0.6) {
      plane.y = ground + 2.2;
      const verdict = judgeLanding(plane, ground);
      events.touchedDown = verdict;
      if (verdict.crashed) events.crashed = verdict;
      else {
        plane.airborne = false;
        plane.pitch = 0; plane.bank *= 0.3;
        if (verdict.scraped) events.scraped = verdict;
      }
    }
  } else if (!isOnRunway(plane.x, plane.z) && plane.speed > 14
      && terrainHeightAt(plane.x, plane.z) < 3) {
    events.crashed = { crashed: true, reason: 'Ran off the runway into the sea' };
  }
  return events;
}

// The landing judge: sink rate, alignment with the strip, speed and bank
// decide butter / firm / rough / crash. Used for scoring and the debrief.
export function judgeLanding(plane, groundHeight) {
  const onStrip = isOnRunway(plane.x, plane.z);
  const stripAlignment = Math.abs(Math.sin(plane.heading)); // 0 = along runway
  const sink = -plane.verticalSpeed;
  const detail = {
    sink: Math.round(sink * 10) / 10, bank: Math.round(plane.bank * 100) / 100,
    alignment: Math.round(stripAlignment * 100) / 100,
    x: Math.round(plane.x), z: Math.round(plane.z), speed: Math.round(plane.speed),
  };
  const verdict = judgeLandingInner(plane, groundHeight, onStrip, stripAlignment, sink);
  return { ...verdict, detail };
}

function judgeLandingInner(plane, groundHeight, onStrip, stripAlignment, sink) {
  if (groundHeight < 3) {
    return { crashed: true, quality: 'DITCHED', reason: 'Splashed down in the sea', score: 0 };
  }
  if (!onStrip) {
    if (sink > 7 || plane.speed > 62) {
      return { crashed: true, quality: 'CRASH', reason: 'Hit rough ground too fast', score: 0 };
    }
    return { crashed: false, scraped: true, quality: 'ROUGH FIELD', reason: 'Bounced across rough ground', score: 120 };
  }
  if (sink > 8.5 || stripAlignment > 0.55 || Math.abs(plane.bank) > 0.75) {
    return { crashed: true, quality: 'CRASH', reason: 'Hard arrival on the strip', score: 0 };
  }
  if (sink <= 1.6 && stripAlignment <= 0.12 && plane.speed <= 52) {
    return { crashed: false, quality: 'BUTTER', reason: 'Silk-smooth touchdown', score: 1500 };
  }
  if (sink <= 3.2 && stripAlignment <= 0.3) {
    return { crashed: false, quality: 'SMOOTH', reason: 'A tidy island landing', score: 1000 };
  }
  return { crashed: false, scraped: sink > 5, quality: 'FIRM', reason: 'Firm, but the gear held', score: 550 };
}

// performance.now is unavailable in some headless harnesses; fall back safely.
function performanceNow() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
