// The valley of Skyward Relay: a river plain with a runway, patchwork
// fields, a lakeside town, pine ridges and snow peaks, plus the eight
// relay rings of the course. Pure functions of (x, z) in metres:
// x east, z south (so north is -z), y up. Heading 0 is north.
import { mulberry32, clamp } from './random.js';

export const RUNWAY = { x: 0, zNear: 260, zFar: -640, halfWidth: 26, heading: 0 };
export const WORLD_RADIUS = 4300;
export const LAKE = { x: 1500, z: -2700, rx: 780, rz: 560 };
export const TOWN = { x: -980, z: -1950, r: 430 };

export const riverX = (z) => 520 * Math.sin(z / 1150) + 180 * Math.sin(z / 430 + 1.7);

function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Terrain height in metres at world (x, z). */
export function terrainHeight(x, z) {
  // Rolling plain.
  let h = 26 + 18 * Math.sin(x / 620 + 1.3) * Math.cos(z / 540)
        + 12 * Math.sin(x / 210 - z / 330) + 7 * Math.cos(z / 170 + x / 260);
  // Pine ridges rising east and west, snow peaks at the rim.
  const rim = Math.max(Math.abs(x) - 1900, Math.abs(z + 1400) - 2900, 0);
  h += Math.pow(rim / 30, 1.45) * (0.75 + 0.45 * Math.sin(z / 380 + x / 520));
  h += 90 * smoothstep(1500, 2600, Math.abs(x)) * (0.6 + 0.4 * Math.cos(z / 700));
  // River carves a blue ribbon through the plain.
  const rd = Math.abs(x - riverX(z));
  h = h * (0.25 + 0.75 * smoothstep(60, 340, rd)) + 2 * (1 - smoothstep(60, 340, rd));
  // The lake basin.
  const ld = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  h = h * smoothstep(0.72, 1.25, ld) + 1.5 * (1 - smoothstep(0.72, 1.25, ld));
  // Town terrace.
  const td = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = h * (0.35 + 0.65 * smoothstep(TOWN.r * 0.5, TOWN.r, td)) + 14 * (1 - smoothstep(TOWN.r * 0.5, TOWN.r, td));
  // Airfield flat: runway strip and apron are levelled to 18 m.
  const ax = Math.abs(x - RUNWAY.x);
  const inZ = z < RUNWAY.zNear + 320 && z > RUNWAY.zFar - 320;
  if (inZ) {
    const t = smoothstep(90, 420, ax);
    h = 18 * (1 - t) + h * t;
  }
  return h;
}

export const isWater = (x, z) => terrainHeight(x, z) < 5.5;
export const onRunway = (x, z) =>
  Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && z <= RUNWAY.zNear && z >= RUNWAY.zFar;

/** The eight relay rings: fly through each in order, then land. */
export function buildCourse(seed = 7) {
  const rng = mulberry32(seed * 7919 + 13);
  const base = [
    { x: 60, y: 205, z: -1050, heading: 0.05, name: 'River Gate' },
    { x: 620, y: 285, z: -1800, heading: 0.72, name: 'Pine Shelf' },
    { x: 1420, y: 330, z: -2550, heading: 0.85, name: 'Lake Mirror' },
    { x: 760, y: 265, z: -3450, heading: -0.65, name: 'North Turn' },
    { x: -380, y: 320, z: -3850, heading: -1.25, name: 'Snowline' },
    { x: -1280, y: 275, z: -3050, heading: -2.35, name: 'Ridge Return' },
    { x: -1020, y: 225, z: -2050, heading: 2.95, name: 'Town Bell' },
    { x: -340, y: 175, z: -1050, heading: 2.55, name: 'Home Straight' },
  ];
  return base.map((r, i) => ({
    ...r,
    x: r.x + (rng() - 0.5) * 60,
    y: r.y + (rng() - 0.5) * 24,
    radius: i === 7 ? 62 : 56,
    index: i,
  }));
}

/** Seeded clouds, town houses and a windsock, placed once per seed. */
export function buildScenery(seed = 7) {
  const rng = mulberry32(seed * 104729 + 5);
  const clouds = Array.from({ length: 46 }, () => ({
    x: (rng() - 0.5) * 7600, y: 640 + rng() * 320, z: -1400 + (rng() - 0.5) * 7600,
    r: 100 + rng() * 170, drift: 2 + rng() * 4,
  }));
  const houses = [];
  for (let i = 0; i < 64; i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * TOWN.r * 0.78;
    const x = TOWN.x + Math.cos(a) * d, z = TOWN.z + Math.sin(a) * d;
    houses.push({ x, z, w: 22 + rng() * 26, d: 20 + rng() * 24, h: 14 + rng() * 30, hue: rng() });
  }
  return { clouds, houses };
}
