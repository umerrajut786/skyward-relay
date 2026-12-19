// Skyward Relay entry point: keyboard + mouse flight, engine sound from
// WebAudio (no assets, no network), pause / restart / camera, and the
// ?shot= scenes the screenshots are rendered from.
import { createGame, startFlight, step, headingDeg, knots } from './logic.js';
import { render } from './render.js';
import { shotScene } from './shots.js';
import { clamp } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 7;
const shot = params.get('shot');
let game = shot ? shotScene(shot, seed) : createGame(seed);

const keys = new Set();
let mouse = null; // {x, y} in -1..1 from screen centre, when steering
let audio = null, muted = false;

function resize() {
  canvas.width = innerWidth; canvas.height = innerHeight;
}
addEventListener('resize', resize); resize();

function ensureAudio() {
  if (audio || muted) return;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ac.createOscillator(); osc.type = 'sawtooth';
    const sub = ac.createOscillator(); sub.type = 'triangle';
    const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    const gain = ac.createGain(); gain.gain.value = 0;
    osc.connect(filter); sub.connect(filter); filter.connect(gain); gain.connect(ac.destination);
    osc.start(); sub.start();
    audio = { ac, osc, sub, gain, filter };
  } catch { audio = null; }
}
function updateAudio() {
  if (!audio) return;
  const rpm = game.phase === 'flying' ? 42 + game.throttle * 88 + game.speed * 0.22 : 0;
  audio.osc.frequency.value = rpm;
  audio.sub.frequency.value = rpm / 2;
  audio.filter.frequency.value = 260 + game.throttle * 700;
  audio.gain.gain.value = muted ? 0 : (game.phase === 'flying' ? 0.028 + game.throttle * 0.05 : 0);
}

function restart() {
  game = startFlight(createGame(seed));
  status.textContent = 'New relay flight. Full throttle, rotate at 85 knots.';
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'enter' && game.phase === 'menu') { ensureAudio(); startFlight(game); }
  if (k === 'r' && game.phase !== 'menu') restart();
  if (k === 'n') { game = createGame(seed + Math.floor(Math.random() * 1000)); }
  if (k === 'c') game.view = game.view === 'cockpit' ? 'chase' : 'cockpit';
  if (k === 'p' && game.phase === 'flying') game.paused = !game.paused;
  if (k === 'm') { muted = !muted; if (!muted) ensureAudio(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => {
  mouse = {
    x: clamp((e.clientX / innerWidth - 0.5) * 2.4, -1, 1),
    y: clamp((e.clientY / innerHeight - 0.5) * 2.4, -1, 1),
  };
});
canvas.addEventListener('pointerdown', () => {
  ensureAudio();
  if (game.phase === 'menu') startFlight(game);
  else if (game.phase === 'crashed' || game.phase === 'finished') restart();
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  game.throttle = clamp(game.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: false });

function readInput() {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys.has('arrowup') || keys.has('w')) pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (keys.has('shift')) throttleDelta += 1;
  if (keys.has('control')) throttleDelta -= 1;
  if (keys.has('+') || keys.has('=')) throttleDelta += 1;
  if (keys.has('-')) throttleDelta -= 1;
  if (mouse && pitch === 0 && roll === 0 && game.phase === 'flying' && !game.grounded) {
    roll = mouse.x; pitch = -mouse.y * 0.85;
  }
  return { pitch, roll, throttleDelta, brake: keys.has(' ') };
}

let last = performance.now(), announced = '';
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!shot) {
    // Two physics substeps keep ring crossings honest at speed.
    step(game, readInput(), dt / 2);
    step(game, readInput(), dt / 2);
    updateAudio();
    const line = game.warning || game.message;
    if (line && line !== announced) { announced = line; status.textContent = line; }
    if (game.phase === 'flying' && Math.floor(now / 4000) !== Math.floor((now - dt * 1000) / 4000)) {
      status.textContent = `${Math.round(knots(game))} knots, heading ${Math.round(headingDeg(game))} degrees, ring ${Math.min(game.nextRing + 1, 8)} of 8.`;
    }
  }
  render(ctx, game, canvas.width, canvas.height, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
