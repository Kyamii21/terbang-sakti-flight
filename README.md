# Terbang Sakti — Cincin Angin

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Kyamii21/terbang-sakti-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Kyamii21/terbang-sakti-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A chase-view island flight game in one static page — no libraries, no network
requests, hand-drawn Canvas 2D. You fly a little red island hopper over a
tropical archipelago (home strip, harbour town, palm islands, a smoking
volcano, a lighthouse) through a four-mission sortie of about three minutes:

1. **Take off** from runway 36 and climb to 400 ft.
2. **Cincin Angin** — thread 8 golden rings in order while the wind keeps
   shifting direction and strength; chain rings for combo points, grab gold
   fuel stars, and stay out of the storm cell (turbulence + hull damage).
3. **Lighthouse drop** — at sunset, line up on the lighthouse and drop the
   supply package; accuracy is scored, a miss earns a spare after 9 seconds.
4. **Come home** — land back on the strip before the fuel runs dry. The
   landing judge grades sink rate, alignment and speed: BUTTER to CRASH,
   and the sortie ends with a score and an S/A/B/C grade.

The HUD is a lit instrument cluster: analogue ALT / SPD gauges and a heading
rose with digital readouts, compass tape, throttle/fuel/hull bars, wind
arrow, minimap, target marker and stall/overspeed/storm warnings. The flight
model has throttle discipline, bank-to-turn, stall with wing rock, overspeed
shake, real wind drift, balloon strikes and a graded landing. Procedural
WebAudio engine/wind/chimes start on the first input (M mutes).

## How to play

| Control | Action |
| --- | --- |
| W / S or Shift / Ctrl | throttle up / down (mouse wheel works too) |
| ← → or A / D | bank left / right |
| ↑ ↓ | push nose down / pull nose up |
| Mouse or touch drag | steer (drag down = pull up) |
| On-screen THR +/−, DROP | touch throttle and package drop |
| SPACE | drop the package (mission 3) |
| P / Esc | pause · R restart · M mute |

## Run it

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Useful query modes: `?demo=1` lets the autopilot fly the whole sortie,
`?shot=1` … `?shot=4` freeze the four screenshot states, and `?autotest=1`
simulates a full sortie headlessly and reports the result in the page title.

## Handing in (make.fun entry program)

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to the output directory (`MAKEFUN_OUTPUT_DIR` outside the grader, `/output`
inside it) and writes `dossier.json` with the vendored library in `vendor/`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/src/config.js` — tuning constants and palette
- `game/src/island-world.js` — archipelago, runway, ring course, terrain heights
- `game/src/flight-physics.js` — flight model and the landing judge
- `game/src/weather-wind.js` — shifting wind and the storm cell
- `game/src/missions.js` — the four-mission chain, scoring, endings
- `game/src/input-controls.js` — keyboard, mouse and touch unified
- `game/src/audio-engine.js` — procedural WebAudio
- `game/src/terrain-render.js` — chase-camera pseudo-3D world renderer
- `game/src/aircraft-render.js` — the hero aeroplane in chase view
- `game/src/hud-instruments.js` — gauges, compass, minimap, debrief
- `game/src/game-main.js` — game glue, autopilot, screenshot states

## License

MIT — see [LICENSE](LICENSE).

---

Built for the [make.fun](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) bounty “Make the best flight game”.
