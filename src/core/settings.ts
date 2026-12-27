import { DifficultyLevel, GameSettings, QualityPresetId } from './types';

const STORAGE_KEY = 'sky_lance_settings_v2';

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'High',
  masterVolume: 0.85,
  sfxVolume: 0.92,
  musicVolume: 0.48,
  invertPitch: false,
  sensitivity: 0.65,
  cameraMode: 'chase',
  autoQualityDone: false,
  difficulty: 'normal',
  colorblindMode: 'none',
  controlRemap: {},
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const validPresets: QualityPresetId[] = ['Low', 'Medium', 'High', 'Ultra'];
    const quality = parsed.quality && validPresets.includes(parsed.quality) ? parsed.quality : DEFAULT_SETTINGS.quality;
    const validDifficulties: DifficultyLevel[] = ['easy', 'normal', 'hard'];
    const difficulty =
      parsed.difficulty && validDifficulties.includes(parsed.difficulty)
        ? parsed.difficulty
        : DEFAULT_SETTINGS.difficulty;
    const validColorblindModes: ('none' | 'protanopia' | 'deuteranopia' | 'tritanopia')[] = [
      'none',
      'protanopia',
      'deuteranopia',
      'tritanopia',
    ];
    const colorblindMode =
      parsed.colorblindMode && validColorblindModes.includes(parsed.colorblindMode)
        ? parsed.colorblindMode
        : DEFAULT_SETTINGS.colorblindMode;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      quality,
      difficulty,
      colorblindMode,
      controlRemap: parsed.controlRemap ?? {},
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors in private mode
  }
}
