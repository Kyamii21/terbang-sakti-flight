// Terbang Sakti — Cincin Angin: game glue.
// Chase-view island flight: take off, thread 8 golden rings in shifting
// wind, drop a package by the lighthouse at sunset, land home before the
// fuel runs dry. Keyboard, mouse-drag and touch all fly the same plane.
// ?shot=1..4 freezes four composed states for screenshots; ?demo=1 lets
// the autopilot fly; ?autotest=1 simulates a full sortie headlessly.

import { VIEW, clamp, wrapAngle, makeSeededRandom } from './config.js';
import { RUNWAY, LIGHTHOUSE, RING_COURSE, resetWorldPickups } from './island-world.js';
import { createAircraft, updateFlightPhysics } from './flight-physics.js';
import { createWeather, updateWeather } from './weather-wind.js';
import { createMissionState, updateMissions, currentTarget } from './missions.js';
import { createInput } from './input-controls.js';
import { createAudioEngine } from './audio-engine.js';
import { drawWorld } from './terrain-render.js';
import { drawChaseAircraft, drawAircraftShadow } from './aircraft-render.js';
import { drawHud } from './hud-instruments.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const demoMode = params.has('demo');

const audio = createAudioEngine();
let state;

function freshState() {
  resetWorldPickups();
  return {
    plane: createAircraft(),
    weather: createWeather(),
    mission: createMissionState(),
    input: null,
    time: 0,
    dayPhase: 0,
    paused: false,
    started: false,
    muted: false,
    rng: makeSeededRandom(params.has('autotest') ? 99 : (Date.now() % 100000)),
    landingStage: 0,
  };
}

function restart() {
  const keepInput = state?.input;
  state = freshState();
  state.input = keepInput;
  if (shotMode) applyShotState(state, shotMode);
}

state = freshState();
state.input = createInput(canvas, {
  onFirstGesture: () => { state.started = true; audio.start(); },
  onPause: () => { if (!shotMode) state.paused = !state.paused; },
  onRestart: () => { if (!shotMode) restart(); },
  onMute: () => { state.muted = audio.toggleMute(); },
  isFinished: () => state.mission.finished,
});
if (shotMode) applyShotState(state, shotMode);

// One simulation step: weather → controls/autopilot → physics → missions.
function stepSimulation(dt) {
  const { plane, mission, weather } = state;
  const { wind, turbulence } = updateWeather(weather, plane, dt, state.rng);
  let control;
  if (demoMode || state.autopilot) {
    control = autopilotControl(state);
  } else {
    const polled = state.input.poll();
    control = {
      pitch: polled.pitch, bank: polled.bank,
      throttleDelta: polled.throttleDelta,
      throttleSet: polled.throttleSetDelta
        ? clamp(plane.throttle + polled.throttleSetDelta, 0, 1) : undefined,
    };
  }
  const events = updateFlightPhysics(plane, control, wind, dt, turbulence);
  const drop = state.autopilotDrop || state.input.consumeDrop();
  state.autopilotDrop = false;
  const cues = updateMissions(mission, plane, events, dt, drop);
  for (const cue of cues) audio.cue(cue);
  if (events.liftedOff) state.started = true;
  // Sunset arrives for the lighthouse delivery and deepens for landing.
  const targetPhase = mission.index >= 3 ? 1.5 : mission.index >= 2 ? 1.15 : 0;
  state.dayPhase += clamp(targetPhase - state.dayPhase, -dt * 0.05, dt * 0.05);
  state.time += dt;
  audio.update(plane, dt);
}

// Deterministic autopilot: flies the whole sortie for demo + autotest.
function autopilotControl(s) {
  const { plane, mission } = s;
  if (mission.finished) return { pitch: 0, bank: 0, throttleSet: 0 };
  if (!plane.airborne && mission.index === 0) {
    return { pitch: plane.speed > 35 ? 0.6 : 0, bank: 0, throttleSet: 1 };
  }
  if (!plane.airborne) {
    // Rollout on the strip finishes the sortie; anywhere else, go around:
    // throttle up, lift off and fly the approach again.
    if (mission.index === 3) return { pitch: 0, bank: 0, throttleSet: 0 }; // rollout to a stop
    if (plane.speed < 12) s.landingStage = 0;
    return { pitch: plane.speed > 35 ? 0.6 : 0, bank: 0, throttleSet: 1 };
  }
  let target = currentTarget(mission, plane);
  if (mission.index === 3) {
    // Two-stage arrival: join the approach gate first, then final.
    const gate = { x: 0, y: 145, z: RUNWAY.zMin - 700 };
    if (s.landingStage === 0 && Math.hypot(plane.x - gate.x, plane.z - gate.z) < 300) {
      s.landingStage = 1;
    }
    if (s.landingStage === 1 && plane.z > RUNWAY.zMax + 60) s.landingStage = 0; // overshoot: go around
    target = s.landingStage === 0 ? gate
      : { x: RUNWAY.x, y: RUNWAY.elevation + 2, z: RUNWAY.zMin + 90 };
  }
  const dx = target.x - plane.x, dz = target.z - plane.z;
  const dist = Math.hypot(dx, dz);
  const rel = wrapAngle(Math.atan2(dx, dz) - plane.heading);
  let bank = clamp(rel * 1.5, -1, 1);
  let targetY = target.y;
  let targetSpeed = mission.index === 1 ? 70 : 64;
  if (mission.index === 1 && dist < 420) targetSpeed = 57; // tighter turn onto the ring
  if (Math.abs(rel) > 1.1) targetSpeed = Math.min(targetSpeed, 54);

  if (mission.index === 2) {
    const lightDist = Math.hypot(plane.x - LIGHTHOUSE.x, plane.z - LIGHTHOUSE.z);
    if (mission.packageReady && lightDist < 275 && Math.abs(rel) < 0.45) {
      s.autopilotDrop = true;
    }
    targetY = 195;
  }
  if (mission.index === 3) {
    const aimZ = RUNWAY.zMin + 90;
    if (s.landingStage === 1) {
      targetY = RUNWAY.elevation + 2 + clamp((aimZ - plane.z) * 0.11, 0, 120);
      targetSpeed = plane.y < RUNWAY.elevation + 26 ? 38 : 44;
      bank = clamp(rel * 1.6 - plane.x * 0.006, -0.8, 0.8);
      if (plane.y < RUNWAY.elevation + 3.6 && plane.z > RUNWAY.zMin - 200) {
        return { pitch: 0.1, bank: bank * 0.15, throttleSet: 0 }; // brief flare
      }
    } else {
      targetSpeed = 54;
    }
  }
  let pitch = clamp((targetY - plane.y) / 85, -0.72, 0.72);
  if (mission.index === 3 && s.landingStage === 1) {
    // Feed-forward descent so the plane tracks the glidepath instead of
    // floating a constant margin above it and landing long.
    pitch = clamp((targetY - plane.y) / 55 - 0.2, -0.72, 0.5);
  }
  if (plane.speed < 40 && mission.index !== 3) pitch = Math.min(pitch, -0.15);
  if (dist < 130 && mission.index === 1) bank = clamp(rel * 1.8, -1, 1); // commit to the ring
  const throttleSet = clamp(plane.throttle + (targetSpeed - plane.speed) * 0.006, 0, 1);
  return { pitch, bank, throttleSet };
}

// Four composed, deterministic states for screenshots (?shot=1..4).
function applyShotState(s, shot) {
  const { plane, mission, weather } = s;
  s.started = true;
  const passRings = (n) => {
    RING_COURSE.forEach((ring, i) => { ring.passed = i < n; });
    mission.ringsDone = n;
  };
  if (shot === '1' || shot === 'cover') {
    // Cover: chase view over the home strip, golden ring dead ahead,
    // runway below, town and Palma island beyond, full lit HUD.
    Object.assign(plane, { x: -26, y: 138, z: -190, heading: 0.07, pitch: 0.05, bank: -0.12, speed: 63, throttle: 0.72, fuel: 82, hull: 100, airborne: true });
    mission.index = 1; mission.score = 1250; mission.elapsed = 74; mission.combo = 2;
    passRings(0);
    s.dayPhase = 0;
    weather.direction = 0.8; weather.speed = 6;
  } else if (shot === '2' || shot === 'storm') {
    // Storm cell + rain beside the ring line, hull and fuel spent.
    Object.assign(plane, { x: 150, y: 235, z: 620, heading: 1.2, pitch: 0.02, bank: 0.42, speed: 66, throttle: 0.8, fuel: 47, hull: 74, airborne: true });
    mission.index = 1; mission.score = 3400; mission.elapsed = 138; mission.combo = 3;
    passRings(2);
    s.dayPhase = 0.22;
    weather.direction = 2.4; weather.speed = 11; weather.inStorm = false;
  } else if (shot === '3' || shot === 'landing') {
    // Sunset final approach: runway 36 ahead, edge lights lit, gear down.
    Object.assign(plane, { x: 6, y: 50, z: -470, heading: 0.01, pitch: -0.1, bank: 0.03, speed: 42, throttle: 0.3, fuel: 33, hull: 88, airborne: true });
    mission.index = 3; mission.score = 6150; mission.elapsed = 224;
    passRings(8);
    s.dayPhase = 1.28;
    weather.direction = -0.5; weather.speed = 4;
  } else {
    // Dusk lighthouse delivery: beam sweeping, target ring glowing.
    Object.assign(plane, { x: -110, y: 218, z: -660, heading: 2.18, pitch: 0.03, bank: -0.3, speed: 58, throttle: 0.62, fuel: 57, hull: 92, airborne: true });
    mission.index = 2; mission.score = 5250; mission.elapsed = 186;
    passRings(8);
    s.dayPhase = 1.55;
    weather.direction = 1.6; weather.speed = 7;
  }
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed;
}

function render() {
  const cam = drawWorld(ctx, state);
  drawAircraftShadow(ctx, cam, state.plane);
  drawChaseAircraft(ctx, state.plane, state.time, state.dayPhase);
  // Gentle vignette for depth.
  const vig = ctx.createRadialGradient(W2(), 400, 430, W2(), 400, 880);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,18,30,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawHud(ctx, state, cam);
  if (state.muted) {
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eaf7ff';
    ctx.fillText('MUTED (M)', VIEW.width - 24, VIEW.height - 16);
  }
}
const W2 = () => VIEW.width / 2;

let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  if (shotMode) {
    state.time += dt; // water, prop and lights stay alive; flight frozen
    state.plane.propAngle += dt * 30;
  } else if (!state.paused) {
    // Fixed substeps keep the flight model stable at any refresh rate.
    let remaining = dt;
    while (remaining > 0) {
      const step = Math.min(remaining, 1 / 60);
      stepSimulation(step);
      remaining -= step;
    }
  }
  render();
  requestAnimationFrame(frame);
}

// Headless full-sortie test: ?autotest=1 flies with the autopilot at
// 30 Hz until the mission resolves, then publishes the result to the DOM.
if (params.has('autotest')) {
  state.autopilot = true;
  let steps = 0;
  const trace = [];
  while (!state.mission.finished && steps < 30 * 420) {
    stepSimulation(1 / 30);
    steps++;
    if (steps % 900 === 0) {
      const p = state.plane;
      trace.push(`${Math.round(state.mission.elapsed)}s m${state.mission.index} (${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}) hdg${Math.round(p.heading * 57.3)} spd${Math.round(p.speed)} stage${state.landingStage}`);
    }
  }
  const result = {
    finished: state.mission.finished,
    won: state.mission.won,
    grade: state.mission.grade,
    score: state.mission.score,
    rings: state.mission.ringsDone,
    missionIndex: state.mission.index,
    elapsed: Math.round(state.mission.elapsed),
    fuel: Math.round(state.plane.fuel),
    hull: Math.round(state.plane.hull),
    landing: state.mission.landing?.quality || null,
    landingDetail: state.mission.landing?.detail || null,
    landingReason: state.mission.landing?.reason || null,
    steps,
    trace,
  };
  document.title = `AUTOTEST ${JSON.stringify(result)}`;
  document.getElementById('status').textContent = `AUTOTEST ${JSON.stringify(result)}`;
  window.__autotestResult = result;
}

window.TerbangSakti = { get state() { return state; }, stepSimulation, restart };
requestAnimationFrame(frame);
