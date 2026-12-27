import { Vector3 } from '@babylonjs/core';
import { ZoneId } from './worldZones';

export type MusicCueId = 'theme' | 'tension' | 'action' | 'climax' | 'ending';

export interface StoryDialogueLine {
  speaker: string;
  text: string;
  durationSec: number;
}

export interface CutsceneRailKeyframe {
  pos: [number, number, number];
  target: [number, number, number];
}

export interface ChapterDef {
  id: number; // 1..5
  title: string;
  zoneId: ZoneId;
  objectiveText: string;
  goalType: 'checkpoints' | 'enemies' | 'radars' | 'defend_carrier' | 'boss_storm';
  goalCount: number;
  musicCue: MusicCueId;
  introLine: StoryDialogueLine;
  midLine: StoryDialogueLine;
  completeLine: StoryDialogueLine;
  cutscenePoints: CutsceneRailKeyframe[];
  cutsceneFocusM: number;
  spawnPos: [number, number, number];
  spawnYaw: number;
}

export const STORY_CHAPTERS: ChapterDef[] = [
  {
    id: 1,
    title: 'Calibration',
    zoneId: 'canyon',
    objectiveText: 'Fly 6 canyon gates to calibrate prototype avionics',
    goalType: 'checkpoints',
    goalCount: 6,
    musicCue: 'theme',
    introLine: { speaker: 'CONTROL', text: 'Sunrise test only, Lance One. Keep the prototype inside the canyon.', durationSec: 4.5 },
    midLine: { speaker: 'CONTROL', text: 'Wait—unidentified tracks crossing Solara Bay. No transponders.', durationSec: 4.5 },
    completeLine: { speaker: 'SOLARA', text: 'Mayday! Armed fighters over the skyline! Somebody help!', durationSec: 4.2 },
    cutscenePoints: [
      { pos: [-345, 138, -620], target: [-156, 108, -300] },
      { pos: [-265, 132, -460], target: [-45, 104, -140] },
      { pos: [-155, 128, -300], target: [160, 102, 160] },
    ],
    cutsceneFocusM: 42,
    spawnPos: [-322, 126, -560],
    spawnYaw: 0.563,
  },
  {
    id: 2,
    title: 'First Contact',
    zoneId: 'city',
    objectiveText: 'Intercept 2 Iron Vane scouts over Solara Skyline',
    goalType: 'enemies',
    goalCount: 2,
    musicCue: 'tension',
    introLine: { speaker: 'LANCE 1', text: "I'm a test pilot, Control. Not a fighter ace.", durationSec: 4.2 },
    midLine: { speaker: 'VANE-LEAD', text: "A prototype? Cute. Let's see it bleed.", durationSec: 4.0 },
    completeLine: { speaker: 'CONTROL', text: 'Rogue scouts down. Their radar ridge just went dark-ops.', durationSec: 4.4 },
    cutscenePoints: [
      { pos: [1340, 260, 240], target: [2080, 95, 1140] },
      { pos: [1680, 225, 580], target: [2150, 110, 1220] },
      { pos: [1920, 195, 820], target: [2320, 120, 1350] },
    ],
    cutsceneFocusM: 120,
    spawnPos: [1380, 235, 220],
    spawnYaw: 0.68,
  },
  {
    id: 3,
    title: 'Blind the Ridge',
    zoneId: 'ridge',
    objectiveText: 'Destroy 3 radar stations across the ridge',
    goalType: 'radars',
    goalCount: 3,
    musicCue: 'tension',
    introLine: { speaker: 'CONTROL', text: 'Three radar stations on the ridge. Break their lock.', durationSec: 4.4 },
    midLine: { speaker: 'LANCE 1', text: 'One dish down. Ridge crosswind is brutal up here.', durationSec: 4.2 },
    completeLine: { speaker: 'VANE-LEAD', text: 'Enough games. All units, hit their carrier now!', durationSec: 4.4 },
    cutscenePoints: [
      { pos: [-1760, 440, 1520], target: [-2080, 320, 1980] },
      { pos: [-1870, 410, 1690], target: [-2080, 330, 1980] },
      { pos: [-1940, 395, 1820], target: [-2080, 340, 1980] },
    ],
    cutsceneFocusM: 95,
    spawnPos: [-1150, 395, 1080],
    spawnYaw: -0.78,
  },
  {
    id: 4,
    title: 'Line in the Water',
    zoneId: 'sea',
    objectiveText: 'Defend USS Enterprise from 3 rogue raiders',
    goalType: 'defend_carrier',
    goalCount: 3,
    musicCue: 'action',
    introLine: { speaker: 'CONTROL', text: 'All hands, general quarters! Protect the Enterprise!', durationSec: 4.4 },
    midLine: { speaker: 'LANCE 1', text: 'DDG escorts are holding. Forming up on the bow.', durationSec: 4.2 },
    completeLine: { speaker: 'CONTROL', text: "Deck is clear. Vane-Lead's retreating into the northern storm.", durationSec: 4.5 },
    cutscenePoints: [
      { pos: [350, 82, -2180], target: [80, 26, -1880] },
      { pos: [260, 72, -2040], target: [0, 32, -1850] },
      { pos: [140, 64, -1960], target: [-120, 36, -1720] },
    ],
    cutsceneFocusM: 140,
    spawnPos: [95, 132, -1580],
    spawnYaw: 0.08,
  },
  {
    id: 5,
    title: 'Eye of the Storm',
    zoneId: 'storm',
    objectiveText: 'Defeat Vane-Lead inside the lightning storm front',
    goalType: 'boss_storm',
    goalCount: 2,
    musicCue: 'climax',
    introLine: { speaker: 'VANE-LEAD', text: 'Follow me into the lightning, test pilot.', durationSec: 4.2 },
    midLine: { speaker: 'LANCE 1', text: "Lightning's everywhere—holding steady on instruments.", durationSec: 4.2 },
    completeLine: { speaker: 'VANE-LEAD', text: 'You held this sky alone. All units, stand down.', durationSec: 5.0 },
    cutscenePoints: [
      { pos: [-260, 270, 2900], target: [180, 175, 3550] },
      { pos: [-80, 255, 3080], target: [180, 195, 3550] },
      { pos: [80, 235, 3220], target: [180, 205, 3550] },
    ],
    cutsceneFocusM: 165,
    spawnPos: [60, 265, 2820],
    spawnYaw: 0.05,
  },
];

export const ENDING_LINES: StoryDialogueLine[] = [
  { speaker: 'VANE-LEAD', text: 'You held this sky alone. All units, stand down.', durationSec: 4.5 },
  { speaker: 'CONTROL', text: 'Deck lights on, Lance One. Bring the prototype home.', durationSec: 4.5 },
  { speaker: 'LANCE 1', text: 'Not bad for a test flight.', durationSec: 5.0 },
];

export const ENDING_RAIL: CutsceneRailKeyframe[] = [
  { pos: [195, 58, -2140], target: [0, 28, -1850] },
  { pos: [110, 44, -2010], target: [0, 26, -1840] },
  { pos: [-88, 62, -1690], target: [0, 24, -1850] },
  { pos: [-220, 118, -1480], target: [0, 32, -1850] },
];

export const STORY_SAVE_KEY = 'sky_lance_story_v1';

export interface StorySaveState {
  version: 1;
  currentChapter: number; // 1..5
  unlockedChapter: number; // 1..5
  completedChapters: number[];
  endingSeen: boolean;
}

export function loadStorySave(): StorySaveState {
  try {
    const raw = localStorage.getItem(STORY_SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<StorySaveState>;
      if (p.version === 1) {
        return {
          version: 1,
          currentChapter: Math.max(1, Math.min(5, p.currentChapter ?? 1)),
          unlockedChapter: Math.max(1, Math.min(5, p.unlockedChapter ?? 1)),
          completedChapters: Array.isArray(p.completedChapters) ? p.completedChapters : [],
          endingSeen: Boolean(p.endingSeen),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    version: 1,
    currentChapter: 1,
    unlockedChapter: 1,
    completedChapters: [],
    endingSeen: false,
  };
}

export function saveStorySave(state: StorySaveState): void {
  try {
    localStorage.setItem(STORY_SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function sampleRail(keys: CutsceneRailKeyframe[], t: number): { pos: Vector3; target: Vector3 } {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (keys.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(keys.length - 1, i0 + 1);
  const f = scaled - i0;
  // Smooth cubic ease
  const e = f * f * (3 - 2 * f);
  const pos = Vector3.Lerp(new Vector3(...keys[i0].pos), new Vector3(...keys[i1].pos), e);
  const target = Vector3.Lerp(new Vector3(...keys[i0].target), new Vector3(...keys[i1].target), e);
  return { pos, target };
}
