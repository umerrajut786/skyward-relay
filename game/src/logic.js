// Flight model and mission rules for Skyward Relay. Pure and DOM-free so
// Node tests can fly whole sorties: take off from Runway 36, thread the
// eight relay rings in order over river, lake, ridge and town, then land
// back on the strip before the fuel runs dry. Terrain, stall, overspeed
// and a heavy arrival all end the flight honestly.
import { buildCourse, buildScenery, terrainHeight, onRunway, RUNWAY, WORLD_RADIUS } from './world.js';
import { clamp, wrapAngle } from './random.js';

export const STALL_SPEED = 30;      // m/s
export const ROTATE_SPEED = 44;     // m/s to lift off
export const MAX_SPEED = 118;       // m/s, airframe limit
export const START_FUEL = 100;

export function createGame(seed = 7) {
  return {
    seed, phase: 'menu', // menu | flying | landed | crashed | finished
    view: 'chase',       // chase | cockpit
    x: RUNWAY.x, y: terrainHeight(RUNWAY.x, 170) + 3, z: 170,
    heading: 0, pitch: 0, roll: 0, speed: 0, throttle: 0, vspeed: 0,
    grounded: true, gear: true, fuel: START_FUEL, time: 0,
    rings: buildCourse(seed), scenery: buildScenery(seed),
    nextRing: 0, score: 0, message: '', messageT: 0, warning: '',
    prevRingSide: null, bestCombo: 0, combo: 0, paused: false,
    outcome: '', shake: 0,
  };
}

export const forward = (heading) => ({ x: Math.sin(heading), z: -Math.cos(heading) });
export const altitudeAgl = (g) => g.y - terrainHeight(g.x, g.z);
export const headingDeg = (g) => ((g.heading * 180 / Math.PI) % 360 + 360) % 360;

export function startFlight(g) {
  if (g.phase === 'menu') {
    g.phase = 'flying';
    g.message = 'FULL THROTTLE — ROTATE AT 85 KT';
    g.messageT = 4;
  }
  return g;
}

function crash(g, why) {
  g.phase = 'crashed'; g.outcome = why; g.shake = 1;
  g.message = why; g.messageT = 99;
}

function checkRing(g, px, py, pz) {
  const ring = g.rings[g.nextRing];
  if (!ring) return;
  const f = forward(ring.heading);
  const side = (g.x - ring.x) * f.x + (g.z - ring.z) * f.z;
  const prev = (px - ring.x) * f.x + (pz - ring.z) * f.z;
  if (prev < 0 && side >= 0) {
    // Where the flight path pierced the ring plane.
    const t = -prev / (side - prev || 1);
    const ix = px + (g.x - px) * t, iy = py + (g.y - py) * t, iz = pz + (g.z - pz) * t;
    const radial = Math.hypot(ix - ring.x, iy - ring.y, iz - ring.z);
    if (radial <= ring.radius) {
      const centred = 1 - radial / ring.radius;
      g.combo += 1; g.bestCombo = Math.max(g.bestCombo, g.combo);
      const points = Math.round(400 + 600 * centred + 50 * g.combo);
      g.score += points;
      g.nextRing += 1;
      g.message = g.nextRing >= g.rings.length
        ? `RELAY COMPLETE +${points} — LAND ON RUNWAY 36`
        : `${ring.name.toUpperCase()} +${points} — RING ${g.nextRing + 1} OF ${g.rings.length}`;
      g.messageT = 3.5;
    } else if (radial <= ring.radius * 2.4) {
      g.combo = 0;
      g.message = `MISSED ${ring.name.toUpperCase()} — CIRCLE BACK THROUGH IT`;
      g.messageT = 3;
    }
  }
}

/**
 * Advance the flight. input: { pitch, roll } in -1..1 (pitch + = nose up),
 * throttleDelta -1..1 per second, brake boolean.
 */
export function step(g, input = {}, dt = 1 / 60) {
  if (g.phase !== 'flying' || g.paused) return g;
  dt = clamp(dt, 0, 0.05);
  g.time += dt;
  if (g.messageT > 0) g.messageT -= dt;
  g.shake = Math.max(0, g.shake - dt * 2);
  const pitchIn = clamp(input.pitch || 0, -1, 1);
  const rollIn = clamp(input.roll || 0, -1, 1);
  g.throttle = clamp(g.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
  if (g.fuel <= 0) g.throttle = 0;
  g.fuel = Math.max(0, g.fuel - dt * (0.25 + g.throttle * 0.85));

  const px = g.x, py = g.y, pz = g.z;

  if (g.grounded) {
    // Take-off / landing roll on the strip.
    const accel = g.throttle * 13 - g.speed * 0.045 - (input.brake ? 9 : 0);
    g.speed = clamp(g.speed + accel * dt, 0, MAX_SPEED);
    const f = forward(g.heading);
    g.x += f.x * g.speed * dt; g.z += f.z * g.speed * dt;
    g.heading += rollIn * dt * 0.12 * clamp(g.speed / 30, 0, 1);
    g.pitch += ((pitchIn > 0.25 && g.speed > ROTATE_SPEED ? 0.16 : 0) - g.pitch) * dt * 3;
    g.roll += (0 - g.roll) * dt * 4;
    g.y = terrainHeight(g.x, g.z) + 3;
    g.vspeed = 0;
    if (g.speed > ROTATE_SPEED && pitchIn > 0.25) {
      g.grounded = false; g.gear = false;
      g.message = 'AIRBORNE — CLIMB TO RING 1, RIVER GATE';
      g.messageT = 3.5;
    } else if (!onRunway(g.x, g.z) && g.speed > 18) {
      crash(g, 'RAN OFF THE STRIP — THE RELAY ENDS IN THE GRASS');
    } else if (g.phase === 'flying' && g.nextRing >= g.rings.length && g.speed < 2 && g.time > 20) {
      g.phase = 'finished';
      const fuelBonus = Math.round(g.fuel * 12);
      const timeBonus = Math.max(0, Math.round(2400 - g.time * 4));
      g.score += fuelBonus + timeBonus + 1500;
      g.outcome = `Relay flown and landed. Fuel bonus ${fuelBonus}, time bonus ${timeBonus}.`;
      g.message = 'RELAY COMPLETE — WELCOME HOME';
      g.messageT = 99;
    }
    return g;
  }

  // Airborne: bank turns, pitch climbs, throttle and gravity trade speed.
  const authority = clamp(g.speed / 55, 0.25, 1.15);
  g.roll += (rollIn * 1.05 - g.roll) * dt * 3.2;
  g.pitch = clamp(g.pitch + pitchIn * dt * 0.85 * authority - g.pitch * dt * 0.35, -0.62, 0.58);
  if (g.speed < STALL_SPEED) g.pitch = clamp(g.pitch - dt * 0.9, -0.62, 0.58); // nose drops
  g.heading = wrapAngle(g.heading + Math.tan(g.roll) * 9.81 / Math.max(g.speed, 24) * dt * 1.35);

  const thrust = g.throttle * 15.5;
  const drag = 0.0016 * g.speed * g.speed + Math.abs(g.roll) * 2.2;
  g.speed = clamp(g.speed + (thrust - drag - Math.sin(g.pitch) * 9.81) * dt, 8, MAX_SPEED + 22);
  if (input.brake) g.speed = clamp(g.speed - 11 * dt, 8, MAX_SPEED + 22);
  g.gear = g.speed < 58;

  const f = forward(g.heading);
  const climb = Math.sin(g.pitch) * g.speed * (g.speed < STALL_SPEED ? 0.35 : 1)
    - (g.speed < STALL_SPEED ? (STALL_SPEED - g.speed) * 0.55 : 0);
  g.vspeed = climb;
  g.x += f.x * Math.cos(g.pitch) * g.speed * dt;
  g.z += f.z * Math.cos(g.pitch) * g.speed * dt;
  g.y += climb * dt;
  g.y = Math.min(g.y, 1500);

  checkRing(g, px, py, pz);

  // Warnings, in the order a pilot would want them.
  const agl = altitudeAgl(g);
  g.warning =
    g.speed > MAX_SPEED ? 'OVERSPEED — THROTTLE BACK' :
    g.speed < STALL_SPEED + 4 ? 'STALL — NOSE DOWN, ADD POWER' :
    agl < 55 && g.vspeed < -6 ? 'TERRAIN — PULL UP' :
    g.fuel < 14 ? 'FUEL LOW — HEAD FOR THE STRIP' :
    Math.hypot(g.x, g.z + 1400) > WORLD_RADIUS ? 'TURN BACK — EDGE OF THE VALLEY' : '';

  // Ground contact.
  const ground = terrainHeight(g.x, g.z) + 3;
  if (g.y <= ground) {
    const gentle = g.vspeed > -7 && Math.abs(g.roll) < 0.32 && g.pitch > -0.22;
    if (onRunway(g.x, g.z) && gentle && Math.abs(wrapAngle(g.heading)) < 0.5) {
      g.y = ground; g.grounded = true; g.pitch = 0; g.roll = 0;
      g.message = g.nextRing >= g.rings.length
        ? 'TOUCHDOWN — BRAKE TO A STOP TO FINISH'
        : 'TOUCH-AND-GO — THE RELAY STILL WAITS';
      g.messageT = 3.5;
      if (g.nextRing >= g.rings.length) g.score += 0; // finish bonus on stop
    } else if (onRunway(g.x, g.z)) {
      crash(g, 'HEAVY ARRIVAL ON THE STRIP — GEAR COLLAPSED');
    } else {
      crash(g, g.vspeed < -14 ? 'FLEW INTO THE TERRAIN' : 'FORCED LANDING IN ROUGH COUNTRY');
    }
  }
  return g;
}

/** Distance and bearing to the next objective (ring, then runway). */
export function objective(g) {
  const ring = g.rings[g.nextRing];
  const target = ring || { x: RUNWAY.x, y: 60, z: -180, name: 'Runway 36' };
  const dx = target.x - g.x, dz = target.z - g.z;
  return {
    ...target,
    distance: Math.hypot(dx, target.y - g.y, dz),
    bearing: Math.atan2(dx, -dz),
    isRunway: !ring,
  };
}

export const knots = (g) => g.speed * 1.944;
export const feet = (g) => g.y * 3.281;
