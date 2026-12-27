export type QualityPresetId = 'Low' | 'Medium' | 'High' | 'Ultra';

export type CameraMode = 'chase' | 'lockon' | 'cockpit';

export type GamePhase = 'loading' | 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
export type DifficultyLevel = 'easy' | 'normal' | 'hard';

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

export interface DifficultyConfig {
  id: DifficultyLevel;
  name: string;
  // Damage multipliers
  enemyDamageMult: number;   // how much damage enemies deal to player
  playerDamageMult: number;  // how much damage player deals to enemies
  // AI behavior
  enemyReactionTimeOffsetMs: number; // added to AI reaction (positive = slower)
  lockTimeMult: number;      // how long it takes to lock on (1.0 = baseline)
  maxSimultaneousEnemies: number;
  aiAggressionMult: number;  // how aggressively AI pursues/attacks
  // Checkpoint frequency
  checkpointIntervalMult: number; // 1.0 = baseline, higher = more frequent checkpoints
  // Player tolerance
  stallSpeedMult: number;    // higher = easier to stall
  gForceLimitMult: number;   // higher = more G tolerance before effects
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
  difficulty: DifficultyLevel;
  colorblindMode: 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';
  controlRemap: Record<string, string>; // action -> key code mapping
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

/**
 * Mid-mission checkpoint state — autosaved before major challenges.
 * Enables instant retry without restarting the whole chapter.
 */
export interface CheckpointState {
  version: number;
  chapterId: number;
  missionTime: number;
  score: number;
  playerPos: { x: number; y: number; z: number };
  playerVel: { x: number; y: number; z: number };
  playerSpeed: number;
  playerThrottle: number;
  playerAfterburner: boolean;
  playerHp: number;
  playerAmmo: number;
  playerMissiles: number;
  playerFlares: number;
  enemies: Array<{ id: string; alive: boolean; hp: number; pos: { x: number; y: number; z: number } }>;
  radars: Array<{ id: string; alive: boolean; hp: number }>;
  checkpointIdx: number;
  chapterKills: number;
  chapterRadars: number;
  collectedPois: string[];
}

export const CHECKPOINT_KEY = 'sky_lance_checkpoint_v1';

export function loadCheckpoint(): CheckpointState | null {
  try {
    const raw = localStorage.getItem(CHECKPOINT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<CheckpointState>;
    if (p.version === 1 && p.chapterId) {
      return p as CheckpointState;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveCheckpoint(state: CheckpointState): void {
  try {
    localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function clearCheckpoint(): void {
  try {
    localStorage.removeItem(CHECKPOINT_KEY);
  } catch {
    // ignore
  }
}
