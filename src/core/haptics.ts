/**
 * Lightweight native-feel haptic feedback wrapper for Android/mobile WebView.
 * Silently no-ops on desktop browsers or devices without vibration support.
 */
let enabled = true;

export function setHapticsEnabled(on: boolean) {
  enabled = on;
}

function pulse(pattern: number | number[]) {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported vibration errors
  }
}

export const haptics = {
  tap: () => pulse(10),
  toggle: () => pulse(14),
  fire: () => pulse(8),
  missile: () => pulse([18, 22, 28]),
  flare: () => pulse([12, 16, 12]),
  lock: () => pulse(16),
  detent: () => pulse(12),
  impact: () => pulse([45, 24, 65]),
};
