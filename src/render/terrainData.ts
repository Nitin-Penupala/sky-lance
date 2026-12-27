/**
 * Shared deterministic coastal desert canyon heightfield math.
 * Used identically by terrain mesh generation, rock instancing, radar grounding,
 * player/enemy collision avoidance, and the automated canyon-run bot.
 */

export const WORLD_SIZE = 9200;
export const WORLD_HALF = WORLD_SIZE / 2;

// Terrain splatting layer weights — sampled per-vertex for industry-standard material blending
export interface TerrainSplatWeights {
  rock: number;    // 0..1 — exposed sandstone/cliff
  scree: number;   // 0..1 — talus at cliff base
  scrub: number;   // 0..1 — arid shrub in sheltered flats
  shore: number;   // 0..1 — wet coastal sand
  plateau: number; // 0..1 — high mesa cap rock
}

/**
 * Compute per-vertex splatting weights for terrain material blending.
 * Used by the terrain shader to blend rock/scree/scrub/shore/plateau layers
 * without expensive texture atlases — keeps draw calls flat while looking photographic.
 */
export function computeSplatWeights(x: number, z: number, y: number, slope: number): TerrainSplatWeights {
  const strataBand = Math.sin(y * 0.095 + fbm(x * 0.0011, z * 0.0011, 2) * 2.6) * 0.5 + 0.5;
  const scrubPatch = fbm(x * 0.003, z * 0.003, 2);

  // Rock dominates on steep slopes and high plateaus
  const rock = Math.min(1, slope * 1.6 + (strataBand > 0.7 ? 0.3 : 0));

  // Scree at the transition zone between cliff and flat
  const scree = smoothstep(0.08, 0.20, slope) * (1 - smoothstep(0.24, 0.40, slope));

  // Scrub in sheltered low-slope flats
  const scrub = smoothstep(0.56, 0.76, scrubPatch) * smoothstep(20, 60, y) * (1 - smoothstep(0.08, 0.25, slope));

  // Shore where elevation is near sea level
  const shore = 1 - smoothstep(-2, 16, y);

  // Plateau cap rock on high flat mesas
  const plateau = smoothstep(115, 220, y) * (1 - smoothstep(0.15, 0.4, slope));

  return { rock, scree, scrub, shore, plateau };
}

export function canyonCenterX(z: number): number {
  return 310 * Math.sin(z * 0.00135) + 125 * Math.sin(z * 0.0029 + 0.6);
}

export function canyonHalfWidth(z: number): number {
  // Wider at the coastal mouth, tightens cinematically inland, widens slightly into a basin
  const mouthFactor = smoothstep(-350, -900, z);
  const pinch = 35 * Math.sin(z * 0.0022 + 1.1);
  return 215 + mouthFactor * 260 + pinch;
}

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, octaves = 5): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += valueNoise(x * freq, z * freq) * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return val;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * World ground elevation in metres (Y=0 is mean sea level).
 */
export function getTerrainHeight(x: number, z: number): number {
  // Coastline runs near Z = -760 with natural meandering bays
  const coastCurve = -760 + 210 * Math.sin(x * 0.00095) + 85 * Math.cos(x * 0.0021);
  const landMask = smoothstep(coastCurve - 180, coastCurve + 240, z);
  if (landMask <= 0.0001) return -28;

  // Base arid plateau + desert mesas
  const macro = fbm(x * 0.00042 + 4.1, z * 0.00042 - 1.7, 4);
  const detail = fbm(x * 0.0022 - 2.3, z * 0.0022 + 5.9, 4);
  const ridges = Math.abs(fbm(x * 0.00085 + 9.2, z * 0.00085, 3) - 0.5) * 2;

  // Terrace the sandstone mesa plateau for realistic Grand-Canyon-meets-Red-Sea cliffs
  let plateauH = 125 + macro * 210 + (1 - ridges) * 65 + (detail - 0.5) * 32;
  const strata = Math.floor(plateauH / 38) * 38;
  plateauH = plateauH * 0.72 + strata * 0.28;

  // Outer coastal mountain backdrop near edges so horizon feels vast
  const edgeDist = Math.max(Math.abs(x), Math.max(0, z - 1200));
  const outerBoost = smoothstep(2300, 4100, edgeDist) * 240;

  // Zone 3: Mountain Radar Ridge elevation boost (NW alpine granite-sandstone peaks)
  const ridgeDist = Math.hypot(x - (-2080), z - 1980);
  const ridgeBoost = (1 - smoothstep(420, 1480, ridgeDist)) * 185;

  // Zone 2: Flatten Solara Coastal City bay terrace broadly so skyscraper clusters sit flush with zero slope gaps
  const cityDist = Math.hypot(x - 2100, z - 1180);
  const cityFlat = 1 - smoothstep(720, 1280, cityDist);

  // Carve the primary winding desert canyon corridor
  const cx = canyonCenterX(z);
  const hw = canyonHalfWidth(z);
  const dCanyon = Math.abs(x - cx);
  const canyonBlend = 1 - smoothstep(hw * 0.72, hw * 1.42, dCanyon);

  // Subtle terraced ledge along canyon wall
  const wallT = smoothstep(hw * 0.68, hw * 1.38, dCanyon);
  const steppedWall = wallT + Math.sin(wallT * Math.PI * 3.0) * 0.065;

  // Dry canyon riverbed floor elevation
  const floorH = 16 + smoothstep(-700, 3200, z) * 24 + (detail - 0.5) * 8;
  let h = plateauH + outerBoost + ridgeBoost;
  if (cityFlat > 0.01) {
    const cityBase = 24;
    h = h * (1 - cityFlat) + cityBase * cityFlat;
  }
  if (z > coastCurve - 120 && z < 3400) {
    h = floorH + (h - floorH) * Math.max(0, Math.min(1, steppedWall));
  } else {
    h *= 1 - canyonBlend * 0.5;
  }

  // Smooth coastline into beach & seabed
  const seabed = -26;
  const beachH = seabed + (h - seabed) * landMask;
  return beachH;
}

export function getTerrainNormal(x: number, z: number, eps = 8): [number, number, number] {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export interface CanyonCheckpoint {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export const CANYON_CHECKPOINTS: CanyonCheckpoint[] = [
  { id: 1, z: -300, radius: 140 },
  { id: 2, z: 320, radius: 135 },
  { id: 3, z: 950, radius: 135 },
  { id: 4, z: 1580, radius: 135 },
  { id: 5, z: 2200, radius: 135 },
  { id: 6, z: 2800, radius: 150 },
].map((c) => {
  const x = canyonCenterX(c.z);
  const floor = getTerrainHeight(x, c.z);
  return { ...c, x, y: Math.max(88, floor + 78) };
});

export const CARRIER_POS = { x: 0, y: 0, z: -1850 };

export const RADAR_SITE_COORDS = [
  { id: 'radar_1', label: 'RADAR ALPHA', kind: 'radar_tower' as const, x: canyonCenterX(180) + canyonHalfWidth(180) * 1.48, z: 180 },
  { id: 'radar_2', label: 'RADAR BRAVO', kind: 'radar_p35' as const, x: canyonCenterX(1180) - canyonHalfWidth(1180) * 1.52, z: 1180 },
  { id: 'radar_3', label: 'RADAR CHARLIE', kind: 'radar_tower' as const, x: canyonCenterX(2180) + canyonHalfWidth(2180) * 1.46, z: 2180 },
];
