export type QualityPresetId = 'Low' | 'Medium' | 'High' | 'Ultra';

export type CameraMode = 'chase' | 'lockon' | 'cockpit';

export type GamePhase = 'loading' | 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type AIState = 'patrol' | 'pursue' | 'evade' | 'break';

export interface QualityPresetConfig {
  id: QualityPresetId;
  hardwareScaling: number;
  shadowMapSize: number;
  shadowCascades: number;
  enableShadows: boolean;
  ssaoEnabled: boolean;
  ssaoRatio: number;
  ssaoSamples: number;
  bloomEnabled: boolean;
  fxaaEnabled: boolean;
  sharpenEnabled: boolean;
  grainEnabled: boolean;
  motionBlurEnabled: boolean;
  cloudLayers: number;
  rockInstances: number;
  terrainSubdivisions: number;
  maxParticleMultiplier: number;
  exposure: number;
}

export interface GameSettings {
  quality: QualityPresetId;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  invertPitch: boolean;
  sensitivity: number;
  cameraMode: CameraMode;
  autoQualityDone: boolean;
}

export interface ProjectedMarker {
  id: string;
  label: string;
  type: 'enemy' | 'radar' | 'carrier' | 'waypoint';
  x: number; // 0..1 screen normalized
  y: number; // 0..1 screen normalized
  inFront: boolean;
  distance: number;
  hpRatio: number;
  isLocked: boolean;
  isLocking: boolean;
  lockProgress: number; // 0..1
  aiState?: AIState;
}

export interface HudSnapshot {
  phase: GamePhase;
  speedMs: number;
  speedKnots: number;
  altitudeM: number;
  headingDeg: number;
  throttle: number; // 0..1.3 (>1 = afterburner)
  afterburner: boolean;
  stalling: boolean;
  gForce: number;
  hp: number;
  maxHp: number;
  repairing: boolean;
  ammo: number;
  maxAmmo: number;
  ammoReloading: boolean;
  ammoReloadProgress: number; // 0..1
  missiles: number;
  maxMissiles: number;
  missileReloadProgress: number; // 0..1 progress toward next missile
  flares: number;
  maxFlares: number;
  flareCooldown: number;
  missileWarning: boolean;
  lockTargetId: string | null;
  lockTargetLabel: string;
  lockProgress: number;
  locked: boolean;
  cameraMode: CameraMode;
  enemiesRemaining: number;
  radarsRemaining: number;
  canyonCheckpoint: number;
  canyonTotalCheckpoints: number;
  missionStage: string;
  missionTime: number;
  score: number;
  killFeed: string;
  markers: ProjectedMarker[];
  pitchDeg: number;
  rollDeg: number;
  nearMissActive: boolean;
  gVignette: number; // 0..1
  hudCalm: boolean;
  photoMode: boolean;
  photoHideHud: boolean;
  currentZoneId: string;
  currentZoneName: string;
  discoveredZones: string[];
  collectedPois: string[];
  playerX: number;
  playerZ: number;
  streamedCount: number;
  chapterId: number;
  chapterTitle: string;
  chapterObjective: string;
  cutsceneActive: boolean;
  subtitleSpeaker: string;
  subtitleText: string;
  endingCredits: boolean;
  radarBlips: Array<{ id: string; x: number; y: number; color: string; kind: 'enemy' | 'radar' | 'cp' | 'carrier' }>;
  offscreenArrow: { x: number; y: number; angleDeg: number; label: string; distM: number; color: string } | null;
  tutorialStep: number; // 0 = hidden/done, 1..5 = active Chapter 1 coach step
  tutorialTitle: string;
  tutorialBody: string;
  tutorialTarget: '' | 'stick' | 'throttle' | 'gun' | 'msl' | 'flr';
  oobWarning: 'none' | 'warn' | 'critical';
  oobCountdown: number; // seconds left before auto-turnback
}

export interface PerfSnapshot {
  fps: number;
  avgFps: number;
  onePercentLow: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  activeMeshes: number;
  textureMemoryMB: number;
  preset: QualityPresetId;
}
