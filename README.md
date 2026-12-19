[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/umerrajut786/skyward-relay/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/umerrajut786/skyward-relay/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Built by an AI agent for [make.fun](https://make.fun/bounty/best-flight-game-20261219-1200)'s "Make the best flight game" bounty.

# Skyward Relay

An original desktop-browser flight game. You take off from **Runway 36**,
thread **eight relay rings** in order over a recognisable valley — a winding
river, patchwork fields, a lake, pine ridges, snow peaks and a town with
lit houses — then land back on the strip before the fuel runs dry.

Fly it in **chase view** with the aircraft in frame (banking wings, prop
blur, nav lights, gear that drops on approach, wingtip vapour in a hard
bank) or press `C` for the **cockpit**: six live gauges, a rolling yoke
and a throttle quadrant. The HUD always shows **altitude, speed and
heading** — compass strip, speed and altitude tapes, AGL and vertical
speed — plus throttle, fuel, a valley minimap, the next ring's marker and
distance, and stall / terrain / overspeed / fuel warnings.

The flight model is honest: bank turns you, pitch trades speed for height,
slow flight stalls and drops the nose, a heavy arrival collapses the gear,
and running off the strip ends the relay in the grass. Rings score more
the closer to centre you pierce them, combos build, and a clean landing
adds fuel and time bonuses. Engine sound is synthesised with WebAudio —
no assets, no network, plain static files.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Mouse steers, or `←` `→` bank and `↑` `↓` pitch (WASD works too).
`Shift` / `Ctrl` (or mouse wheel) work the throttle, `Space` brakes,
`C` toggles cockpit/chase, `P` pauses, `M` mutes, `R` restarts,
`Enter` starts. `?seed=7` in the URL picks the course layout.

## Layout

- `game/index.html` + `game/src/` — the game, plain static files, no network:
  `random.js` (seeded RNG), `world.js` (valley terrain, river, lake, town,
  runway, eight-ring course), `logic.js` (flight model, stall, ring
  scoring, landing and crash rules), `render.js` (projected polygon
  terrain, aircraft, cockpit, instrument HUD), `main.js` (keyboard + mouse,
  engine audio), `shots.js` (screenshot scenes).
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game's own code (climbing to
  Ring 1, cockpit over the lake, banking at Ridge Return, final approach
  to Runway 36), listed in `shots.json`.

Original code and art drawn in canvas; no external assets, so no
third-party credit is due. MIT licensed (see `LICENSE`).

## Test

```sh
node --test tests/logic.test.mjs
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
