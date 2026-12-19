// Screenshot scenes (?shot=cover|cockpit|bank|landing): genuine mid-flight
// states of a real sortie — the aircraft placed on approach to a real ring
// or the runway, instruments live, rendered by the normal renderer.
import { createGame, startFlight, forward } from './logic.js';

function beforeRing(g, index, dist, roll, view = 'chase') {
  const ring = g.rings[index];
  const f = forward(ring.heading);
  g.x = ring.x - f.x * dist; g.z = ring.z - f.z * dist; g.y = ring.y - 18;
  g.heading = ring.heading; g.pitch = 0.02; g.roll = roll;
  g.speed = 74; g.throttle = 0.72; g.grounded = false; g.gear = false;
  g.view = view; g.nextRing = index; g.score = index * 920; g.time = 42 + index * 55;
  g.fuel = 100 - index * 9; g.combo = index;
  return g;
}

export function shotScene(name, seed = 7) {
  const g = startFlight(createGame(Number(seed) || 7));
  if (name === 'cockpit') {
    beforeRing(g, 2, 520, 0.34, 'cockpit');
    g.message = 'LAKE MIRROR AHEAD — INSTRUMENTS LIT, GEAR UP';
    g.messageT = 99;
  } else if (name === 'bank') {
    beforeRing(g, 5, 500, -0.72);
    g.message = 'RIDGE RETURN — BANKING BACK TOWARD TOWN';
    g.messageT = 99;
  } else if (name === 'landing') {
    g.x = 78; g.z = 660; g.y = 86; g.heading = -0.11; g.pitch = -0.07; g.roll = 0.06;
    g.speed = 47; g.throttle = 0.24; g.grounded = false; g.gear = true;
    g.nextRing = g.rings.length; g.score = 7840; g.time = 402; g.fuel = 31; g.combo = 8;
    g.vspeed = -3.4;
    g.message = 'FINAL — RUNWAY 36 AHEAD, GEAR DOWN, LAND GENTLY';
    g.messageT = 99;
  } else { // cover: climbing out over the river toward Ring 1
    beforeRing(g, 0, 460, -0.14);
    g.y = 178; g.pitch = 0.09;
    g.message = 'RING 1 · RIVER GATE — FLY THROUGH THE GOLD RING';
    g.messageT = 99;
  }
  return g;
}
