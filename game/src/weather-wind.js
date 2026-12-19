// Living weather: the signature shifting wind of Cincin Angin.
// Every ~25 seconds the wind swings to a new direction and strength, the
// HUD arrow announces it, and the drift is real in the flight model.
// The storm cell north-east adds turbulence and hull damage inside it.

import { clamp, lerp, wrapAngle } from './config.js';
import { STORM_CELL } from './island-world.js';

export function createWeather() {
  return {
    direction: 0.7,          // rad, direction the wind blows TOWARD
    speed: 5,                // m/s
    targetDirection: 0.7,
    targetSpeed: 5,
    shiftTimer: 18,
    gustPhase: 0,
    lightning: 0,
    announcement: '',
    announcementTimer: 0,
  };
}

const COMPASS_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function compassName(headingRad) {
  const deg = ((headingRad * 180 / Math.PI) % 360 + 360) % 360;
  return COMPASS_NAMES[Math.round(deg / 45) % 8];
}

export function updateWeather(weather, plane, dt, random = Math.random) {
  weather.shiftTimer -= dt;
  if (weather.shiftTimer <= 0) {
    weather.shiftTimer = 20 + random() * 14;
    weather.targetDirection = wrapAngle(weather.targetDirection + (random() - 0.5) * 2.4);
    weather.targetSpeed = 3 + random() * 10;
    weather.announcement = `Wind shifting — now blowing to the ${compassName(weather.targetDirection)}`;
    weather.announcementTimer = 4;
  }
  const turn = wrapAngle(weather.targetDirection - weather.direction);
  weather.direction = wrapAngle(weather.direction + turn * Math.min(1, dt * 0.25));
  weather.speed = lerp(weather.speed, weather.targetSpeed, Math.min(1, dt * 0.25));
  weather.gustPhase += dt * 1.7;
  weather.announcementTimer = Math.max(0, weather.announcementTimer - dt);

  const gust = 1 + Math.sin(weather.gustPhase) * 0.22 + Math.sin(weather.gustPhase * 2.7) * 0.1;
  const wind = {
    x: Math.sin(weather.direction) * weather.speed * gust,
    z: Math.cos(weather.direction) * weather.speed * gust,
    speed: weather.speed * gust,
    direction: weather.direction,
  };

  // Storm cell: turbulence + damage + lightning when the plane is inside.
  const stormDistance = Math.hypot(plane.x - STORM_CELL.x, plane.z - STORM_CELL.z);
  const inStorm = plane.airborne && stormDistance < STORM_CELL.radius
    && Math.abs(plane.y - STORM_CELL.y) < 260;
  weather.inStorm = inStorm;
  weather.stormProximity = clamp(1 - stormDistance / (STORM_CELL.radius * 2.2), 0, 1);
  if (inStorm) {
    plane.hull = Math.max(0, plane.hull - dt * 1.5);
    if (random() < dt * 0.7) weather.lightning = 0.14;
  }
  weather.lightning = Math.max(0, weather.lightning - dt);
  return { wind, turbulence: inStorm ? 0.85 : weather.stormProximity * 0.12 };
}
