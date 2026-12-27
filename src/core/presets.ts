import {
  DifficultyConfig,
  DifficultyLevel,
  QualityPresetConfig,
  QualityPresetId,
} from './types';

export const QUALITY_PRESETS: Record<QualityPresetId, QualityPresetConfig> = {
  Low: {
    id: 'Low',
    hardwareScaling: 1.35,
    shadowMapSize: 512,
    shadowCascades: 2,
    enableShadows: false,
    ssaoEnabled: false,
    ssaoRatio: 0.5,
    ssaoSamples: 4,
    bloomEnabled: false,
    fxaaEnabled: false,
    sharpenEnabled: false,
    grainEnabled: false,
    motionBlurEnabled: false,
    cloudLayers: 8,
    rockInstances: 110,
    terrainSubdivisions: 140,
    maxParticleMultiplier: 0.45,
    exposure: 1.05,
  },
  Medium: {
    id: 'Medium',
    hardwareScaling: 1.1,
    shadowMapSize: 1024,
    shadowCascades: 2,
    enableShadows: true,
    ssaoEnabled: false,
    ssaoRatio: 0.5,
    ssaoSamples: 8,
    bloomEnabled: true,
    fxaaEnabled: true,
    sharpenEnabled: false,
    grainEnabled: false,
    motionBlurEnabled: false,
    cloudLayers: 16,
    rockInstances: 220,
    terrainSubdivisions: 180,
    maxParticleMultiplier: 0.75,
    exposure: 1.02,
  },
  High: {
    id: 'High',
    hardwareScaling: 1.0,
    shadowMapSize: 2048,
    shadowCascades: 2,
    enableShadows: true,
    ssaoEnabled: true,
    ssaoRatio: 0.5,
    ssaoSamples: 10,
    bloomEnabled: true,
    fxaaEnabled: true,
    sharpenEnabled: true,
    grainEnabled: true,
    motionBlurEnabled: true,
    cloudLayers: 24,
    rockInstances: 280,
    terrainSubdivisions: 210,
    maxParticleMultiplier: 1.0,
    exposure: 1.0,
  },
  Ultra: {
    id: 'Ultra',
    hardwareScaling: 0.9,
    shadowMapSize: 4096,
    shadowCascades: 4,
    enableShadows: true,
    ssaoEnabled: true,
    ssaoRatio: 0.75,
    ssaoSamples: 16,
    bloomEnabled: true,
    fxaaEnabled: true,
    sharpenEnabled: true,
    grainEnabled: true,
    motionBlurEnabled: true,
    cloudLayers: 36,
    rockInstances: 440,
    terrainSubdivisions: 260,
    maxParticleMultiplier: 1.3,
    exposure: 1.0,
  },
};

export function pickPresetFromBenchFps(fps: number): QualityPresetId {
  if (fps >= 58) return 'High';
  if (fps >= 40) return 'Medium';
  return 'Low';
}

/**
 * Industry-standard difficulty configurations applied as runtime multipliers.
 * Never baked into level files — player can change mid-campaign without invalidating saves.
 */
export const DIFFICULTY_PRESETS: Record<DifficultyLevel, DifficultyConfig> = {
  easy: {
    id: 'easy',
    name: 'EASY',
    enemyDamageMult: 0.7,      // enemies deal 30% less damage
    playerDamageMult: 1.3,     // player deals 30% more damage
    enemyReactionTimeOffsetMs: 150, // AI reacts 150ms slower
    lockTimeMult: 0.75,        // locks on 25% faster
    maxSimultaneousEnemies: 2, // fewer bandits at once
    aiAggressionMult: 0.7,     // less aggressive pursuit
    checkpointIntervalMult: 1.5, // more frequent checkpoints
    stallSpeedMult: 0.85,      // harder to stall
    gForceLimitMult: 1.2,      // more G tolerance
  },
  normal: {
    id: 'normal',
    name: 'NORMAL',
    enemyDamageMult: 1.0,
    playerDamageMult: 1.0,
    enemyReactionTimeOffsetMs: 0,
    lockTimeMult: 1.0,
    maxSimultaneousEnemies: 3,
    aiAggressionMult: 1.0,
    checkpointIntervalMult: 1.0,
    stallSpeedMult: 1.0,
    gForceLimitMult: 1.0,
  },
  hard: {
    id: 'hard',
    name: 'HARD',
    enemyDamageMult: 1.3,      // enemies deal 30% more damage
    playerDamageMult: 0.8,     // player deals 20% less damage
    enemyReactionTimeOffsetMs: -100, // AI reacts 100ms faster
    lockTimeMult: 1.25,        // locks on 25% slower
    maxSimultaneousEnemies: 4, // more bandits at once
    aiAggressionMult: 1.3,     // more aggressive pursuit
    checkpointIntervalMult: 0.7, // fewer checkpoints
    stallSpeedMult: 1.15,      // easier to stall
    gForceLimitMult: 0.85,     // less G tolerance
  },
};

export function getDifficultyConfig(level: DifficultyLevel): DifficultyConfig {
  return DIFFICULTY_PRESETS[level];
}
