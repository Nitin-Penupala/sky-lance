import { Color3 } from '@babylonjs/core';
import { CARRIER_POS } from '../render/terrainData';

export type ZoneId = 'sea' | 'canyon' | 'city' | 'ridge' | 'storm';

export interface ZoneMood {
  fogColor: Color3;
  fogDensity: number;
  sunDiffuse: Color3;
  sunIntensity: number;
  hemiDiffuse: Color3;
  hemiGround: Color3;
  hemiIntensity: number;
  envIntensity: number;
  exposureBias: number;
  horizonVec: [number, number, number];
  zenithVec: [number, number, number];
  stormLightning: boolean;
}

export interface WorldZoneDef {
  id: ZoneId;
  name: string;
  shortName: string;
  landmarkName: string;
  landmarkPos: { x: number; y: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawnPos: { x: number; y: number; z: number; yaw: number };
  loadRadius: number;
  unloadRadius: number;
  accent: string;
  mood: ZoneMood;
}

export interface PointOfInterest {
  id: string;
  zoneId: ZoneId;
  label: string;
  kind: 'landmark' | 'collectible' | 'view' | 'shortcut';
  x: number;
  z: number;
  altHint: number;
}

export const WORLD_ZONES: WorldZoneDef[] = [
  {
    id: 'canyon',
    name: 'Canyon Training Range',
    shortName: 'CANYON',
    landmarkName: 'Red Mesa Corridor',
    landmarkPos: { x: 120, y: 120, z: 950 },
    bounds: { minX: -850, maxX: 850, minZ: -700, maxZ: 2900 },
    spawnPos: { x: 0, y: 135, z: -200, yaw: 0.08 },
    loadRadius: 3400,
    unloadRadius: 5600,
    accent: '#e4b57a',
    mood: {
      fogColor: new Color3(0.84, 0.67, 0.52),
      fogDensity: 0.000235,
      sunDiffuse: new Color3(1.0, 0.79, 0.57),
      sunIntensity: 4.5,
      hemiDiffuse: new Color3(0.72, 0.78, 0.90),
      hemiGround: new Color3(0.48, 0.31, 0.21),
      hemiIntensity: 0.56,
      envIntensity: 0.85,
      exposureBias: 0.02,
      horizonVec: [0.84, 0.66, 0.50],
      zenithVec: [0.16, 0.28, 0.44],
      stormLightning: false,
    },
  },
  {
    id: 'city',
    name: 'Coastal City Airspace',
    shortName: 'SOLARA CITY',
    landmarkName: 'Solara Skyline Towers',
    landmarkPos: { x: 2050, y: 165, z: 1080 },
    bounds: { minX: 850, maxX: 3400, minZ: -350, maxZ: 2400 },
    spawnPos: { x: 1380, y: 215, z: 220, yaw: 0.72 },
    loadRadius: 3600,
    unloadRadius: 5800,
    accent: '#7cd1c4',
    mood: {
      fogColor: new Color3(0.78, 0.76, 0.73),
      fogDensity: 0.000125,
      sunDiffuse: new Color3(1.0, 0.89, 0.75),
      sunIntensity: 4.2,
      hemiDiffuse: new Color3(0.74, 0.84, 0.96),
      hemiGround: new Color3(0.38, 0.38, 0.36),
      hemiIntensity: 0.64,
      envIntensity: 0.95,
      exposureBias: 0.05,
      horizonVec: [0.80, 0.78, 0.74],
      zenithVec: [0.18, 0.34, 0.54],
      stormLightning: false,
    },
  },
  {
    id: 'ridge',
    name: 'Mountain Radar Ridge',
    shortName: 'RADAR RIDGE',
    landmarkName: 'Summit Radome Array',
    landmarkPos: { x: -2080, y: 310, z: 1980 },
    bounds: { minX: -3400, maxX: -650, minZ: 500, maxZ: 2800 },
    spawnPos: { x: -1150, y: 360, z: 1080, yaw: -0.78 },
    loadRadius: 3600,
    unloadRadius: 5800,
    accent: '#90b8e6',
    mood: {
      fogColor: new Color3(0.68, 0.74, 0.82),
      fogDensity: 0.000095,
      sunDiffuse: new Color3(0.98, 0.88, 0.78),
      sunIntensity: 4.0,
      hemiDiffuse: new Color3(0.64, 0.78, 0.98),
      hemiGround: new Color3(0.32, 0.31, 0.34),
      hemiIntensity: 0.62,
      envIntensity: 0.88,
      exposureBias: 0.03,
      horizonVec: [0.70, 0.76, 0.84],
      zenithVec: [0.10, 0.22, 0.46],
      stormLightning: false,
    },
  },
  {
    id: 'sea',
    name: 'Open Sea Carrier Group',
    shortName: 'CARRIER GROUP',
    landmarkName: 'USS Enterprise CVN-65',
    landmarkPos: { x: CARRIER_POS.x, y: 24, z: CARRIER_POS.z },
    bounds: { minX: -3200, maxX: 3200, minZ: -3600, maxZ: -750 },
    spawnPos: { x: 0, y: 118, z: -1420, yaw: 0 },
    loadRadius: 4200,
    unloadRadius: 6400,
    accent: '#6ee7b7',
    mood: {
      fogColor: new Color3(0.82, 0.70, 0.62),
      fogDensity: 0.000118,
      sunDiffuse: new Color3(1.0, 0.82, 0.62),
      sunIntensity: 4.6,
      hemiDiffuse: new Color3(0.72, 0.82, 0.96),
      hemiGround: new Color3(0.18, 0.28, 0.36),
      hemiIntensity: 0.58,
      envIntensity: 0.92,
      exposureBias: 0.0,
      horizonVec: [0.85, 0.72, 0.62],
      zenithVec: [0.14, 0.29, 0.49],
      stormLightning: false,
    },
  },
  {
    id: 'storm',
    name: 'Storm Front',
    shortName: 'STORM FRONT',
    landmarkName: 'Stormwall Lightning Spire',
    landmarkPos: { x: 180, y: 290, z: 3550 },
    bounds: { minX: -2200, maxX: 2400, minZ: 2900, maxZ: 4300 },
    spawnPos: { x: 60, y: 265, z: 2820, yaw: 0.05 },
    loadRadius: 3600,
    unloadRadius: 5800,
    accent: '#9fa8e8',
    mood: {
      fogColor: new Color3(0.24, 0.28, 0.36),
      fogDensity: 0.000245,
      sunDiffuse: new Color3(0.56, 0.64, 0.82),
      sunIntensity: 1.9,
      hemiDiffuse: new Color3(0.32, 0.38, 0.52),
      hemiGround: new Color3(0.16, 0.17, 0.20),
      hemiIntensity: 0.55,
      envIntensity: 0.48,
      exposureBias: -0.06,
      horizonVec: [0.24, 0.29, 0.38],
      zenithVec: [0.06, 0.09, 0.16],
      stormLightning: true,
    },
  },
];

export const POINTS_OF_INTEREST: PointOfInterest[] = [
  { id: 'poi_carrier_deck', zoneId: 'sea', label: 'CVN-65 HOME', kind: 'landmark', x: 0, z: -1850, altHint: 80 },
  { id: 'poi_escort_east', zoneId: 'sea', label: 'DDG-1000 ESCORT', kind: 'view', x: 540, z: -2100, altHint: 75 },
  { id: 'poi_canyon_arch', zoneId: 'canyon', label: 'MESA NARROWS', kind: 'shortcut', x: 120, z: 420, altHint: 115 },
  { id: 'poi_canyon_basin', zoneId: 'canyon', label: 'RECON CACHE I', kind: 'collectible', x: -140, z: 1680, altHint: 110 },
  { id: 'poi_bay_bridge', zoneId: 'city', label: 'SOLARA BAY', kind: 'view', x: 1320, z: -120, altHint: 170 },
  { id: 'poi_skyline_core', zoneId: 'city', label: 'SKYLINE CORRIDOR', kind: 'landmark', x: 2050, z: 1080, altHint: 200 },
  { id: 'poi_harbor_beacon', zoneId: 'city', label: 'RECON CACHE II', kind: 'collectible', x: 2680, z: 1780, altHint: 185 },
  { id: 'poi_ridge_pass', zoneId: 'ridge', label: 'HIGH SADDLE PASS', kind: 'shortcut', x: -1420, z: 1120, altHint: 280 },
  { id: 'poi_summit_array', zoneId: 'ridge', label: 'SUMMIT RADOME', kind: 'landmark', x: -2080, z: 1980, altHint: 330 },
  { id: 'poi_storm_eye', zoneId: 'storm', label: 'STORM EYE', kind: 'landmark', x: 180, z: 3550, altHint: 260 },
  { id: 'poi_north_spire', zoneId: 'storm', label: 'RECON CACHE III', kind: 'collectible', x: -960, z: 3420, altHint: 290 },
];

export function detectZone(x: number, z: number): WorldZoneDef {
  if (z >= 2900) return WORLD_ZONES.find((zDef) => zDef.id === 'storm')!;
  if (z <= -750) return WORLD_ZONES.find((zDef) => zDef.id === 'sea')!;
  if (x >= 850) return WORLD_ZONES.find((zDef) => zDef.id === 'city')!;
  if (x <= -650) return WORLD_ZONES.find((zDef) => zDef.id === 'ridge')!;
  return WORLD_ZONES.find((zDef) => zDef.id === 'canyon')!;
}

const PROGRESS_KEY = 'sky_lance_world_progress_v1';

export interface WorldProgressSave {
  discoveredZones: ZoneId[];
  collectedPois: string[];
  lastCheckpointZone: ZoneId;
}

export function loadWorldProgress(): WorldProgressSave {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<WorldProgressSave>;
      return {
        discoveredZones: Array.isArray(p.discoveredZones) && p.discoveredZones.length > 0 ? p.discoveredZones : ['sea', 'canyon'],
        collectedPois: Array.isArray(p.collectedPois) ? p.collectedPois : [],
        lastCheckpointZone: p.lastCheckpointZone || 'sea',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    discoveredZones: ['sea', 'canyon'],
    collectedPois: [],
    lastCheckpointZone: 'sea',
  };
}

export function saveWorldProgress(save: WorldProgressSave): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(save));
  } catch {
    // ignore storage errors
  }
}
