# Sky Lance

A cinematic, arcade-leaning fighter jet game built with **Babylon.js**, **Havok Physics**, **Vite**, and **TypeScript**. Runs directly in desktop and mobile browsers with no install.

## Quick Start

```bash
npm install
npm run dev
```

Build for production:
```bash
npm run build
npm run preview
```

## Controls

| Action | Keyboard / Mouse | Gamepad | Touch |
|---|---|---|---|
| Pitch | `W` / `S` or `↑` / `↓` | Left Stick Y | On-screen stick |
| Roll | `A` / `D` or `←` / `→` | Left Stick X | On-screen stick |
| Yaw | `Q` / `Z` | Right Stick X | — |
| Throttle / Afterburner | `Shift` / `Ctrl` | `R2` / `L2` | `AB` button |
| Cannon | `Space` / Left Click | `A` | `GUN` button |
| Homing Missile | `M` / Right Click | `B` | `MSL` button |
| Flares | `F` / `X` | `X` | `FLR` button |
| Camera (Chase / Lock-on / Cockpit) | `C` | `Y` | `CAM` button |
| Cycle Target | `Tab` / `T` | — | — |
| Pause / Settings / Credits | `Esc` / `P` | `Start` | `PAUSE` button |
| Landing Gear / Canopy | `G` / `H` | — | — |

## Debug & Verification URLs

- `?shot=1..6` — Jump to saved cinematic camera bookmarks across all 5 zones
- `?chapter=1..5` — Jump directly into any campaign chapter (with intro rail cutscene)
- `?ending=1` — Play the ending carrier landing flyover & rolling credits
- `?photo=1` — Launch directly into free-camera Photo Mode (FOV, DoF, exposure, hide HUD)
- `?perf=1` — Display real-time FPS, 1% low, draw calls, triangles, and texture memory overlay
- `?bot=1` — Run the automated canyon-run autopilot bot

## 5-Chapter Story Campaign (Prompt 4)

See [STORY.md](./STORY.md) for the premise, beats, objectives, dialogue lines, and ending.

- **Chapters**: *1. Calibration* (Canyon) → *2. First Contact* (Solara City) → *3. Blind the Ridge* (Mountain Radar Ridge) → *4. Line in the Water* (Carrier Group) → *5. Eye of the Storm* (Storm Front) → **Ending Flyover & Rolling Credits**.
- **Cutscenes & Subtitles**: short (< 15 words) radio subtitles with skippable (`Space`/`Enter`) in-engine rail cutscenes using Depth of Field and 2.39:1 letterboxing.
- **Save & Chapter Select**: versioned progress saved to `localStorage` (`sky_lance_story_v1`); reload resumes at your latest chapter, and completed chapters unlock in **Chapter Select**.

## Solara Archipelago World (Prompt 3)

See [WORLD.md](./WORLD.md) for the full top-down map, zone sizes, landmark coordinates, and POIs.

- **5 Distinct Streamed Zones**: Canyon Training Range (`?shot=1`), Open Sea Carrier Group with USS Enterprise CVN-65 & DDG-1000 escorts (`?shot=2`), Mountain Radar Ridge (`?shot=3`), Coastal City Airspace (`?shot=4`), and Storm Front with lightning spire (`?shot=5`).
- **Dynamic Moods & Weather**: smooth cross-fade of sky, fog, sun intensity, ocean horizon, and lightning flashes as you cross zones.
- **Minimap, Fast Travel & Checkpoints**: live corner minimap, press `N` (or `MAP`) to open the Tactical Map and fast-travel between landmarks, with automatic `localStorage` saving for discovered zones and 3 collectible Recon Caches.

- **Spring-arm Camera Rig**: velocity lag, look-ahead, speed-driven FOV curve, authored harmonic shake curves, and terrain/ocean collision avoidance.
- **Title Flyover Spline**: smooth Catmull-Rom dolly around the carrier and F/A-18 at sunrise.
- **Photo Mode** (`PHOTO` button or `?photo=1`): free WASD/QE + drag camera with live FOV, Depth of Field, Exposure, and Hide HUD controls.
- **Game Feel**: high-G vapour cones, dynamic screen G-vignette, canyon wall near-miss slow-motion (`0.38×`) with bass whoosh, pooled desert dust & ocean sea-spray plumes.
- **Lighting & Audio**: sunrise volumetric light shafts, adaptive auto-exposure, per-scene desert sunrise colour grade, canyon reverb zone (`ConvolverNode`), and 3-layer adaptive music (Calm / Tension / Action) with automatic ducking.

## Asset Credits & Music Slots

All 3D models are downloaded from Sketchfab under CC Attribution and compressed locally with `glTF-Transform` (`meshopt` + `webp`). See [CREDITS.md](./CREDITS.md).

To replace the procedural cinematic orchestral score with your own track, place an audio file at:
- `public/audio/music/score.mp3`
