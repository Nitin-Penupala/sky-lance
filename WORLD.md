# WORLD.md — Sky Lance: Solara Archipelago Airspace

A fictional island nation airspace spanning **9,200 m × 9,200 m** (`X: -4,600..+4,600`, `Z: -4,600..+4,600`), 1 unit = 1 metre, sea level at `Y = 0`. Designed so every zone's landmark silhouette is visible on the skyline before you fly there, with **points of interest every 20–40 seconds** of cruise flight (`~3.0–5.5 km` between core hubs at `140–180 m/s`).

---

## Top-Down Airspace Map (North = +Z)

```text
+-------------------------------------------------------------------------+  Z = +4,600
|                       [5] STORM FRONT (NORTH)                           |
|          Dark cumulonimbus wall · periodic lightning · high winds       |
|         Landmark: Stormwall Lightning Spire (cumulus anvil + radar)     |
|        (X: -2,200..+2,400, Z: +2,900..+4,300 · ~5,000 × 1,500 m)        |
|                                   ^                                     |
|                   North Pass      |     High-Ridge Corridor             |
|                   (Z: +2,750)     |     (via POI Recon Buoy)            |
+-----------------------------------+-------------------------------------+  Z = +2,800
|        [3] MOUNTAIN RADAR RIDGE (NORTHWEST)   |   [2] COASTAL CITY      |
|    Alpine granite-sandstone peaks (Y: 420m)   |   AIRSPACE (NORTHEAST)  |
|    Landmark: Summit Radome Array & Relay      |   Landmark: Solara      |
|    (X: -3,400..-650, Z: +500..+2,800)         |   Skyline Tower Cluster |
|    Mood: Crisp high-altitude cobalt dawn      |   (X: +850..+3,400,     |
|                                               |    Z: -350..+2,400)     |
|                     \                         |   Mood: Golden-hour     |
|                      \  [1] CANYON TRAINING   |   coastal haze + glass  |
|                       \ RANGE (CENTER)        |          /              |
|                        \ Landmark: Red Arch   |         /               |
|                         \ & Twin Mesa Gates   |        /                |
|                          \ (X: -850..+850,    |       /                 |
|                           \ Z: -700..+2,900)  |      /                  |
|                            \ Mood: Warm amber |     /                   |
|                             \ sunrise strata  |    /                    |
+------------------------------\----------------|---/---------------------+  Z = -750 (Coastline)
|                               \               |  /                      |
|                    [4] OPEN SEA & CARRIER GROUP (SOUTH)                 |
|             USS Enterprise CVN-65 + DDG-1000 Escort Destroyers          |
|             Landmark: Carrier Island Superstructure & Escort Wake       |
|             (X: -3,200..+3,200, Z: -3,600..-750 · ~6,400 × 2,850 m)     |
|             Mood: Crisp rose-gold sunrise over deep marine slate        |
+-------------------------------------------------------------------------+  Z = -4,600
X = -4,600                               X = 0                       X = +4,600
```

---

## Zone Specifications

| # | Zone Name | Bounds (m) | Size (m) | Skyline Landmark | Lighting / Weather Mood | Reason to Visit |
|---|---|---|---|---|---|---|
| **1** | **Canyon Training Range** | `X: -850..+850`, `Z: -700..+2,900` | `1,700 × 3,600` | Winding red-ochre canyon walls & checkpoint gates | Warm golden sunrise (`exposure 1.02`, amber haze) | Canyon run gates, low-altitude near-miss slow-mo, canyon reverb |
| **2** | **Coastal City Airspace** | `X: +850..+3,400`, `Z: -350..+2,400` | `2,550 × 2,750` | **Solara Skyline** (high-rise glass/steel tower cluster on the bay) | Bright coastal morning haze, shimmering bay glass reflections | Urban fly-through, skyline recon POIs, interceptors patrolling bay |
| **3** | **Mountain Radar Ridge** | `X: -3,400..-650`, `Z: +500..+2,800` | `2,750 × 2,300` | **Summit Radome & RLS P-35 Array** crowning the highest ridge (`Y: 260–420 m`) | Crisp cool high-altitude dawn (blue-slate shadows, clearer fog) | High-altitude dogfights, radar takedown targets, long sightlines |
| **4** | **Open Sea Carrier Group** | `X: -3,200..+3,200`, `Z: -3,600..-750` | `6,400 × 2,850` | **USS Enterprise CVN-65** flanked by **DDG-1000 Stealth Destroyers** | Bright coastal sunrise, crisp ocean sun glitter, sea-spray skimming | Repair & rearm zone, fast-travel home base, low-altitude sea runs |
| **5** | **Storm Front** | `X: -2,200..+2,400`, `Z: +2,900..+4,300` | `4,600 × 1,400` | **Stormwall Cumulonimbus Bank** + **Beacon Relay Spire** | Dramatic overcast steel-blue storm sky, rain haze, periodic lightning flashes & thunder | High-tension finale airspace, lightning silhouettes, rare recon caches |

---

## Soft Gating & Connections

Every zone is physically open to fly into at any time (no invisible walls blocking exploration!), while **soft progression** guides the player organically:
1. Spawn at **Open Sea Carrier Group (4)** facing the sunlit mouth of **Canyon Training Range (1)** — the canyon rim and distant skyline towers are immediately visible on the horizon.
2. Clearing **Canyon Training Range** gates leads north toward the **Storm Front (5)** anvil clouds, with **Coastal City Airspace (2)** gleaming east and **Mountain Radar Ridge (3)** silhouetted west.
3. Entering each zone for the first time **discovers its landmark**, **saves progress** (`localStorage` checkpoint), unlocks **Fast Travel** in the Tactical Map (`N` / `MAP` button), and cross-fades the zone's sky, HDRI tint, fog density, colour grade, and weather.

---

## Points of Interest (every 20–40 s of cruise flight)

| POI ID | Zone | Type | Coords `(X, Z)` | Description |
|---|---|---|---|---|
| `poi_carrier_deck` | Open Sea | Landmark / Repair | `(0, -1850)` | USS Enterprise CVN-65 home carrier repair & rearm zone |
| `poi_escort_east` | Open Sea | View / Cache | `(560, -2120)` | DDG-1000 escort destroyer wake fly-by |
| `poi_canyon_arch` | Canyon | Shortcut / View | `(120, 420)` | Mid-canyon low-level narrows & radar flank |
| `poi_canyon_basin` | Canyon | Collectible | `(-140, 1680)` | Recon data beacon hovering over dry canyon wash |
| `poi_bay_bridge` | Coastal City | View / Cache | `(1320, -120)` | Coastal approach straight into Solara bay |
| `poi_skyline_core` | Coastal City | Landmark | `(2050, 1080)` | Thread the Solara Tower high-rise corridor |
| `poi_harbor_beacon` | Coastal City | Collectible | `(2680, 1780)` | Northern bay lighthouse / signal cache |
| `poi_ridge_pass` | Mountain Ridge | Shortcut | `(-1420, 1120)` | High mountain saddle shortcut to Storm Front |
| `poi_summit_array` | Mountain Ridge | Landmark | `(-2080, 1980)` | Highest ridge summit overlooking entire archipelago |
| `poi_storm_eye` | Storm Front | Landmark / Detail | `(180, 3550)` | Calm lightning-lit eye inside the storm front anvil |
| `poi_north_spire` | Storm Front | Collectible | `(-960, 3420)` | Storm-front atmospheric relay tower |

---

## Streaming & LOD Plan

- **Chunk / Tile Loader** (`src/game/worldStreamer.ts`): Each zone registers a lazy loader for its zone-specific GLB props (`destroyer`, `skyscraper`, extra ridge radar/props). When the player moves within `streamLoadRadius` (`~2,800 m`), the zone's GLB props load asynchronously **without stalling the frame**; when the player is farther than `streamUnloadRadius` (`~5,200 m`), distant zone props deactivate cleanly to keep draw calls, triangles, and memory well under budget (`< 400 DC`, `< 2M tris`).
- **Instancing & Distance Culling**: Modular skyscrapers, escort ships, desert rocks, and storm beacons use thin-instancing or shared source meshes with distance-based visibility and shadow culling.
- **Persistent Checkpoints & Fast Travel**: Discovered zones, collected recon beacons, and last visited zone checkpoint are saved automatically to `localStorage` and restored on reload. Press `N` (or click `MAP`) to view the live tactical minimap / full map and fast-travel to any discovered landmark.
