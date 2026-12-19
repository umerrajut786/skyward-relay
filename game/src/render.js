// Chase and cockpit rendering for Skyward Relay: a projected polygon
// valley (river, lake, fields, town, pine ridges, snow rim), the runway
// with its markings and lights, glowing relay rings, a detailed aircraft
// in frame, and a full instrument HUD — compass, speed and altitude
// tapes, attitude, throttle, fuel, minimap and next-ring marker.
import { terrainHeight, isWater, riverX, RUNWAY, LAKE, TOWN } from './world.js';
import { altitudeAgl, headingDeg, knots, feet, objective } from './logic.js';
import { clamp, lerp, cellHash, wrapAngle } from './random.js';

const SKY_TOP = '#2e6fb7', SKY_MID = '#7db6e4', HAZE = [196, 222, 240];

function mix(c, t) { // blend rgb array toward haze
  return `rgb(${c.map((v, i) => Math.round(lerp(v, HAZE[i], t))).join(',')})`;
}
function groundColor(x, z, h) {
  if (h < 5.5) return Math.abs(x - riverX(z)) < 90 || Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1
    ? [46, 110, 168] : [74, 138, 92];
  if (h > 330) return [238, 243, 248];
  if (h > 240) return [128, 124, 118];
  if (h > 150) return [74, 104, 74];
  if (h > 95) return [62, 112, 66];
  const cell = cellHash(Math.floor(x / 320), Math.floor(z / 320));
  if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.r) return [150, 146, 128];
  if (cell < 0.22) return [196, 168, 92];       // wheat
  if (cell < 0.42) return [122, 168, 82];       // pasture
  if (cell < 0.58) return [88, 146, 78];        // meadow
  if (cell < 0.7) return [160, 128, 84];        // ploughed
  return [96, 152, 84];
}

function makeCamera(g, w, h) {
  const chase = g.view !== 'cockpit';
  const back = chase ? 42 : 0, up = chase ? 13 : 4.5;
  const fx = Math.sin(g.heading), fz = -Math.cos(g.heading);
  const camPitch = g.pitch * (chase ? 0.55 : 1);
  const fwd = { x: fx * Math.cos(camPitch), y: Math.sin(camPitch), z: fz * Math.cos(camPitch) };
  let right = { x: -fz, y: 0, z: fx };
  let upv = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  const cr = Math.cos(g.roll * (chase ? 0.82 : 1)), sr = Math.sin(g.roll * (chase ? 0.82 : 1));
  const r2 = { x: right.x * cr + upv.x * sr, y: right.y * cr + upv.y * sr, z: right.z * cr + upv.z * sr };
  const u2 = { x: upv.x * cr - right.x * sr, y: upv.y * cr - right.y * sr, z: upv.z * cr - right.z * sr };
  right = r2; upv = u2;
  const shake = g.shake ? (Math.random() - 0.5) * g.shake * 14 : 0;
  return {
    x: g.x - fx * back, y: g.y + up, z: g.z - fz * back,
    fwd, right, up: upv, cx: w / 2 + shake, cy: h * (chase ? 0.46 : 0.44) + shake,
    focal: h * 0.92,
  };
}
function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cz = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (cz < 3) return null;
  const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  return { x: cam.cx + (cx / cz) * cam.focal, y: cam.cy - (cy / cz) * cam.focal, z: cz };
}
function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function drawTerrain(ctx, g, cam, w, h) {
  const quads = [];
  for (const [step, extent] of [[340, 3600], [105, 1850]]) {
  const x0 = Math.round((g.x - extent) / step) * step;
  const z0 = Math.round((g.z - extent) / step) * step;
  for (let x = x0; x < g.x + extent; x += step) {
    for (let z = z0; z < g.z + extent; z += step) {
      const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
      const pts = [], hs = [];
      let ok = true, czSum = 0;
      for (const [cx, cz2] of corners) {
        const hh = terrainHeight(cx, cz2); hs.push(hh);
        const p = project(cam, cx, hh, cz2);
        if (!p) { ok = false; break; }
        pts.push(p); czSum += p.z;
      }
      if (!ok) continue;
      if (pts.every((p) => p.x < -80 || p.x > w + 80) || pts.every((p) => p.y < -80 || p.y > h + 80)) continue;
      quads.push({ pts, cz: czSum / 4, x: x + step / 2, z: z + step / 2, h: hs.reduce((a, b) => a + b) / 4, step });
    }
  }
  }
  quads.sort((a, b) => b.cz - a.cz);
  for (const q of quads) {
    const fog = clamp((q.cz - 700) / 3400, 0, 0.82);
    const shade = 0.9 + cellHash(Math.floor(q.x / q.step), Math.floor(q.z / q.step)) * 0.2;
    const c = groundColor(q.x, q.z, q.h).map((v) => clamp(v * shade, 0, 255));
    poly(ctx, q.pts, mix(c, fog));
  }
  return quads;
}

function drawRunway(ctx, g, cam, t) {
  const seg = 55;
  for (let z = RUNWAY.zNear; z > RUNWAY.zFar; z -= seg) {
    const y = terrainHeight(RUNWAY.x, z) + 2.2;
    const pts = [
      project(cam, RUNWAY.x - RUNWAY.halfWidth, y, z), project(cam, RUNWAY.x + RUNWAY.halfWidth, y, z),
      project(cam, RUNWAY.x + RUNWAY.halfWidth, y, z - seg), project(cam, RUNWAY.x - RUNWAY.halfWidth, y, z - seg),
    ];
    if (pts.some((p) => !p)) continue;
    poly(ctx, pts, '#3c4148');
  }
  // Threshold piano keys, centreline dashes, edge lights, PAPI.
  ctx.fillStyle = '#f4f6f8';
  for (let i = -3; i <= 3; i++) {
    const pts = [
      project(cam, i * 6 - 2, 20.6, RUNWAY.zNear - 8), project(cam, i * 6 + 2, 20.6, RUNWAY.zNear - 8),
      project(cam, i * 6 + 2, 20.6, RUNWAY.zNear - 52), project(cam, i * 6 - 2, 20.6, RUNWAY.zNear - 52),
    ];
    if (pts.every(Boolean)) poly(ctx, pts, '#f4f6f8');
  }
  for (let z = RUNWAY.zNear - 90; z > RUNWAY.zFar + 40; z -= 90) {
    const pts = [
      project(cam, -1.6, 20.6, z), project(cam, 1.6, 20.6, z),
      project(cam, 1.6, 20.6, z - 42), project(cam, -1.6, 20.6, z - 42),
    ];
    if (pts.every(Boolean)) poly(ctx, pts, 'rgba(244,246,248,.92)');
  }
  for (let z = RUNWAY.zNear; z >= RUNWAY.zFar; z -= 90) {
    for (const sx of [-1, 1]) {
      const p = project(cam, sx * (RUNWAY.halfWidth + 5), 20.5, z);
      if (!p) continue;
      const r = clamp(260 / p.z, 1, 5);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
      ctx.fillStyle = Math.sin(t * 3 + z / 90) > 0 ? '#ffe9a8' : '#d9b45c'; ctx.fill();
    }
  }
  // Approach light row running south from the threshold, and edge lines.
  for (let z = RUNWAY.zNear + 40; z <= RUNWAY.zNear + 340; z += 50) {
    const p = project(cam, RUNWAY.x, 21, z);
    if (!p) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(320 / p.z, 1.2, 6), 0, 7);
    ctx.fillStyle = z === RUNWAY.zNear + 40 ? '#2ee66b' : '#ffffff'; ctx.fill();
  }
  for (const sx of [-1, 1]) {
    const a = project(cam, sx * RUNWAY.halfWidth, 20.6, RUNWAY.zNear);
    const b = project(cam, sx * RUNWAY.halfWidth, 20.6, RUNWAY.zFar);
    if (a && b) {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = 'rgba(244,246,248,.95)'; ctx.lineWidth = clamp(700 / a.z, 1, 5); ctx.stroke();
    }
  }
  // Apron, hangar and windsock beside the threshold.
  const hangar = [[-95, 18, 210], [-45, 18, 210], [-45, 44, 210], [-95, 44, 210]].map(([x, y, z]) => project(cam, x, y, z));
  if (hangar.every(Boolean)) poly(ctx, hangar, '#7a4a38');
  const roof = [[-98, 44, 210], [-42, 44, 210], [-70, 58, 210]].map(([x, y, z]) => project(cam, x, y, z));
  if (roof.every(Boolean)) poly(ctx, roof, '#5d3628');
}

function drawScenery(ctx, g, cam, w, h, t) {
  // Town houses as lit boxes.
  const houses = g.scenery.houses
    .map((hs) => ({ hs, p: project(cam, hs.x, terrainHeight(hs.x, hs.z), hs.z) }))
    .filter((o) => o.p && o.p.z < 2600).sort((a, b) => b.p.z - a.p.z);
  for (const { hs } of houses) {
    const y0 = terrainHeight(hs.x, hs.z);
    const front = [
      project(cam, hs.x - hs.w / 2, y0, hs.z), project(cam, hs.x + hs.w / 2, y0, hs.z),
      project(cam, hs.x + hs.w / 2, y0 + hs.h, hs.z), project(cam, hs.x - hs.w / 2, y0 + hs.h, hs.z),
    ];
    const top = [
      project(cam, hs.x - hs.w / 2, y0 + hs.h, hs.z), project(cam, hs.x + hs.w / 2, y0 + hs.h, hs.z),
      project(cam, hs.x + hs.w / 2, y0 + hs.h + 6, hs.z - hs.d), project(cam, hs.x - hs.w / 2, y0 + hs.h + 6, hs.z - hs.d),
    ];
    if (front.every(Boolean)) poly(ctx, front, `hsla(${28 + hs.hue * 30} 38% ${52 + hs.hue * 16}% / ${clamp(1900 / front[0].z, 0.25, 1)})`);
    if (top.every(Boolean)) poly(ctx, top, `hsl(${8 + hs.hue * 22} 45% 34%)`);
  }
  // Pine trees on the slopes near the flight path.
  const step = 150;
  for (let x = Math.round((g.x - 1900) / step) * step; x < g.x + 1900; x += step) {
    for (let z = Math.round((g.z - 1900) / step) * step; z < g.z + 1900; z += step) {
      const hh = terrainHeight(x, z);
      if (hh < 55 || hh > 300 || isWater(x, z)) continue;
      if (cellHash(x / step, z / step) < 0.45) continue;
      const p = project(cam, x, hh, z);
      if (!p || p.z > 2200 || p.x < -40 || p.x > w + 40) continue;
      const s = clamp(5200 / p.z, 2, 30);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s * 1.7); ctx.lineTo(p.x - s * 0.55, p.y); ctx.lineTo(p.x + s * 0.55, p.y);
      ctx.closePath(); ctx.fillStyle = 'rgba(34,84,48,.92)'; ctx.fill();
    }
  }
  // Clouds drifting over the valley.
  for (const c of g.scenery.clouds) {
    const cx = c.x + ((t * c.drift) % 400);
    const p = project(cam, cx, c.y, c.z);
    if (!p || p.z > 6500 || p.z < 420) continue;
    const s = clamp((c.r / p.z) * cam.focal, 8, 230);
    ctx.fillStyle = 'rgba(255,255,255,.66)';
    for (const [ox, oy, orr] of [[0, 0, 1], [-0.7, 0.12, 0.7], [0.7, 0.1, 0.75], [0.2, -0.22, 0.65]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.4, s * orr, s * orr * 0.34, 0, 0, 7); ctx.fill();
    }
  }
}

function drawRings(ctx, g, cam, t) {
  const drawn = [];
  g.rings.forEach((ring, i) => {
    const f = { x: Math.sin(ring.heading), z: -Math.cos(ring.heading) };
    const right = { x: -f.z, z: f.x };
    const pts = [];
    for (let a = 0; a <= 40; a++) {
      const th = (a / 40) * Math.PI * 2;
      const p = project(cam,
        ring.x + right.x * Math.cos(th) * ring.radius,
        ring.y + Math.sin(th) * ring.radius,
        ring.z + right.z * Math.cos(th) * ring.radius);
      if (!p) { pts.length = 0; break; }
      pts.push(p);
    }
    const centre = project(cam, ring.x, ring.y, ring.z);
    if (pts.length && centre) drawn.push({ ring, i, pts, centre });
  });
  drawn.sort((a, b) => b.centre.z - a.centre.z);
  for (const { ring, i, pts, centre } of drawn) {
    const done = i < g.nextRing, next = i === g.nextRing;
    if (!next && centre.z > 2700) continue;
    const width = clamp(2600 / centre.z, 1.5, 17);
    ctx.beginPath();
    pts.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = done ? `rgba(110,220,150,${clamp(1500 / centre.z, 0.12, 0.55)})` : next ? '#ffb52e' : `rgba(120,205,255,${clamp(1500 / centre.z, 0.15, 0.8)})`;
    ctx.lineWidth = width;
    ctx.shadowColor = next ? '#ffb52e' : 'transparent';
    ctx.shadowBlur = next ? 22 + Math.sin(t * 4) * 7 : 0;
    ctx.stroke(); ctx.shadowBlur = 0;
    if (next) {
      // Light pillar so the next gate reads from across the valley.
      const base = project(cam, ring.x, terrainHeight(ring.x, ring.z), ring.z);
      if (base) {
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(centre.x, centre.y);
        ctx.strokeStyle = 'rgba(255,181,46,.35)'; ctx.lineWidth = clamp(900 / centre.z, 1, 6); ctx.stroke();
      }
      ctx.fillStyle = '#fff3d6';
      ctx.font = `700 ${clamp(1500 / centre.z, 11, 30)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), centre.x, centre.y - ring.radius / centre.z * cam.focal - 12);
    }
  }
}

/** The aircraft, drawn in frame: chase view with bank, prop blur, gear. */
function drawAircraft(ctx, g, w, h, t) {
  const cx = w / 2 - Math.sin(g.roll) * 26;
  const cy = h * 0.585 + g.pitch * 46;
  const s = h / 800 * 0.92;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-g.roll * 0.55); ctx.scale(s, s);
  // Wingtip vapour in a hard bank.
  if (Math.abs(g.roll) > 0.45 && !g.grounded) {
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(sx * 205, 6);
      ctx.quadraticCurveTo(sx * 250, 46, sx * 235, 105); ctx.stroke();
    }
  }
  // Main wing with aileron lines and navigation lights.
  const wing = ctx.createLinearGradient(-215, 0, 215, 0);
  wing.addColorStop(0, '#c8432b'); wing.addColorStop(0.5, '#e85d3d'); wing.addColorStop(1, '#c8432b');
  poly(ctx, [{ x: -218, y: -6 }, { x: -58, y: -26 }, { x: 58, y: -26 }, { x: 218, y: -6 },
             { x: 206, y: 20 }, { x: 52, y: 8 }, { x: -52, y: 8 }, { x: -206, y: 20 }], wing);
  ctx.strokeStyle = 'rgba(90,20,10,.55)'; ctx.lineWidth = 2.5;
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sx * 118, -17); ctx.lineTo(sx * 112, 13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx * 172, -11); ctx.lineTo(sx * 166, 17); ctx.stroke();
  }
  ctx.fillStyle = '#fff'; ctx.font = '800 21px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('SKYWARD', -138, 8); ctx.fillText('RELAY', 138, 8);
  // Tailplane and fin.
  poly(ctx, [{ x: -86, y: 66 }, { x: 86, y: 66 }, { x: 70, y: 84 }, { x: -70, y: 84 }], '#d94f33');
  poly(ctx, [{ x: -9, y: 20 }, { x: 9, y: 20 }, { x: 7, y: 82 }, { x: -7, y: 82 }], '#b73a24');
  ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(0, 52, 7, 0, 7); ctx.fill();
  // Fuselage, canopy, spinner and prop blur ahead of the nose.
  const body = ctx.createLinearGradient(0, -70, 0, 95);
  body.addColorStop(0, '#f6f2e8'); body.addColorStop(0.55, '#e8ddc9'); body.addColorStop(1, '#c9b995');
  ctx.beginPath(); ctx.ellipse(0, 12, 40, 86, 0, 0, 7); ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(120,90,50,.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#c8432b'; ctx.fillRect(-40, 30, 80, 13);
  const canopy = ctx.createLinearGradient(-24, -52, 24, 8);
  canopy.addColorStop(0, '#bfe6ff'); canopy.addColorStop(0.5, '#3d7ea6'); canopy.addColorStop(1, '#173d57');
  ctx.beginPath(); ctx.ellipse(0, -22, 25, 42, 0, 0, 7); ctx.fillStyle = canopy; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.ellipse(-9, -38, 7, 17, -0.35, 0, 7); ctx.fill();
  if (g.throttle > 0.03 || g.speed > 5) {
    ctx.beginPath(); ctx.ellipse(0, -78, 88, 15, Math.sin(t * 40) * 0.06, 0, 7);
    ctx.fillStyle = 'rgba(40,40,46,.28)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -78, 88, 4, 0, 0, 7);
    ctx.fillStyle = 'rgba(40,40,46,.4)'; ctx.fill();
  }
  ctx.beginPath(); ctx.ellipse(0, -72, 13, 18, 0, 0, 7); ctx.fillStyle = '#8c2f1d'; ctx.fill();
  // Gear legs and wheels when down.
  if (g.gear) {
    ctx.strokeStyle = '#33383f'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(sx * 34, 26); ctx.lineTo(sx * 52, 72); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(sx * 54, 82, 11, 16, 0, 0, 7); ctx.fillStyle = '#22262b'; ctx.fill();
      ctx.beginPath(); ctx.arc(sx * 54, 82, 5, 0, 7); ctx.fillStyle = '#cfd6dd'; ctx.fill();
    }
  }
  // Nav lights: red port, green starboard, white tail strobe.
  ctx.beginPath(); ctx.arc(-216, 4, 6, 0, 7); ctx.fillStyle = '#ff3b30'; ctx.fill();
  ctx.beginPath(); ctx.arc(216, 4, 6, 0, 7); ctx.fillStyle = '#2ee66b'; ctx.fill();
  if (Math.sin(t * 6) > 0.72) { ctx.beginPath(); ctx.arc(0, 92, 6, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); }
  ctx.restore();
}

function drawCockpit(ctx, g, w, h, t) {
  const s = h / 800;
  // Windshield pillars and glareshield.
  ctx.fillStyle = '#20262e';
  poly(ctx, [{ x: 0, y: h }, { x: 0, y: h * 0.2 }, { x: w * 0.09, y: h * 0.62 }, { x: w * 0.16, y: h }], '#20262e');
  poly(ctx, [{ x: w, y: h }, { x: w, y: h * 0.2 }, { x: w * 0.91, y: h * 0.62 }, { x: w * 0.84, y: h }], '#20262e');
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.fillStyle = '#171c22'; ctx.fillRect(0, h * 0.735, w, h * 0.265);
  ctx.fillStyle = '#242c35'; ctx.fillRect(0, h * 0.735, w, 8 * s);
  // Yoke that rolls with the aircraft, throttle quadrant.
  ctx.save(); ctx.translate(w / 2, h * 0.955); ctx.rotate(-g.roll * 0.7); ctx.scale(s, s);
  ctx.strokeStyle = '#39434e'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-95, -38); ctx.quadraticCurveTo(0, 26, 95, -38); ctx.stroke();
  ctx.fillStyle = '#39434e'; ctx.beginPath(); ctx.arc(0, 4, 24, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffb52e'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('SR', 0, 9); ctx.restore();
  // Six-pack gauges with live needles.
  const gauges = [
    ['KT', knots(g), 0, 240], ['FT ×100', feet(g) / 100, 0, 50], ['HDG', headingDeg(g), 0, 360],
    ['RPM ×100', 6 + g.throttle * 22, 0, 30], ['FUEL', g.fuel, 0, 100], ['V/S', g.vspeed * 196.85 / 100, -20, 20],
  ];
  gauges.forEach(([label, val, lo, hi], i) => {
    const gx = w * (0.31 + (i % 3) * 0.19), gy = h * (0.825 + Math.floor(i / 3) * 0.115), r = 40 * s;
    ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fillStyle = '#0d1116'; ctx.fill();
    ctx.strokeStyle = '#8fa3b5'; ctx.lineWidth = 3 * s; ctx.stroke();
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * 0.75 + (k / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * r * 0.8, gy + Math.sin(a) * r * 0.8);
      ctx.lineTo(gx + Math.cos(a) * r * 0.95, gy + Math.sin(a) * r * 0.95);
      ctx.strokeStyle = '#d7e3ee'; ctx.lineWidth = 2 * s; ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp((val - lo) / (hi - lo), 0, 1) * Math.PI * 1.5;
    ctx.beginPath(); ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(a) * r * 0.78, gy + Math.sin(a) * r * 0.78);
    ctx.strokeStyle = '#ffb52e'; ctx.lineWidth = 4 * s; ctx.lineCap = 'round'; ctx.stroke();
    ctx.fillStyle = '#d7e3ee'; ctx.font = `700 ${13 * s}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText(label, gx, gy + r * 0.62);
    ctx.font = `800 ${15 * s}px system-ui`;
    ctx.fillText(String(Math.round(label === 'HDG' ? val : val)), gx, gy - r * 0.34);
  });
  const tx = w * 0.885, ty = h * 0.93;
  ctx.fillStyle = '#0d1116'; ctx.fillRect(tx - 14 * s, ty - 105 * s, 28 * s, 115 * s);
  ctx.fillStyle = '#ffb52e';
  ctx.fillRect(tx - 20 * s, ty - g.throttle * 100 * s - 8 * s, 40 * s, 15 * s);
  ctx.fillStyle = '#d7e3ee'; ctx.font = `700 ${12 * s}px system-ui`; ctx.textAlign = 'center';
  ctx.fillText('THR', tx, ty + 26 * s);
}

function tape(ctx, x, y, wdt, hgt, value, step, label, fmt) {
  ctx.fillStyle = 'rgba(8,18,28,.62)';
  ctx.beginPath(); ctx.roundRect(x, y, wdt, hgt, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,255,.5)'; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, wdt, hgt, 10); ctx.clip();
  ctx.fillStyle = '#cfeaff'; ctx.font = '600 13px system-ui'; ctx.textAlign = 'center';
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    const yy = y + hgt / 2 - ((v - value) / step) * 34;
    if (yy < y + 8 || yy > y + hgt - 8) continue;
    ctx.fillRect(x + wdt / 2 - 16, yy, 32, 2);
    if (v >= 0) ctx.fillText(fmt(v), x + wdt / 2, yy - 6);
  }
  ctx.restore();
  ctx.fillStyle = '#ffb52e';
  ctx.beginPath(); ctx.roundRect(x + 4, y + hgt / 2 - 17, wdt - 8, 34, 7); ctx.fill();
  ctx.fillStyle = '#1a1206'; ctx.font = '800 19px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(fmt(Math.round(value)), x + wdt / 2, y + hgt / 2 + 7);
  ctx.fillStyle = 'rgba(8,18,28,.66)';
  ctx.beginPath(); ctx.roundRect(x - 4, y - 26, wdt + 8, 20, 6); ctx.fill();
  ctx.fillStyle = '#cfeaff'; ctx.font = '700 12px system-ui';
  ctx.fillText(label, x + wdt / 2, y - 12);
}

function drawHud(ctx, g, cam, w, h, t) {
  // Compass strip across the top.
  const hdg = headingDeg(g);
  ctx.fillStyle = 'rgba(8,18,28,.62)';
  ctx.beginPath(); ctx.roundRect(w / 2 - 230, 16, 460, 44, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,255,.5)'; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(w / 2 - 230, 16, 460, 44, 10); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = w / 2 + (deg - hdg + (deg - hdg > 180 ? -360 : deg - hdg < -180 ? 360 : 0)) * 3.6;
    ctx.fillStyle = '#cfeaff';
    ctx.fillRect(x, 46, 2, deg % 30 === 0 ? 12 : 7);
    if (deg % 30 === 0) {
      ctx.font = '800 16px system-ui';
      ctx.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10).padStart(2, '0'), x, 40);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb52e';
  ctx.beginPath(); ctx.moveTo(w / 2 - 9, 62); ctx.lineTo(w / 2 + 9, 62); ctx.lineTo(w / 2, 74); ctx.fill();
  ctx.font = '800 15px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, w / 2, 88);

  tape(ctx, 26, h * 0.3, 86, 250, knots(g), 20, 'SPEED KT', (v) => String(v));
  tape(ctx, w - 112, h * 0.3, 86, 250, feet(g), 500, 'ALTITUDE FT', (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));
  ctx.fillStyle = '#cfeaff'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(`AGL ${Math.max(0, Math.round(altitudeAgl(g) * 3.281))} FT`, w - 69, h * 0.3 + 278);
  ctx.fillText(`V/S ${g.vspeed >= 0 ? '+' : ''}${Math.round(g.vspeed * 196.85)}`, w - 69, h * 0.3 + 298);

  // Mission card, top-left.
  ctx.fillStyle = 'rgba(8,18,28,.66)';
  ctx.beginPath(); ctx.roundRect(22, 16, 252, 104, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,181,46,.55)'; ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffb52e'; ctx.font = '800 17px system-ui';
  ctx.fillText('SKYWARD RELAY', 38, 42);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 15px system-ui';
  const obj = objective(g);
  ctx.fillText(g.nextRing < g.rings.length ? `Ring ${g.nextRing + 1}/8 · ${obj.name}` : 'All rings · land Runway 36', 38, 66);
  const mm = String(Math.floor(g.time / 60)).padStart(2, '0'), ss = String(Math.floor(g.time % 60)).padStart(2, '0');
  ctx.fillText(`Score ${g.score}   Time ${mm}:${ss}`, 38, 90);
  g.rings.forEach((r, i) => {
    ctx.beginPath(); ctx.arc(46 + i * 27, 108, 9, 0, 7);
    ctx.fillStyle = i < g.nextRing ? '#3ddc84' : i === g.nextRing ? '#ffb52e' : 'rgba(160,200,230,.35)';
    ctx.fill();
    ctx.fillStyle = '#10202e'; ctx.font = '800 11px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), 46 + i * 27, 112); ctx.textAlign = 'left';
  });

  // Throttle and fuel, bottom-left.
  const bx = 26, by = h - 96;
  if (g.view !== 'cockpit') {
  ctx.fillStyle = 'rgba(8,18,28,.62)';
  ctx.beginPath(); ctx.roundRect(bx - 6, by - 30, 236, 92, 12); ctx.fill();
  for (const [i, label, val, color] of [[0, 'THROTTLE', g.throttle, '#ffb52e'], [1, 'FUEL', g.fuel / 100, g.fuel < 15 ? '#ff5a4d' : '#3ddc84']]) {
    const yy = by + i * 34;
    ctx.fillStyle = '#cfeaff'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(label, bx + 4, yy - 6);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(bx + 4, yy, 200, 12);
    ctx.fillStyle = color; ctx.fillRect(bx + 4, yy, 200 * clamp(val, 0, 1), 12);
  }

  }
  // Minimap: valley, rings, runway, aircraft (top-right in cockpit).
  const ms = g.view === 'cockpit' ? 138 : 168;
  const mx = w - ms - 28, my = g.view === 'cockpit' ? 68 : h - 196;
  ctx.fillStyle = 'rgba(10,30,44,.72)';
  ctx.beginPath(); ctx.roundRect(mx, my, ms, ms, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,255,.5)'; ctx.stroke();
  const toMap = (x, z) => [mx + ms / 2 + clamp(x / 3300, -1, 1) * ms / 2, my + ms / 2 + clamp((z + 1650) / 3300, -1, 1) * ms / 2];
  ctx.strokeStyle = 'rgba(90,170,230,.8)'; ctx.lineWidth = 3; ctx.beginPath();
  for (let z = -4200; z <= 1400; z += 200) {
    const [x, y] = toMap(riverX(z), z);
    z === -4200 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  const [lx, ly] = toMap(LAKE.x, LAKE.z);
  ctx.beginPath(); ctx.ellipse(lx, ly, 15, 11, 0, 0, 7); ctx.fillStyle = 'rgba(70,150,215,.85)'; ctx.fill();
  const [rx, ry1] = toMap(RUNWAY.x, RUNWAY.zNear), [, ry2] = toMap(RUNWAY.x, RUNWAY.zFar);
  ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(rx, ry1); ctx.lineTo(rx, ry2); ctx.stroke();
  g.rings.forEach((r, i) => {
    const [x, y] = toMap(r.x, r.z);
    ctx.beginPath(); ctx.arc(x, y, i === g.nextRing ? 7 : 5, 0, 7);
    ctx.strokeStyle = i < g.nextRing ? '#3ddc84' : i === g.nextRing ? '#ffb52e' : '#8fd0ff';
    ctx.lineWidth = 2.5; ctx.stroke();
  });
  const [ax, ay] = toMap(g.x, g.z);
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(g.heading);
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
  ctx.fillStyle = '#cfeaff'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('N ↑  VALLEY', mx + 10, my + 16);

  // Next-objective marker in the world + edge arrow when off-screen.
  const p = project(cam, obj.x, obj.y, obj.z);
  const dist = obj.distance >= 1000 ? `${(obj.distance / 1000).toFixed(1)} km` : `${Math.round(obj.distance)} m`;
  if (p && p.x > 40 && p.x < w - 40 && p.y > 90 && p.y < h - 60) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffb52e'; ctx.lineWidth = 3; ctx.strokeRect(-13, -13, 26, 26); ctx.restore();
    ctx.fillStyle = '#fff3d6'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`${obj.name} · ${dist}`, p.x, p.y - 26);
  } else {
    const rel = wrapAngle(obj.bearing - g.heading);
    const ex = clamp(w / 2 + Math.sin(rel) * w * 0.42, 70, w - 70);
    ctx.fillStyle = '#ffb52e'; ctx.font = '800 26px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(rel < 0 ? '◀' : '▶', ex, 128);
    ctx.font = '800 15px system-ui'; ctx.fillStyle = '#fff3d6';
    ctx.fillText(`${obj.name} · ${dist}`, ex, 152);
  }

  // Flight-path marker.
  ctx.strokeStyle = 'rgba(140,255,190,.9)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(w / 2, h * 0.46, 13, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 34, h * 0.46); ctx.lineTo(w / 2 - 16, h * 0.46);
  ctx.moveTo(w / 2 + 16, h * 0.46); ctx.lineTo(w / 2 + 34, h * 0.46); ctx.stroke();

  if (g.warning && g.phase === 'flying' && Math.sin(t * 7) > -0.35) {
    ctx.fillStyle = 'rgba(160,26,18,.88)';
    ctx.beginPath(); ctx.roundRect(w / 2 - 210, 104, 420, 40, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 19px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`⚠ ${g.warning}`, w / 2, 131);
  }
  if (g.message && g.messageT > 0 && g.phase === 'flying') {
    ctx.fillStyle = 'rgba(8,18,28,.72)';
    const my2 = g.view === 'cockpit' ? h * 0.665 : h - 78;
    ctx.beginPath(); ctx.roundRect(w / 2 - 330, my2, 660, 44, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,181,46,.6)'; ctx.stroke();
    ctx.fillStyle = '#fff3d6'; ctx.font = '800 19px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(g.message, w / 2, my2 + 29);
  }
}

function panel(ctx, w, h, title, lines, accent = '#ffb52e') {
  const pw = Math.min(640, w - 80), ph = 118 + lines.length * 30;
  const x = (w - pw) / 2, y = (h - ph) / 2;
  ctx.fillStyle = 'rgba(7,17,27,.86)';
  ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 18); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = accent; ctx.font = '900 40px system-ui';
  ctx.fillText(title, w / 2, y + 62);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 18px system-ui';
  lines.forEach((line, i) => ctx.fillText(line, w / 2, y + 106 + i * 30));
}

export function render(ctx, g, w, h, t = 0) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, SKY_TOP); sky.addColorStop(0.52, SKY_MID); sky.addColorStop(0.72, '#c4def0');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  // Sun with a soft halo.
  const sun = ctx.createRadialGradient(w * 0.8, h * 0.14, 8, w * 0.8, h * 0.14, 190);
  sun.addColorStop(0, 'rgba(255,246,200,.95)'); sun.addColorStop(0.18, 'rgba(255,236,170,.55)');
  sun.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.fillStyle = sun; ctx.fillRect(0, 0, w, h * 0.6);
  ctx.beginPath(); ctx.arc(w * 0.8, h * 0.14, 34, 0, 7); ctx.fillStyle = '#fff6cf'; ctx.fill();

  const cam = makeCamera(g, w, h);
  drawTerrain(ctx, g, cam, w, h);
  drawRunway(ctx, g, cam, t);
  drawScenery(ctx, g, cam, w, h, t);
  drawRings(ctx, g, cam, t);
  if (g.view === 'cockpit') drawCockpit(ctx, g, w, h, t);
  else drawAircraft(ctx, g, w, h, t);
  drawHud(ctx, g, cam, w, h, t);

  if (g.phase === 'menu') {
    panel(ctx, w, h, 'SKYWARD RELAY', [
      'Take off from Runway 36, thread the 8 relay rings',
      'over river, lake, ridge and town — then land home.',
      '',
      'Mouse or ← → bank · ↑ ↓ pitch · Shift / Ctrl throttle',
      'W A S D fly too · Space brake · C cockpit · P pause',
      '',
      '▶  Press ENTER or click to start the engine',
    ]);
  } else if (g.phase === 'crashed') {
    panel(ctx, w, h, 'FLIGHT OVER', [
      g.outcome, '',
      `Rings ${g.nextRing}/8 · Score ${g.score} · Best combo ×${g.bestCombo}`,
      '', 'Press R to fly the relay again',
    ], '#ff7a5c');
  } else if (g.phase === 'finished') {
    panel(ctx, w, h, 'RELAY COMPLETE ✦', [
      g.outcome, '',
      `Score ${g.score} · Fuel left ${Math.round(g.fuel)}% · Best combo ×${g.bestCombo}`,
      '', 'Press R to fly it faster',
    ], '#3ddc84');
  } else if (g.paused) {
    panel(ctx, w, h, 'PAUSED', ['Press P to keep flying', 'C toggles cockpit / chase view']);
  }
}
