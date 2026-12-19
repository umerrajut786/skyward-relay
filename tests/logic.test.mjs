// Fly whole sorties in Node: take-off, ring threading, stall, crash,
// landing and the finished relay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, startFlight, step, forward, objective, STALL_SPEED } from '../game/src/logic.js';
import { buildCourse, terrainHeight, onRunway, RUNWAY } from '../game/src/world.js';

const DT = 1 / 60;
function fly(g, input, seconds) {
  for (let t = 0; t < seconds; t += DT) step(g, input, DT);
  return g;
}
function airborne(seed = 7) {
  const g = startFlight(createGame(seed));
  g.grounded = false; g.gear = false;
  g.x = 0; g.y = 320; g.z = -600; g.speed = 72; g.throttle = 0.75;
  return g;
}

test('same seed builds the same eight-ring course over real terrain', () => {
  assert.deepEqual(buildCourse(7), buildCourse(7));
  assert.equal(buildCourse(7).length, 8);
  assert.notDeepEqual(buildCourse(7), buildCourse(8));
  // Runway is level, lake is water-low, rim is mountain-high.
  assert.ok(Math.abs(terrainHeight(0, -200) - 18) < 1);
  assert.ok(terrainHeight(1500, -2700) < 6);
  assert.ok(terrainHeight(3400, -1400) > 260);
  assert.ok(onRunway(0, 0) && !onRunway(80, 0));
});

test('full throttle and rotation lift off the strip', () => {
  const g = startFlight(createGame(7));
  fly(g, { throttleDelta: 1 }, 2);
  assert.equal(g.throttle, 1);
  fly(g, { pitch: 1 }, 14);
  assert.equal(g.grounded, false, 'airborne after rotate');
  assert.ok(g.y > terrainHeight(g.x, g.z) + 10);
  assert.equal(g.phase, 'flying');
});

test('flying through the next ring scores and advances the relay', () => {
  const g = airborne();
  const ring = g.rings[0];
  const f = forward(ring.heading);
  g.x = ring.x - f.x * 300; g.z = ring.z - f.z * 300; g.y = ring.y;
  g.heading = ring.heading; g.pitch = 0;
  fly(g, {}, 6);
  assert.equal(g.nextRing, 1);
  assert.ok(g.score >= 400);
  assert.equal(objective(g).name, g.rings[1].name);
});

test('missing a ring wide does not advance the relay', () => {
  const g = airborne();
  const ring = g.rings[0];
  const f = forward(ring.heading);
  g.x = ring.x - f.x * 300 + 260; g.z = ring.z - f.z * 300; g.y = ring.y + 200;
  g.heading = ring.heading;
  fly(g, {}, 6);
  assert.equal(g.nextRing, 0);
});

test('banking turns the aircraft and slow flight stalls', () => {
  const g = airborne();
  const before = g.heading;
  fly(g, { roll: 1 }, 3);
  assert.ok(Math.abs(g.heading - before) > 0.25, 'banked turn changes heading');
  const slow = airborne();
  slow.speed = STALL_SPEED - 6; slow.throttle = 0; slow.pitch = 0.3;
  fly(slow, { pitch: 1 }, 2.5);
  assert.match(slow.warning + slow.message, /STALL|TERRAIN/);
  assert.ok(slow.vspeed < 2, 'stalled aircraft sinks');
});

test('gentle touchdown on the strip rolls out; terrain impact crashes', () => {
  const g = airborne();
  g.nextRing = g.rings.length;
  g.x = 0; g.z = 700; g.y = 90; g.heading = 0; g.speed = 46; g.throttle = 0.2; g.pitch = -0.05;
  for (let t = 0; t < 30 && !g.grounded && g.phase === 'flying'; t += DT) {
    step(g, { pitch: g.y < 40 ? 0.35 : -0.15, throttleDelta: -0.2 }, DT);
  }
  assert.equal(g.grounded, true, `landed (phase ${g.phase}, y ${g.y})`);
  fly(g, { brake: true, throttleDelta: -1 }, 25);
  assert.equal(g.phase, 'finished');
  assert.ok(g.score > 1500);

  const bad = airborne();
  bad.y = terrainHeight(1500, -2700) + 30; bad.x = 1500; bad.z = -2700;
  bad.pitch = -0.55; bad.speed = 90;
  fly(bad, { pitch: -1 }, 4);
  assert.equal(bad.phase, 'crashed');
});

test('running off the strip at speed ends the flight', () => {
  const g = startFlight(createGame(7));
  g.speed = 40; g.heading = 1.2; // veer off sideways
  fly(g, { throttleDelta: 1 }, 4);
  assert.equal(g.phase, 'crashed');
});

test('objective falls back to Runway 36 after the last ring', () => {
  const g = airborne();
  g.nextRing = g.rings.length;
  const obj = objective(g);
  assert.equal(obj.isRunway, true);
  assert.equal(obj.x, RUNWAY.x);
  assert.ok(obj.distance > 0);
});
