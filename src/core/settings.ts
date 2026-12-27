import { GameSettings, QualityPresetId } from './types';

const STORAGE_KEY = 'sky_lance_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'High',
  masterVolume: 0.85,
  sfxVolume: 0.92,
  musicVolume: 0.48,
  invertPitch: false,
  sensitivity: 0.65,
  cameraMode: 'chase',
  autoQualityDone: false,
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const validPresets: QualityPresetId[] = ['Low', 'Medium', 'High', 'Ultra'];
    const quality = parsed.quality && validPresets.includes(parsed.quality) ? parsed.quality : DEFAULT_SETTINGS.quality;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      quality,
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
