import {
  Color3,
  Engine,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  StandardMaterial,
  UniversalCamera,
  Vector3,
} from '@babylonjs/core';
import { loadNormalizedModel } from '../assets/loader';
import { AudioEngine } from '../core/audio';
import { haptics } from '../core/haptics';
import { InputManager } from '../core/input';
import { PerfMonitor } from '../core/perf';
import {
  DIFFICULTY_PRESETS,
  QUALITY_PRESETS,
  pickPresetFromBenchFps,
} from '../core/presets';
import { loadSettings, saveSettings } from '../core/settings';
import {
  CameraMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  PerfSnapshot,
  ProjectedMarker,
  QualityPresetId,
} from '../core/types';
import { WorldEnvironment, createWorldEnvironment } from '../render/environment';
import { PostPipeline } from '../render/pipeline';
import { CANYON_CHECKPOINTS, CARRIER_POS, canyonCenterX, canyonHalfWidth, getTerrainHeight } from '../render/terrainData';
import { VfxManager } from '../render/vfx';
import { EnemyJet } from './ai';
import { CameraRig } from './cameraRig';
import { PlayerJet } from './jetController';
import {
  ChapterDef,
  ENDING_LINES,
  ENDING_RAIL,
  STORY_CHAPTERS,
  StoryDialogueLine,
  StorySaveState,
  loadStorySave,
  sampleRail,
  saveStorySave,
} from './story';
import {
  CheckpointState,
  CHECKPOINT_KEY,
  clearCheckpoint,
  loadCheckpoint,
  saveCheckpoint,
} from '../core/types';
import { GameWorldObjects, buildWorldObjects } from './world';
import { WorldStreamer } from './worldStreamer';
import {
  POINTS_OF_INTEREST,
  WORLD_ZONES,
  WorldProgressSave,
  ZoneId,
  detectZone,
  loadWorldProgress,
  saveWorldProgress,
} from './worldZones';

interface Bullet {
  mesh: Mesh;
  vel: Vector3;
  age: number;
  maxAge: number;
  fromPlayer: boolean;
}

interface ActiveMissile {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  dir: Vector3;
  speed: number;
  fromPlayer: boolean;
  targetId: string | null;
  age: number;
  maxAge: number;
  streak: ReturnType<VfxManager['attachMissileStreak']>;
  audioId: string;
}

export interface SkyLanceHooks {
  onHud: (hud: HudSnapshot) => void;
  onPerf: (perf: PerfSnapshot) => void;
  onPhase: (phase: GamePhase) => void;
  onSettings: (settings: GameSettings) => void;
  onLoadingText: (text: string) => void;
}

export class SkyLanceGame {
  public engine: Engine;
  public scene: Scene;
  public camera: UniversalCamera;
  public cameraRig: CameraRig;
  public env!: WorldEnvironment;
  public pipeline!: PostPipeline;
  public world!: GameWorldObjects;
  public streamer!: WorldStreamer;
  public worldProgress: WorldProgressSave = loadWorldProgress();
  public storySave: StorySaveState = loadStorySave();
  public currentChapter: ChapterDef = STORY_CHAPTERS[this.storySave.currentChapter - 1] ?? STORY_CHAPTERS[0];
  public currentZoneId: ZoneId = 'sea';
  public currentZoneName = 'Open Sea Carrier Group';
  public player!: PlayerJet;
  public vfx!: VfxManager;
  public enemies: EnemyJet[] = [];
  public input: InputManager;
  public audio: AudioEngine;
  public perf!: PerfMonitor;

  public settings: GameSettings;
  public get difficulty() {
    return DIFFICULTY_PRESETS[this.settings.difficulty];
  }
  public phase: GamePhase = 'loading';
  private hooks: SkyLanceHooks;

  private bullets: Bullet[] = [];
  private missiles: ActiveMissile[] = [];
  private missileWingSide = 1;
  private missileTemplateRoot: Mesh | null = null;
  private tracerMatPlayer!: StandardMaterial;
  private tracerMatEnemy!: StandardMaterial;

  private shotParam: number | null = null;
  public showPerf = false;
  private botMode = false;
  private startInPhoto = false;
  private startEndingParam = false;
  private chapterParam: number | null = null;

  // Story cutscene & radio subtitle state
  private cutsceneActive = false;
  private cutsceneIsEnding = false;
  private cutsceneElapsed = 0;
  private cutsceneDuration = 6.5;
  private cutsceneMidTriggered = false;
  private subtitleSpeaker = '';
  private subtitleText = '';
  private subtitleTimer = 0;
  private endingCredits = false;
  private endingLineIdx = 0;
  private chapterKills = 0;
  private chapterRadars = 0;

  // Dramatic crash sequence state
  private crashActive = false;
  private crashTimer = 0;
  private crashPos = Vector3.Zero();
  public defeatReason = '';
  private spawnGraceTimer = 0;
  private nextChapterTimer: number | null = null;

  // Interactive Chapter 1 onboarding tutorial state (0 = off/done, 1..5 = active step)
  private tutorialStep = 0;
  private tutorialTimer = 0;
  private tutorialSkipped = false;

  // Out-of-bounds escalating warning & automatic return-to-airspace state
  private oobWarning: 'none' | 'warn' | 'critical' = 'none';
  private oobCriticalTimer = 0;
  private readonly oobAutoTurnSec = 5.0;

  private lockTargetId: string | null = null;
  private lockProgress = 0;
  private cannonCooldown = 0;
  private checkpointIdx = 0;
  private missionTime = 0;
  private score = 0;
  private checkpointTimer = 0;
  private checkpointInterval = 45; // seconds between autosave checkpoints
  private lastCheckpointTime = 0;
  private killFeed = '';
  private killFeedTimer = 0;
  private elapsed = 0;

  private timeScale = 1.0;
  private nearMissTimer = 0;
  private nearMissCooldown = 0;
  private gVignette = 0;
  private lastActionTime = 0;
  private uiAccum = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, hooks: SkyLanceHooks) {
    this.hooks = hooks;
    this.settings = loadSettings();

    const params = new URLSearchParams(window.location.search);
    const shotStr = params.get('shot');
    if (shotStr) {
      const n = parseInt(shotStr, 10);
      if (n >= 1 && n <= 6) this.shotParam = n;
    }
    this.showPerf = params.get('perf') === '1';
    this.botMode = params.get('bot') === '1';
    this.startInPhoto = params.get('photo') === '1';
    this.startEndingParam = params.get('ending') === '1';
    const chStr = params.get('chapter');
    if (chStr) {
      const n = parseInt(chStr, 10);
      if (n >= 1 && n <= 5) this.chapterParam = n;
    }

    const isNativeMobile = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    const needsScreenshotBuffer = Boolean(this.shotParam) || this.showPerf || this.botMode;

    this.engine = new Engine(canvas, !isNativeMobile, {
      preserveDrawingBuffer: needsScreenshotBuffer,
      stencil: false,
      antialias: !isNativeMobile,
      powerPreference: 'high-performance',
      adaptToDeviceRatio: true,
    });

    const preset = QUALITY_PRESETS[this.settings.quality];
    this.applySmartScaling(preset.id);

    this.scene = new Scene(this.engine);
    this.scene.skipPointerMovePicking = true;
    this.scene.pointerMovePredicate = () => false;
    this.scene.skipFrustumClipping = false;
    // ~42mm equivalent cinematic FOV
    this.camera = new UniversalCamera('mainCam', new Vector3(0, 130, -1460), this.scene);
    this.camera.fov = 0.72; // ~41 degrees vertical FOV
    this.camera.minZ = 0.4;
    this.camera.maxZ = 64000;
    this.cameraRig = new CameraRig(this.camera, canvas);

    this.input = new InputManager(canvas);
    this.input.invertPitch = this.settings.invertPitch;
    this.input.sensitivity = this.settings.sensitivity;

    this.audio = new AudioEngine();
    this.audio.setVolumes(this.settings.masterVolume, this.settings.sfxVolume, this.settings.musicVolume);
    // Unlock audio cleanly on first touch/click/key on Android WebView & desktop browsers
    const unlockOnce = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
  }

  public async init() {
    const preset = QUALITY_PRESETS[this.settings.quality];

    this.hooks.onLoadingText('Building sunrise atmosphere, coastal canyon & ocean...');
    this.env = createWorldEnvironment(this.scene, preset);
    this.pipeline = new PostPipeline(this.scene, this.camera, preset, this.env.sunDisc);
    this.perf = new PerfMonitor(this.engine, this.scene);
    this.vfx = new VfxManager(this.scene);

    this.tracerMatPlayer = new StandardMaterial('tracerPlayer', this.scene);
    this.tracerMatPlayer.emissiveColor = new Color3(2.8, 2.0, 0.7);
    this.tracerMatPlayer.disableLighting = true;

    this.tracerMatEnemy = new StandardMaterial('tracerEnemy', this.scene);
    this.tracerMatEnemy.emissiveColor = new Color3(2.6, 0.65, 0.35);
    this.tracerMatEnemy.disableLighting = true;

    this.hooks.onLoadingText('Initializing Havok physics, carrier & Solara airspace...');
    this.world = await buildWorldObjects(this.scene, this.env.shadowGenerator, preset.rockInstances);
    this.streamer = new WorldStreamer(this.scene, this.env.shadowGenerator);
    await this.streamer.ensureZoneLoaded('sea');

    this.hooks.onLoadingText('Preparing F/A-18 fighter & enemy squadron...');
    this.player = new PlayerJet(this.scene, this.vfx);
    await this.player.loadModel(this.scene, this.env.shadowGenerator);
    this.player.setDifficulty(this.difficulty);

    // Load missile template mesh for visual missiles
    try {
      const mModel = await loadNormalizedModel(this.scene, 'missile', { targetDimension: 'length' });
      const first = mModel.meshes.find((m) => m instanceof Mesh) as Mesh | undefined;
      if (first) {
        first.setEnabled(false);
        this.missileTemplateRoot = first;
      }
      mModel.root.dispose();
    } catch {
      this.missileTemplateRoot = null;
    }

    await this.spawnEnemies();
    this.pipeline.refreshGodRayExclusions();

    // Run lightweight auto-benchmark once on real first launch (skip on ?shot=, ?bot=, or ?perf=)
    if (!this.settings.autoQualityDone && !this.shotParam && !this.botMode && !this.showPerf) {
      this.hooks.onLoadingText('Calibrating visual quality preset...');
      await this.runAutoBenchmark();
    }

    // Ensure HDRI skybox, shaders, and initial meshes are ready before revealing the title screen
    this.hooks.onLoadingText('Finalizing lighting & shaders...');
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      const timer = setTimeout(done, 4000);
      this.scene.executeWhenReady(() => {
        clearTimeout(timer);
        done();
      });
    });

    if (this.shotParam) {
      await this.applyCameraBookmark(this.shotParam);
      this.setPhase('playing');
    } else if (this.startEndingParam) {
      this.setPhase('playing');
      this.triggerEndingCutscene();
    } else if (this.chapterParam) {
      this.startChapter(this.chapterParam, true);
    } else if (this.startInPhoto) {
      this.startMission();
      this.togglePhotoMode(true);
    } else if (this.botMode) {
      this.startMission();
    } else {
      this.setPhase('title');
    }

    this.startLoop();
  }

  private async runAutoBenchmark(): Promise<void> {
    return new Promise((resolve) => {
      const frames: number[] = [];
      let start = performance.now();
      let last = start;
      const sample = () => {
        const now = performance.now();
        frames.push(now - last);
        last = now;
        this.scene.render();
        if (now - start < 1200) {
          requestAnimationFrame(sample);
        } else {
          const avgMs = frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length);
          const estFps = 1000 / Math.max(1, avgMs);
          const picked = pickPresetFromBenchFps(estFps);
          this.settings.autoQualityDone = true;
          this.setQuality(picked, false);
          saveSettings(this.settings);
          this.hooks.onSettings({ ...this.settings });
          resolve();
        }
      };
      requestAnimationFrame(sample);
    });
  }

  private async spawnEnemies() {
    for (const e of this.enemies) {
      e.root.dispose();
    }
    this.enemies = [];

    const maxEnemies = this.difficulty.maxSimultaneousEnemies;
    const specs = [
      { id: 'f118_1', label: 'BANDIT 1', x: canyonCenterX(180) - 220, y: 210, z: 120, px: canyonCenterX(400), pz: 400, ang: 0.4 },
      { id: 'f118_2', label: 'BANDIT 2', x: canyonCenterX(620) + 210, y: 245, z: 620, px: canyonCenterX(900), pz: 900, ang: 2.1 },
      { id: 'f118_3', label: 'BANDIT 3', x: canyonCenterX(1550) - 200, y: 260, z: 1550, px: canyonCenterX(1600), pz: 1600, ang: 3.7 },
      { id: 'f118_4', label: 'BANDIT 4', x: canyonCenterX(2300) + 240, y: 280, z: 2300, px: canyonCenterX(2100), pz: 2100, ang: 5.0 },
    ].slice(0, maxEnemies);

    for (const s of specs) {
      const jet = new EnemyJet(
        s.id,
        s.label,
        new Vector3(s.x, s.y, s.z),
        new Vector3(s.px, s.y, s.pz),
        s.ang,
        this.scene,
        this.vfx
      );
      await jet.loadModel(this.scene, this.env.shadowGenerator);
      jet.setDifficulty(this.difficulty);
      this.enemies.push(jet);
    }
  }

  public setPhase(phase: GamePhase) {
    this.phase = phase;
    this.hooks.onPhase(phase);
  }

  public startMission() {
    this.startChapter(this.storySave.currentChapter || 1, true);
  }

  public startChapter(chapterId: number, playIntroCutscene = true) {
    if (this.nextChapterTimer !== null) {
      clearTimeout(this.nextChapterTimer);
      this.nextChapterTimer = null;
    }
    const ch = STORY_CHAPTERS[Math.max(0, Math.min(STORY_CHAPTERS.length - 1, chapterId - 1))];
    this.currentChapter = ch;
    this.storySave.currentChapter = ch.id;
    saveStorySave(this.storySave);

    this.input.resetControls();
    this.audio.unlock();
    this.audio.setMusicCue(ch.musicCue);
    this.checkpointIdx = 0;
    this.chapterKills = 0;
    this.chapterRadars = 0;
    this.cutsceneMidTriggered = false;
    this.endingCredits = false;
    this.cutsceneIsEnding = false;
    this.missionTime = 0;
    this.score = 0;
    this.lockTargetId = null;
    this.lockProgress = 0;
    this.killFeed = '';
    this.spawnGraceTimer = 2.5;
    this.tutorialSkipped = false;
    this.tutorialStep = ch.id === 1 ? 1 : 0;
    this.tutorialTimer = 0;

    void this.streamer.ensureZoneLoaded(ch.zoneId);
    this.player.reset(new Vector3(...ch.spawnPos), ch.spawnYaw);
    this.cameraRig.resetChase(this.player.position, this.player.getForward());
    const zDef = WORLD_ZONES.find((z) => z.id === ch.zoneId)!;
    this.currentZoneId = zDef.id;
    this.currentZoneName = zDef.name;
    this.env.blendMood(zDef.mood, 1, ch.zoneId === 'storm' ? 0.65 : 0, true);

    this.timeScale = 1.0;
    this.nearMissTimer = 0;
    this.nearMissCooldown = 0;
    this.crashActive = false;
    this.crashTimer = 0;
    this.defeatReason = '';
    this.vfx.clearDebris();
    this.gVignette = 0;
    this.lastActionTime = this.elapsed;

    // Reset radars
    for (const r of this.world.radars) {
      r.alive = true;
      r.hp = r.maxHp;
      r.root.setEnabled(true);
    }
    // Reset checkpoints visuals
    this.world.checkpointRings.forEach((ring, i) => {
      ring.setEnabled(ch.id === 1);
      const m = ring.material as StandardMaterial;
      m.emissiveColor = i === 0 ? new Color3(1.1, 0.85, 0.35) : new Color3(0.65, 0.55, 0.38);
      m.alpha = i === 0 ? 0.34 : 0.14;
    });
    void this.spawnEnemies();
    this.clearProjectiles();
    this.setPhase('playing');

    if (playIntroCutscene && !this.botMode) {
      this.cutsceneActive = true;
      this.cutsceneElapsed = 0;
      this.cutsceneDuration = 5.6;
      this.pipeline.setPhotoDof(true, ch.cutsceneFocusM, 2.8);
      this.showSubtitle(ch.introLine);
    } else {
      this.cutsceneActive = false;
      this.pipeline.setPhotoDof(false);
      this.showSubtitle(ch.introLine);
    }
  }

  public showSubtitle(line: StoryDialogueLine) {
    this.subtitleSpeaker = line.speaker;
    this.subtitleText = line.text;
    this.subtitleTimer = line.durationSec;
  }

  public skipCutscene() {
    if (!this.cutsceneActive) return;
    if (this.cutsceneIsEnding) {
      this.endingCredits = true;
      this.pipeline.setPhotoDof(false);
      return;
    }
    this.cutsceneActive = false;
    this.pipeline.setPhotoDof(false);
    // Clear any stray held touch/key inputs from the cutscene & spawn cleanly at the chapter's safe entry point!
    this.input.resetControls();
    const ch = this.currentChapter;
    this.player.reset(new Vector3(...ch.spawnPos), ch.spawnYaw);
    this.cameraRig.resetChase(this.player.position, this.player.getForward());
    this.clearProjectiles();
    this.spawnGraceTimer = 2.5;
    this.timeScale = 1.0;
    this.nearMissTimer = 0;
  }

  public triggerEndingCutscene() {
    this.storySave.endingSeen = true;
    saveStorySave(this.storySave);
    void this.streamer.ensureZoneLoaded('sea');
    const sea = WORLD_ZONES.find((z) => z.id === 'sea')!;
    this.currentZoneId = 'sea';
    this.currentZoneName = 'USS Enterprise · Stand Down';
    this.env.blendMood(
      { ...sea.mood, stormLightning: true, fogColor: new Color3(0.32, 0.34, 0.42), fogDensity: 0.00018 },
      1,
      0.4,
      true
    );
    this.player.reset(new Vector3(0, 32, -1920), 0);
    this.cutsceneActive = true;
    this.cutsceneIsEnding = true;
    this.cutsceneElapsed = 0;
    this.cutsceneDuration = 14.0;
    this.endingCredits = true;
    this.endingLineIdx = 0;
    this.audio.setMusicCue('ending');
    this.pipeline.setPhotoDof(true, 130, 3.2);
    this.showSubtitle(ENDING_LINES[0]);
  }

  private completeCurrentChapter() {
    const id = this.currentChapter.id;
    if (!this.storySave.completedChapters.includes(id)) {
      this.storySave.completedChapters.push(id);
    }
    if (id < 5) {
      this.storySave.unlockedChapter = Math.max(this.storySave.unlockedChapter, id + 1);
      this.storySave.currentChapter = id + 1;
    }
    saveStorySave(this.storySave);
    this.showSubtitle(this.currentChapter.completeLine);

    if (id === 5) {
      this.triggerEndingCutscene();
    } else {
      if (this.nextChapterTimer !== null) clearTimeout(this.nextChapterTimer);
      this.nextChapterTimer = window.setTimeout(() => {
        this.nextChapterTimer = null;
        if (this.phase === 'playing' && this.currentChapter.id === id) {
          this.startChapter(id + 1, true);
        }
      }, 4200);
    }
  }

  // ---- Checkpoint system ----

  private saveCheckpoint() {
    const state: CheckpointState = {
      version: 1,
      chapterId: this.currentChapter.id,
      missionTime: this.missionTime,
      score: this.score,
      playerPos: { x: this.player.position.x, y: this.player.position.y, z: this.player.position.z },
      playerVel: { x: this.player.velocity.x, y: this.player.velocity.y, z: this.player.velocity.z },
      playerSpeed: this.player.speed,
      playerThrottle: this.player.throttle,
      playerAfterburner: this.player.afterburner,
      playerHp: this.player.hp,
      playerAmmo: this.player.ammo,
      playerMissiles: this.player.missiles,
      playerFlares: this.player.flares,
      enemies: this.enemies.filter((e) => e.alive).map((e) => ({
        id: e.id,
        alive: e.alive,
        hp: e.hp,
        pos: { x: e.position.x, y: e.position.y, z: e.position.z },
      })),
      radars: this.world.radars.map((r) => ({
        id: r.id,
        alive: r.alive,
        hp: r.hp,
      })),
      checkpointIdx: this.checkpointIdx,
      chapterKills: this.chapterKills,
      chapterRadars: this.chapterRadars,
      collectedPois: [...this.worldProgress.collectedPois],
    };
    saveCheckpoint(state);
    this.setKillFeed('CHECKPOINT SAVED');
  }

  public restoreFromCheckpoint(): boolean {
    const saved = loadCheckpoint();
    if (!saved) return false;

    // Restore chapter
    this.startChapter(saved.chapterId, false);

    // Restore player state
    this.player.reset(
      new Vector3(saved.playerPos.x, saved.playerPos.y, saved.playerPos.z),
      0
    );
    this.player.velocity.copyFrom(new Vector3(saved.playerVel.x, saved.playerVel.y, saved.playerVel.z));
    this.player.speed = saved.playerSpeed;
    this.player.throttle = saved.playerThrottle;
    this.player.afterburner = saved.playerAfterburner;
    this.player.hp = saved.playerHp;
    this.player.ammo = saved.playerAmmo;
    this.player.missiles = saved.playerMissiles;
    this.player.flares = saved.playerFlares;

    // Restore mission state
    this.missionTime = saved.missionTime;
    this.score = saved.score;
    this.checkpointIdx = saved.checkpointIdx;
    this.chapterKills = saved.chapterKills;
    this.chapterRadars = saved.chapterRadars;
    this.worldProgress.collectedPois = saved.collectedPois;

    // Restore enemy states
    for (const e of this.enemies) {
      const savedE = saved.enemies.find((se) => se.id === e.id);
      if (savedE) {
        e.alive = savedE.alive;
        e.hp = savedE.hp;
        e.root.setEnabled(savedE.alive);
        e.position.copyFrom(new Vector3(savedE.pos.x, savedE.pos.y, savedE.pos.z));
        e.root.position.copyFrom(e.position);
        e.root.computeWorldMatrix(true);
      } else {
        // Enemy was dead in checkpoint - keep it dead
        e.alive = false;
        e.root.setEnabled(false);
      }
    }

    // Restore radar states
    for (const r of this.world.radars) {
      const savedR = saved.radars.find((sr) => sr.id === r.id);
      if (savedR) {
        r.alive = savedR.alive;
        r.hp = savedR.hp;
        r.root.setEnabled(savedR.alive);
      }
    }

    // Clear checkpoint after restore
    clearCheckpoint();

    this.setPhase('playing');
    this.setKillFeed('CHECKPOINT RESUMED');
    return true;
  }

  public hasCheckpoint(): boolean {
    return loadCheckpoint() !== null;
  }

  private clearProjectiles() {
    for (const b of this.bullets) b.mesh.dispose();
    this.bullets = [];
    for (const m of this.missiles) {
      this.vfx.detachMissileStreak(m.streak, m.pos);
      m.mesh.dispose();
    }
    this.missiles = [];
  }

  public skipTutorial() {
    this.tutorialSkipped = true;
    this.tutorialStep = 0;
    this.tutorialTimer = 0;
  }

  private getTutorialInfo(): { title: string; body: string; target: '' | 'stick' | 'throttle' | 'gun' | 'msl' | 'flr' } {
    switch (this.tutorialStep) {
      case 1:
        return { title: '1/5 · STEER', body: 'Drag LEFT side to bank through golden gates', target: 'stick' };
      case 2:
        return { title: '2/5 · SPEED', body: 'Slide RIGHT rail up · top = Afterburner', target: 'throttle' };
      case 3:
        return { title: '3/5 · CANNON', body: 'Hold GUN (60-rd mag · auto-reloads)', target: 'gun' };
      case 4:
        return { title: '4/5 · MISSILE', body: 'Aim at target to LOCK, tap MSL (2 regen)', target: 'msl' };
      case 5:
        return { title: '5/5 · FLARES & RADAR', body: 'Tap FLR to dodge · red radar dots = bandits', target: 'flr' };
      default:
        return { title: '', body: '', target: '' };
    }
  }

  private computeRadarAndArrow(fwd: Vector3): {
    radarBlips: Array<{ id: string; x: number; y: number; color: string; kind: 'enemy' | 'radar' | 'cp' | 'carrier' }>;
    offscreenArrow: { x: number; y: number; angleDeg: number; label: string; distM: number; color: string } | null;
  } {
    const blips: Array<{ id: string; x: number; y: number; color: string; kind: 'enemy' | 'radar' | 'cp' | 'carrier' }> = [];
    const range = 5500;
    const hdg = Math.atan2(fwd.x, fwd.z);
    const cosH = Math.cos(hdg);
    const sinH = Math.sin(hdg);

    const addBlip = (id: string, pos: Vector3, color: string, kind: 'enemy' | 'radar' | 'cp' | 'carrier') => {
      const dx = pos.x - this.player.position.x;
      const dz = pos.z - this.player.position.z;
      // Rotate world offset into player-heading-up radar space
      const rx = dx * cosH - dz * sinH;
      const ry = dx * sinH + dz * cosH;
      let nx = rx / range;
      let ny = -ry / range;
      const len = Math.hypot(nx, ny);
      if (len > 0.86) {
        nx = (nx / len) * 0.86;
        ny = (ny / len) * 0.86;
      }
      blips.push({ id, x: 0.5 + nx * 0.46, y: 0.5 + ny * 0.46, color, kind });
    };

    for (const e of this.enemies) {
      if (e.alive) addBlip(e.id, e.position, '#ff4d42', 'enemy');
    }
    for (const r of this.world.radars) {
      if (r.alive) addBlip(r.id, r.position, '#f5a649', 'radar');
    }
    if (this.checkpointIdx < CANYON_CHECKPOINTS.length && this.currentChapter.id === 1) {
      const cp = CANYON_CHECKPOINTS[this.checkpointIdx];
      addBlip(`cp_${cp.id}`, new Vector3(cp.x, cp.y, cp.z), '#ffe082', 'cp');
    }
    addBlip('carrier', this.world.carrierPos, '#6eeeb4', 'carrier');

    // Off-screen directional arrow to nearest primary mission target so bandits/objectives are NEVER lost
    let bestTarget: { pos: Vector3; label: string; color: string; dist: number } | null = null;
    if (this.currentChapter.id === 1 && this.checkpointIdx < CANYON_CHECKPOINTS.length) {
      const cp = CANYON_CHECKPOINTS[this.checkpointIdx];
      const p = new Vector3(cp.x, cp.y, cp.z);
      bestTarget = { pos: p, label: `GATE ${cp.id}`, color: '#ffe082', dist: Math.round(Vector3.Distance(this.player.position, p)) };
    } else if (this.world.radars.some((r) => r.alive)) {
      let best = Infinity;
      for (const r of this.world.radars) {
        if (!r.alive) continue;
        const d = Vector3.Distance(this.player.position, r.position);
        if (d < best) { best = d; bestTarget = { pos: r.position, label: r.label, color: '#f5a649', dist: Math.round(d) }; }
      }
    } else {
      let best = Infinity;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = Vector3.Distance(this.player.position, e.position);
        if (d < best) { best = d; bestTarget = { pos: e.position, label: e.label, color: '#ff5d4e', dist: Math.round(d) }; }
      }
    }

    let offscreenArrow: { x: number; y: number; angleDeg: number; label: string; distM: number; color: string } | null = null;
    if (bestTarget) {
      const w = this.engine.getRenderWidth();
      const h = this.engine.getRenderHeight();
      const p = Vector3.Project(
        bestTarget.pos,
        Matrix.Identity(),
        this.scene.getTransformMatrix(),
        this.camera.viewport.toGlobal(w, h)
      );
      const sx = p.x / w;
      const sy = p.y / h;
      const offscreen = p.z < 0 || p.z > 1 || sx < 0.06 || sx > 0.94 || sy < 0.1 || sy > 0.86;
      if (offscreen) {
        const dx = bestTarget.pos.x - this.player.position.x;
        const dz = bestTarget.pos.z - this.player.position.z;
        const rx = dx * cosH - dz * sinH;
        const ry = dx * sinH + dz * cosH;
        const ang = Math.atan2(-ry, rx); // screen-space angle: +X right, -Y up
        const ax = 0.5 + Math.cos(ang) * 0.36;
        const ay = 0.5 + Math.sin(ang) * 0.32;
        offscreenArrow = {
          x: Math.max(0.08, Math.min(0.92, ax)),
          y: Math.max(0.18, Math.min(0.76, ay)),
          angleDeg: Math.round((ang * 180) / Math.PI),
          label: bestTarget.label,
          distM: bestTarget.dist,
          color: bestTarget.color,
        };
      }
    }

    return { radarBlips: blips, offscreenArrow };
  }

  public togglePause() {
    if (this.phase === 'playing') this.setPhase('paused');
    else if (this.phase === 'paused') this.setPhase('playing');
  }

  private applySmartScaling(presetId: QualityPresetId) {
    // Balanced high-FPS native-DPR scaling: crisp 1200–1750px wide on DPR=3 phones without starving the GPU!
    const dpr = window.devicePixelRatio || 1;
    let targetDpr = 1.0;
    if (presetId === 'Ultra') targetDpr = Math.min(1.85, dpr);
    else if (presetId === 'High') targetDpr = Math.min(1.55, dpr);
    else if (presetId === 'Medium') targetDpr = Math.min(1.25, dpr);
    else targetDpr = Math.min(1.0, dpr);
    const level = 1 / Math.max(0.75, targetDpr);
    this.engine.setHardwareScalingLevel(level);
  }

  public toggleMute(): boolean {
    if (this.settings.masterVolume > 0.01) {
      this.updateSettings({ masterVolume: 0 });
      return true;
    } else {
      this.updateSettings({ masterVolume: 0.85 });
      return false;
    }
  }

  public setQuality(presetId: QualityPresetId, persist = true) {
    this.settings.quality = presetId;
    const cfg = QUALITY_PRESETS[presetId];
    this.applySmartScaling(presetId);
    this.pipeline?.applyPreset(cfg);
    this.env?.applyPreset(cfg);
    if (persist) saveSettings(this.settings);
    this.hooks.onSettings({ ...this.settings });
  }

  public updateSettings(partial: Partial<GameSettings>) {
    this.settings = { ...this.settings, ...partial };
    this.input.invertPitch = this.settings.invertPitch;
    this.input.sensitivity = this.settings.sensitivity;
    this.input.controlRemap = this.settings.controlRemap;
    this.audio.setVolumes(this.settings.masterVolume, this.settings.sfxVolume, this.settings.musicVolume);
    saveSettings(this.settings);
    this.hooks.onSettings({ ...this.settings });
  }

  public cycleCamera() {
    const order: CameraMode[] = ['chase', 'lockon', 'cockpit'];
    const next = order[(order.indexOf(this.settings.cameraMode) + 1) % order.length];
    this.updateSettings({ cameraMode: next });
  }

  public fastTravelToZone(zoneId: ZoneId) {
    const z = WORLD_ZONES.find((x) => x.id === zoneId);
    if (!z) return;
    void this.streamer.ensureZoneLoaded(zoneId);
    this.player.reset(new Vector3(z.spawnPos.x, z.spawnPos.y, z.spawnPos.z), z.spawnPos.yaw);
    this.cameraRig.resetChase(this.player.position, this.player.getForward());
    this.currentZoneId = z.id;
    this.currentZoneName = z.name;
    this.env.blendMood(z.mood, 1, 0, true);
    this.worldProgress.lastCheckpointZone = z.id;
    if (!this.worldProgress.discoveredZones.includes(z.id)) {
      this.worldProgress.discoveredZones.push(z.id);
    }
    saveWorldProgress(this.worldProgress);
    this.setKillFeed(`JUMP · ${z.shortName}`);
    if (this.phase === 'paused') this.setPhase('playing');
  }

  public async applyCameraBookmark(id: number) {
    this.pipeline.setPhotoDof(false);
    this.player.cockpitFrame.setEnabled(false);

    switch (id) {
      case 1: // Zone 1: Canyon Training Range (warm amber sunrise strata)
        {
          const z = WORLD_ZONES.find((x) => x.id === 'canyon')!;
          this.currentZoneId = z.id;
          this.currentZoneName = z.name;
          this.env.blendMood(z.mood, 1, 0, true);
          this.player.reset(new Vector3(canyonCenterX(180), 112, 180), 0.14);
          this.camera.position.set(canyonCenterX(180) - 24, 121, 142);
          this.camera.setTarget(new Vector3(canyonCenterX(180) + 10, 108, 280));
        }
        break;
      case 2: // Zone 4: Open Sea Carrier Group (USS Enterprise CVN-65 + DDG-1000 Escort)
        {
          await this.streamer.ensureZoneLoaded('sea');
          const z = WORLD_ZONES.find((x) => x.id === 'sea')!;
          this.currentZoneId = z.id;
          this.currentZoneName = z.name;
          this.env.blendMood(z.mood, 1, 0, true);
          this.player.reset(new Vector3(110, 68, CARRIER_POS.z + 65), 0.16);
          this.camera.position.set(355, 78, CARRIER_POS.z - 335);
          this.camera.setTarget(new Vector3(140, 22, CARRIER_POS.z - 40));
        }
        break;
      case 3: // Zone 3: Mountain Radar Ridge (Summit Radome Array on cool alpine dawn)
        {
          await this.streamer.ensureZoneLoaded('ridge');
          const z = WORLD_ZONES.find((x) => x.id === 'ridge')!;
          this.currentZoneId = z.id;
          this.currentZoneName = z.name;
          this.env.blendMood(z.mood, 1, 0, true);
          const rx = -2080;
          const rz = 1980;
          const gy = Math.max(120, getTerrainHeight(rx, rz));
          this.player.reset(new Vector3(rx + 65, gy + 125, rz - 110), -0.52);
          this.camera.position.set(rx + 210, gy + 130, rz - 290);
          this.camera.setTarget(new Vector3(rx, gy + 58, rz));
        }
        break;
      case 4: // Zone 2: Coastal City Airspace (Solara Skyline & Harbor Lighthouse)
        {
          await this.streamer.ensureZoneLoaded('city');
          const z = WORLD_ZONES.find((x) => x.id === 'city')!;
          this.currentZoneId = z.id;
          this.currentZoneName = z.name;
          this.env.blendMood(z.mood, 1, 0, true);
          const gy = Math.max(20, getTerrainHeight(2050, 1080));
          this.player.reset(new Vector3(1820, gy + 175, 740), 0.56);
          this.camera.position.set(1340, gy + 245, 220);
          this.camera.setTarget(new Vector3(2120, gy + 65, 1180));
        }
        break;
      case 5: // Zone 5: Storm Front (Cumulonimbus stormwall + relay spire + lightning strike)
        {
          await this.streamer.ensureZoneLoaded('storm');
          this.streamer.forceLightningPreview();
          const z = WORLD_ZONES.find((x) => x.id === 'storm')!;
          this.currentZoneId = z.id;
          this.currentZoneName = z.name;
          this.env.blendMood(z.mood, 1, 0.9, true);
          const gy = Math.max(10, getTerrainHeight(180, 3550));
          this.player.reset(new Vector3(120, gy + 210, 3260), 0.08);
          this.camera.position.set(-220, gy + 255, 2860);
          this.camera.setTarget(new Vector3(180, gy + 165, 3550));
        }
        break;
      case 6: // Cockpit view looking out from Canyon Training Range toward Solara Bay
        {
          const z = WORLD_ZONES.find((x) => x.id === 'canyon')!;
          this.currentZoneId = z.id;
          this.currentZoneName = z.name;
          this.env.blendMood(z.mood, 1, 0, true);
          this.player.reset(new Vector3(canyonCenterX(40), 106, 40), 0.05);
          this.settings.cameraMode = 'cockpit';
          this.player.cockpitFrame.setEnabled(true);
          this.player.vapourCone.setEnabled(false);
          this.player.abCones.forEach((c) => c.setEnabled(false));
          const fwd = this.player.getForward();
          const up = this.player.getUp();
          const eye = this.player.position.add(fwd.scale(4.1)).add(up.scale(1.08));
          this.camera.position.copyFrom(eye);
          this.camera.setTarget(eye.add(fwd.scale(340)));
        }
        break;
    }
    this.pipeline.refreshGodRayExclusions();
    this.player.root.computeWorldMatrix(true);
  }

  private runCanyonBot() {
    // Smooth autopilot driving straight through the desert canyon checkpoints without crashing
    const cp = CANYON_CHECKPOINTS[Math.min(this.checkpointIdx, CANYON_CHECKPOINTS.length - 1)];
    const goal = new Vector3(cp.x, cp.y + 12, cp.z);
    const toGoal = goal.subtract(this.player.position);
    const dist = toGoal.length();
    if (dist < cp.radius && this.checkpointIdx < CANYON_CHECKPOINTS.length - 1) {
      this.checkpointIdx++;
    }
    const desiredDir = toGoal.normalize();
    const fwd = this.player.getForward();
    const right = this.player.getRight();
    const up = this.player.getUp();

    const yawErr = Vector3.Dot(desiredDir, right);
    const pitchErr = Vector3.Dot(desiredDir, up);
    const bankErr = -right.y;

    const groundY = Math.max(0, getTerrainHeight(this.player.position.x, this.player.position.z));
    const altMargin = this.player.position.y - groundY;
    const terrainPush = altMargin < 65 ? 0.85 : 0;

    this.input.botOverride = {
      roll: Math.max(-0.8, Math.min(0.8, yawErr * 2.2 + bankErr * 1.4)),
      pitch: Math.max(-0.7, Math.min(0.85, pitchErr * 2.4 + terrainPush)),
      yaw: Math.max(-0.5, Math.min(0.5, yawErr * 1.2)),
      throttleDelta: this.player.speed < 155 ? 0.6 : 0,
      afterburner: this.player.speed < 115,
      fireCannon: false,
      fireMissile: false,
      fireFlare: false,
    };
    void fwd;
  }

  private getLockableTargets(): Array<{ id: string; label: string; pos: Vector3; type: 'enemy' | 'radar'; hpRatio: number }> {
    const out: Array<{ id: string; label: string; pos: Vector3; type: 'enemy' | 'radar'; hpRatio: number }> = [];
    for (const e of this.enemies) {
      if (e.alive) out.push({ id: e.id, label: e.label, pos: e.position, type: 'enemy', hpRatio: e.hp / e.maxHp });
    }
    for (const r of this.world.radars) {
      if (r.alive) out.push({ id: r.id, label: r.label, pos: r.position, type: 'radar', hpRatio: r.hp / r.maxHp });
    }
    return out;
  }

  private updateLockOn(dt: number, cyclePressed: boolean) {
    const targets = this.getLockableTargets();
    if (targets.length === 0) {
      this.lockTargetId = null;
      this.lockProgress = 0;
      return;
    }

    const fwd = this.player.getForward();
    const scored = targets
      .map((t) => {
        const to = t.pos.subtract(this.player.position);
        const dist = to.length();
        const dot = Vector3.Dot(fwd, to.normalize());
        return { t, dist, dot };
      })
      .filter((x) => x.dist < 2800 && x.dot > 0.72)
      .sort((a, b) => b.dot - a.dot);

    if (cyclePressed && scored.length > 0) {
      const idx = scored.findIndex((s) => s.t.id === this.lockTargetId);
      this.lockTargetId = scored[(idx + 1) % scored.length].t.id;
      this.lockProgress = 0;
    }

    const current = scored.find((s) => s.t.id === this.lockTargetId);
    if (!current) {
      if (scored.length > 0) {
        this.lockTargetId = scored[0].t.id;
        this.lockProgress = 0;
      } else {
        this.lockTargetId = null;
        this.lockProgress = Math.max(0, this.lockProgress - dt * 1.4);
      }
    } else {
      // Lock builds smoothly when target is inside radar cone
      const baseRate = current.dot > 0.88 ? 0.92 : 0.55;
      const rate = baseRate / this.difficulty.lockTimeMult;
      this.lockProgress = Math.min(1, this.lockProgress + dt * rate);
    }
  }

  private spawnBullet(origin: Vector3, dir: Vector3, fromPlayer: boolean) {
    const mesh = MeshBuilder.CreateCylinder(
      `b_${performance.now()}`,
      { diameter: fromPlayer ? 0.35 : 0.5, height: fromPlayer ? 14 : 11, tessellation: 5 },
      this.scene
    );
    mesh.position.copyFrom(origin);
    mesh.material = fromPlayer ? this.tracerMatPlayer : this.tracerMatEnemy;
    const rot = Quaternion.FromLookDirectionLH(dir, Vector3.Up());
    const pitch = Quaternion.RotationAxis(Vector3.Right(), Math.PI / 2);
    mesh.rotationQuaternion = rot.multiply(pitch);
    this.bullets.push({
      mesh,
      vel: dir.scale(fromPlayer ? 760 : 540),
      age: 0,
      maxAge: 2.0,
      fromPlayer,
    });
  }

  private spawnMissile(origin: Vector3, dir: Vector3, fromPlayer: boolean, targetId: string | null) {
    let mesh: Mesh;
    if (this.missileTemplateRoot) {
      mesh = this.missileTemplateRoot.clone(`msl_${performance.now()}`, null) as Mesh;
      mesh.setEnabled(true);
    } else {
      mesh = MeshBuilder.CreateCylinder(`msl_${performance.now()}`, { diameter: 0.45, height: 3.4, tessellation: 8 }, this.scene);
      const mm = new StandardMaterial('mslFallback', this.scene);
      mm.emissiveColor = fromPlayer ? new Color3(0.85, 0.9, 1.0) : new Color3(1.0, 0.5, 0.2);
      mesh.material = mm;
    }
    mesh.position.copyFrom(origin);
    mesh.rotationQuaternion = Quaternion.FromLookDirectionLH(dir, Vector3.Up());
    const streak = this.vfx.attachMissileStreak(mesh, fromPlayer);
    const mslId = `msl_${performance.now()}`;
    this.missiles.push({
      mesh,
      pos: origin.clone(),
      vel: dir.scale(fromPlayer ? 240 : 195),
      dir: dir.clone(),
      speed: fromPlayer ? 360 : 280,
      fromPlayer,
      targetId,
      age: 0,
      maxAge: 8.5,
      streak,
      audioId: mslId,
    });
    this.audio.playSpatialMissileLaunch(
      { x: origin.x, y: origin.y, z: origin.z },
      mslId
    );
  }

  private updateWeapons(dt: number) {
    // Bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.age += dt;
      b.mesh.position.addInPlace(b.vel.scale(dt));
      let hit = false;

      if (b.fromPlayer) {
        for (const e of this.enemies) {
          if (e.alive && Vector3.Distance(b.mesh.position, e.position) < e.hitRadius) {
            this.damageEnemy(e, 14);
            hit = true;
            break;
          }
        }
        if (!hit) {
          for (const r of this.world.radars) {
            if (r.alive && Vector3.Distance(b.mesh.position, r.position) < r.hitRadius) {
              this.damageRadar(r, 16);
              hit = true;
              break;
            }
          }
        }
      } else {
        if (Vector3.Distance(b.mesh.position, this.player.position) < 12) {
          if (this.spawnGraceTimer <= 0 && !this.cutsceneActive) {
            this.player.hp = Math.max(0, this.player.hp - 5 * this.difficulty.enemyDamageMult);
          }
          hit = true;
        }
      }

      if (hit || b.age >= b.maxAge) {
        b.mesh.dispose();
        this.bullets.splice(i, 1);
      }
    }

    // Homing missiles
    const flares = this.vfx.getActiveFlarePositions();
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;

      let targetPos: Vector3 | null = null;
      if (m.fromPlayer && m.targetId) {
        const e = this.enemies.find((x) => x.id === m.targetId && x.alive);
        const r = this.world.radars.find((x) => x.id === m.targetId && x.alive);
        targetPos = e?.position ?? r?.position ?? null;
      } else if (!m.fromPlayer) {
        // Enemy missiles can be spoofed by player flares!
        let nearFlare: Vector3 | null = null;
        let bestF = 260;
        for (const fp of flares) {
          const d = Vector3.Distance(m.pos, fp);
          if (d < bestF) {
            bestF = d;
            nearFlare = fp;
          }
        }
        targetPos = nearFlare ?? this.player.position;
      }

      if (targetPos) {
        const desired = targetPos.subtract(m.pos).normalize();
        m.dir = Vector3.Lerp(m.dir, desired, Math.min(1, dt * 3.8)).normalize();
      }
      m.vel = m.dir.scale(m.speed);
      m.pos.addInPlace(m.vel.scale(dt));
      m.mesh.position.copyFrom(m.pos);
      m.mesh.rotationQuaternion = Quaternion.FromLookDirectionLH(m.dir, Vector3.Up());
      const flk = 0.85 + Math.random() * 0.35;
      m.streak.flame.scaling.set(0.95, flk, 0.95);

      // Update spatial audio position & Doppler for this missile
      this.audio.updateSpatialSource(m.audioId, {
        x: m.pos.x,
        y: m.pos.y,
        z: m.pos.z,
      }, {
        x: m.vel.x,
        y: m.vel.y,
        z: m.vel.z,
      });

      let exploded = false;
      if (m.fromPlayer) {
        for (const e of this.enemies) {
          if (e.alive && Vector3.Distance(m.pos, e.position) < 28) {
            this.damageEnemy(e, 75);
            exploded = true;
            break;
          }
        }
        if (!exploded) {
          for (const r of this.world.radars) {
            if (r.alive && Vector3.Distance(m.pos, r.position) < 34) {
              this.damageRadar(r, 100);
              exploded = true;
              break;
            }
          }
        }
      } else {
        if (Vector3.Distance(m.pos, this.player.position) < 16) {
          if (this.spawnGraceTimer <= 0 && !this.cutsceneActive) {
            this.player.hp = Math.max(0, this.player.hp - 28 * this.difficulty.enemyDamageMult);
          }
          this.vfx.spawnExplosion(m.pos, 0.8);
          this.audio.playExplosion(15);
          exploded = true;
        }
      }

      const gy = Math.max(0, getTerrainHeight(m.pos.x, m.pos.z));
      if (m.pos.y < gy + 2 || m.age >= m.maxAge) {
        this.vfx.spawnExplosion(m.pos, 0.7);
        exploded = true;
      }

      if (exploded) {
        this.vfx.detachMissileStreak(m.streak, m.pos);
        m.mesh.dispose();
        this.missiles.splice(i, 1);
      }
    }
  }

  public togglePhotoMode(force?: boolean) {
    const next = force !== undefined ? force : !this.cameraRig.photo.active;
    if (next) {
      this.cameraRig.enterPhotoMode();
      this.pipeline.setPhotoDof(
        this.cameraRig.photo.dofEnabled,
        this.cameraRig.photo.focusDistM,
        this.cameraRig.photo.fStop
      );
    } else {
      this.cameraRig.exitPhotoMode();
      this.pipeline.setPhotoDof(false);
    }
  }

  public updatePhotoModeParams(partial: Partial<CameraRig['photo']>) {
    Object.assign(this.cameraRig.photo, partial);
    this.pipeline.setPhotoDof(
      this.cameraRig.photo.dofEnabled,
      this.cameraRig.photo.focusDistM,
      this.cameraRig.photo.fStop
    );
  }

  private damageEnemy(e: EnemyJet, dmg: number) {
    // Apply player damage multiplier from difficulty
    const finalDmg = dmg * this.difficulty.playerDamageMult;
    e.hp -= finalDmg;
    if (e.hp <= 0 && e.alive) {
      e.alive = false;
      e.root.setEnabled(false);
      this.score += 500;
      this.setKillFeed(`SPLASH ${e.label}`);
      this.vfx.spawnExplosion(e.position, 1.35);
      this.audio.playSpatialExplosion(
        { x: e.position.x, y: e.position.y, z: e.position.z },
        Vector3.Distance(e.position, this.player.position),
        `enemy_${e.id}`
      );
      this.cameraRig.addShake(0.65, 16);
      this.lastActionTime = this.elapsed;
      this.chapterKills++;
      if (!this.cutsceneMidTriggered && this.chapterKills === 1 && (this.currentChapter.id === 2 || this.currentChapter.id === 4 || this.currentChapter.id === 5)) {
        this.cutsceneMidTriggered = true;
        this.showSubtitle(this.currentChapter.midLine);
      }
      if ((this.currentChapter.goalType === 'enemies' || this.currentChapter.goalType === 'defend_carrier' || this.currentChapter.goalType === 'boss_storm') && this.chapterKills >= this.currentChapter.goalCount) {
        this.completeCurrentChapter();
      }
    }
  }

  private damageRadar(r: GameWorldObjects['radars'][number], dmg: number) {
    const finalDmg = dmg * this.difficulty.playerDamageMult;
    r.hp -= finalDmg;
    if (r.hp <= 0 && r.alive) {
      r.alive = false;
      r.root.setEnabled(false);
      this.score += 350;
      this.setKillFeed(`DESTROYED ${r.label}`);
      this.vfx.spawnExplosion(r.position, 1.5);
      this.audio.playSpatialExplosion(
        { x: r.position.x, y: r.position.y, z: r.position.z },
        Vector3.Distance(r.position, this.player.position),
        `radar_${r.id}`
      );
      this.cameraRig.addShake(0.8, 14);
      this.lastActionTime = this.elapsed;
      this.chapterRadars++;
      if (!this.cutsceneMidTriggered && this.chapterRadars === 1 && this.currentChapter.id === 3) {
        this.cutsceneMidTriggered = true;
        this.showSubtitle(this.currentChapter.midLine);
      }
      if (this.currentChapter.goalType === 'radars' && this.chapterRadars >= this.currentChapter.goalCount) {
        this.completeCurrentChapter();
      }
    }
  }

  private setKillFeed(text: string) {
    this.killFeed = text;
    this.killFeedTimer = 3.2;
  }

  private updateCamera(dt: number, realDt: number, rollInput: number) {
    if (this.shotParam) return;

    if (this.cameraRig.photo.active) {
      this.cameraRig.updatePhotoMode(realDt);
      return;
    }

    if (this.phase === 'title') {
      this.cameraRig.updateTitleFlyover(realDt);
      return;
    }

    const lockTarget = this.lockTargetId
      ? this.getLockableTargets().find((t) => t.id === this.lockTargetId)?.pos ?? null
      : null;

    this.cameraRig.updateGameplay(
      dt,
      realDt,
      this.settings.cameraMode,
      this.player.position,
      this.player.getForward(),
      this.player.getUp(),
      this.player.getRight(),
      this.player.speed,
      this.player.afterburner,
      this.player.gForce,
      rollInput,
      lockTarget,
      this.nearMissTimer > 0 ? Math.min(1, this.nearMissTimer) : 0
    );
  }

  private projectMarkers(): ProjectedMarker[] {
    const out: ProjectedMarker[] = [];
    const transform = this.scene.getTransformMatrix();
    const w = this.engine.getRenderWidth();
    const h = this.engine.getRenderHeight();

    const project = (worldPos: Vector3): { x: number; y: number; inFront: boolean } => {
      const p = Vector3.Project(
        worldPos,
        Matrix.Identity(),
        transform,
        this.camera.viewport.toGlobal(w, h)
      );
      const inFront = p.z >= 0 && p.z <= 1;
      return {
        x: Math.max(0.03, Math.min(0.97, p.x / w)),
        y: Math.max(0.04, Math.min(0.96, p.y / h)),
        inFront,
      };
    };

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dist = Math.round(Vector3.Distance(this.player.position, e.position));
      // Keep ALL living bandits visible (never hide distant bandits!)
      const pr = project(e.position);
      // Keep markers cleanly above the bottom health bar & touch controls
      pr.y = Math.max(0.14, Math.min(0.79, pr.y));
      pr.x = Math.max(0.08, Math.min(0.92, pr.x));
      out.push({
        id: e.id,
        label: e.label,
        type: 'enemy',
        ...pr,
        distance: dist,
        hpRatio: e.hp / e.maxHp,
        isLocked: this.lockTargetId === e.id && this.lockProgress >= 1,
        isLocking: this.lockTargetId === e.id && this.lockProgress < 1 && this.lockProgress > 0.05,
        lockProgress: this.lockTargetId === e.id ? this.lockProgress : 0,
        aiState: e.aiState,
      });
    }

    for (const r of this.world.radars) {
      if (!r.alive) continue;
      const pr = project(r.position);
      out.push({
        id: r.id,
        label: r.label,
        type: 'radar',
        ...pr,
        distance: Math.round(Vector3.Distance(this.player.position, r.position)),
        hpRatio: r.hp / r.maxHp,
        isLocked: this.lockTargetId === r.id && this.lockProgress >= 1,
        isLocking: this.lockTargetId === r.id && this.lockProgress < 1 && this.lockProgress > 0.05,
        lockProgress: this.lockTargetId === r.id ? this.lockProgress : 0,
      });
    }

    // Carrier marker
    const cProj = project(this.world.carrierPos);
    out.push({
      id: 'carrier',
      label: 'CVN-65 HOME',
      type: 'carrier',
      ...cProj,
      distance: Math.round(Vector3.Distance(this.player.position, this.world.carrierPos)),
      hpRatio: 1,
      isLocked: false,
      isLocking: false,
      lockProgress: 0,
    });

    // Active canyon checkpoint
    if (this.checkpointIdx < CANYON_CHECKPOINTS.length) {
      const cp = CANYON_CHECKPOINTS[this.checkpointIdx];
      const cpPos = new Vector3(cp.x, cp.y, cp.z);
      const pr = project(cpPos);
      out.push({
        id: `cp_${cp.id}`,
        label: `CP ${cp.id}/${CANYON_CHECKPOINTS.length}`,
        type: 'waypoint',
        ...pr,
        distance: Math.round(Vector3.Distance(this.player.position, cpPos)),
        hpRatio: 1,
        isLocked: false,
        isLocking: false,
        lockProgress: 0,
      });
    }

    return out;
  }

  private startLoop() {
    let lastTime = performance.now();
    this.engine.runRenderLoop(() => {
      if (this.disposed) return;
      const now = performance.now();
      const realDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      this.elapsed += realDt;

      this.nearMissCooldown = Math.max(0, this.nearMissCooldown - realDt);
      if (this.nearMissTimer > 0) {
        this.nearMissTimer = Math.max(0, this.nearMissTimer - realDt);
        this.timeScale += (0.38 - this.timeScale) * Math.min(1, realDt * 9);
      } else {
        this.timeScale += (1.0 - this.timeScale) * Math.min(1, realDt * 5.5);
      }
      const dt = realDt * this.timeScale;

      this.perf.tick();

      const input = this.input.read();
      if (input.pausePressed && !this.cameraRig.photo.active && (this.phase === 'playing' || this.phase === 'paused')) {
        this.togglePause();
      }
      if (input.toggleCamera && this.phase === 'playing' && !this.cameraRig.photo.active) {
        this.cycleCamera();
      }

      const freezeTime = Boolean(this.shotParam) || this.cameraRig.photo.active || this.cutsceneActive;
      const isPlaying = this.phase === 'playing' && !freezeTime && !this.crashActive;
      void isPlaying;

      // Update dramatic slow-mo crash sequence camera & debris before showing defeat card
      if (this.crashActive) {
        this.crashTimer -= realDt;
        this.timeScale += (0.36 - this.timeScale) * Math.min(1, realDt * 8);
        this.vfx.update(realDt * this.timeScale, 0, 0, this.player.abCones, this.player.vapourCone);
        const ang = this.elapsed * 0.55;
        const camOffset = new Vector3(Math.cos(ang) * 38, 22, Math.sin(ang) * 38);
        const desired = this.crashPos.add(camOffset);
        const floorY = Math.max(4, getTerrainHeight(desired.x, desired.z) + 9);
        desired.y = Math.max(desired.y, floorY);
        this.camera.position = Vector3.Lerp(this.camera.position, desired, Math.min(1, realDt * 4.2));
        this.camera.setTarget(this.crashPos.add(new Vector3(0, 6, 0)));
        if (this.crashTimer <= 0) {
          this.crashActive = false;
          this.timeScale = 1.0;
          this.setPhase('defeat');
        }
      }

      // Update active radio subtitle timer
      if (this.subtitleTimer > 0) {
        this.subtitleTimer -= realDt;
        if (this.subtitleTimer <= 0 && !this.cutsceneIsEnding) {
          this.subtitleText = '';
          this.subtitleSpeaker = '';
        }
      }

      // Advance in-engine camera rail cutscene (100% focus on hero jet & landmark — zero crashes/damage!)
      if (this.cutsceneActive) {
        this.cutsceneElapsed += realDt;
        const rail = this.cutsceneIsEnding ? ENDING_RAIL : this.currentChapter.cutscenePoints;
        const t = this.cutsceneIsEnding
          ? (this.cutsceneElapsed % this.cutsceneDuration) / this.cutsceneDuration
          : Math.min(1, this.cutsceneElapsed / this.cutsceneDuration);
        const { pos, target } = sampleRail(rail, t);
        this.camera.position.copyFrom(pos);
        this.camera.setTarget(target);
        this.camera.fov = 0.68;

        // Place hero jet cinematically 42 m ahead along the camera rail (heroic framing, sharp DoF, zero crashes!)
        if (!this.cutsceneIsEnding) {
          const dir = target.subtract(pos).normalize();
          const heroPos = pos.add(dir.scale(42)).add(new Vector3(0, -2.0, 0));
          heroPos.y = Math.max(heroPos.y, getTerrainHeight(heroPos.x, heroPos.z) + 28);
          const heroYaw = Math.atan2(dir.x, dir.z);
          this.player.reset(heroPos, heroYaw);
          this.player.rotation = Quaternion.RotationYawPitchRoll(heroYaw, -0.02, Math.sin(this.cutsceneElapsed * 0.7) * 0.14);
          this.player.root.rotationQuaternion = this.player.rotation;
          this.player.root.computeWorldMatrix(true);
          // Dynamically keep hero jet tack-sharp while gently softening far canyon/horizon
          const focusDist = Vector3.Distance(pos, heroPos);
          this.pipeline.setPhotoDof(true, focusDist, 5.6);
          this.vfx.update(realDt, 0.06, 0.55, this.player.abCones, this.player.vapourCone);
        }
        this.audio.update(realDt, false, 0.5, false, 165, 0, false, false, 0.25, 1.0, 0.2, 1.0, false, false);

        if (this.cutsceneIsEnding) {
          const lineIdx = Math.min(ENDING_LINES.length - 1, Math.floor(this.cutsceneElapsed / 4.8));
          if (lineIdx !== this.endingLineIdx) {
            this.endingLineIdx = lineIdx;
            this.showSubtitle(ENDING_LINES[lineIdx]);
          }
          this.env.blendMood(
            { ...WORLD_ZONES.find((z) => z.id === 'sea')!.mood, stormLightning: true, fogColor: new Color3(0.28, 0.31, 0.39), fogDensity: 0.00018 },
            realDt,
            Math.sin(this.elapsed * 0.9) > 0.96 ? 0.8 : 0,
            false
          );
        } else if (this.cutsceneElapsed >= this.cutsceneDuration) {
          this.skipCutscene();
        }
      }

      if (isPlaying) {
        if (this.spawnGraceTimer > 0) this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - realDt);
        if (this.botMode) this.runCanyonBot();
        this.missionTime += dt;
        this.cannonCooldown = Math.max(0, this.cannonCooldown - dt);
        this.killFeedTimer = Math.max(0, this.killFeedTimer - dt);
        if (this.killFeedTimer <= 0) this.killFeed = '';

        const crashInfo = this.player.update(dt, input, this.settings.cameraMode);
        this.oobWarning = crashInfo.oobWarning;
        if (crashInfo.oobWarning === 'critical' || crashInfo.oobForcedTurn) {
          this.oobCriticalTimer += realDt;
          if (crashInfo.oobForcedTurn || this.oobCriticalTimer >= this.oobAutoTurnSec) {
            this.oobCriticalTimer = 0;
            this.player.forceReturnToAirspace();
            this.cameraRig.addShake(0.65, 16);
            haptics.impact();
            this.showSubtitle({
              speaker: 'CONTROL',
              text: 'Autopilot override — returning Lance One to combat airspace.',
              durationSec: 3.4,
            });
          }
        } else {
          this.oobCriticalTimer = Math.max(0, this.oobCriticalTimer - realDt * 2.0);
        }
        if (crashInfo.crashed && this.spawnGraceTimer <= 0) {
          this.crashActive = true;
          this.crashTimer = 1.65;
          this.crashPos.copyFrom(crashInfo.crashPos);
          this.defeatReason = crashInfo.crashReason || 'TERRAIN IMPACT';
          this.cameraRig.addShake(1.6, 12);
          this.vfx.spawnCrashDebris(crashInfo.crashPos, this.player.velocity, crashInfo.crashNormal);
          this.audio.playExplosion(8);
          haptics.impact();
          this.showSubtitle({
            speaker: 'CONTROL',
            text: `Lance One, signal lost — ${this.defeatReason.toLowerCase()}.`,
            durationSec: 2.2,
          });
          this.scene.render();
          return;
        }
        this.updateLockOn(dt, input.cycleTarget);

        // Near-miss canyon wall slow-motion & bass whoosh!
        const groundY = getTerrainHeight(this.player.position.x, this.player.position.z);
        const cx = canyonCenterX(this.player.position.z);
        const hw = canyonHalfWidth(this.player.position.z);
        const wallClearance = hw - Math.abs(this.player.position.x - cx);
        const inCanyonCorridor = this.player.position.z > -600 && this.player.position.z < 3000 && this.player.position.y < 235;
        const nearWall = inCanyonCorridor && wallClearance > 0 && wallClearance < 34 && this.player.speed > 115;
        const nearFloor = groundY > 4 && this.player.position.y - groundY < 22 && this.player.speed > 115;
        if ((nearWall || nearFloor) && this.nearMissCooldown <= 0 && !this.botMode) {
          this.nearMissTimer = 1.05;
          this.nearMissCooldown = 7.5;
          this.cameraRig.addShake(0.45, 22);
          this.audio.playNearMissWhoosh();
          this.lastActionTime = this.elapsed;
        }

        // Fire cannon (60-round magazine — triggers 2.6 s reload on empty)
        if (input.fireCannon && !this.player.ammoReloading && this.player.ammo > 0 && this.cannonCooldown <= 0) {
          const fwd = this.player.getForward();
          const right = this.player.getRight();
          this.spawnBullet(this.player.position.add(fwd.scale(10)).add(right.scale(1.6)), fwd, true);
          this.player.ammo--;
          this.player.ammoIdleTimer = 0;
          if (this.player.ammo <= 0) {
            this.player.ammoReloading = true;
            this.player.ammoReloadTimer = 0;
          }
          this.cannonCooldown = 0.085;
          this.cameraRig.addShake(0.11, 28);
          this.lastActionTime = this.elapsed;
          this.audio.playCannonShot();
          if (this.tutorialStep === 3) { this.tutorialStep = 4; this.tutorialTimer = 0; }
        }

        // Fire homing missile (alternates left/right under-wing launch rails for dramatic streaks!)
        if (input.fireMissile && this.player.missiles > 0) {
          const fwd = this.player.getForward();
          const right = this.player.getRight();
          const railOffset = right.scale(this.missileWingSide * 2.6).add(new Vector3(0, -0.75, 0));
          this.missileWingSide = -this.missileWingSide;
          this.spawnMissile(
            this.player.position.add(fwd.scale(6)).add(railOffset),
            fwd,
            true,
            this.lockProgress >= 0.7 ? this.lockTargetId : null
          );
          this.player.missiles--;
          this.cameraRig.addShake(0.42, 18);
          this.lastActionTime = this.elapsed;
          haptics.missile();
          if (this.tutorialStep === 4) { this.tutorialStep = 5; this.tutorialTimer = 0; }
        }

        // Deploy flares
        if (input.fireFlare && this.player.flares > 0 && this.player.flareCooldown <= 0) {
          this.vfx.spawnFlareBurst(
            this.player.position,
            this.player.getForward(),
            this.player.getRight(),
            this.player.velocity
          );
          this.player.flares--;
          this.player.flareCooldown = 1.6;
          this.cameraRig.addShake(0.18, 22);
          this.lastActionTime = this.elapsed;
          this.audio.playFlarePop();
          haptics.flare();
          if (this.tutorialStep === 5) { this.tutorialStep = 0; this.tutorialTimer = 0; }
        }

        // Check canyon checkpoints
        if (this.checkpointIdx < CANYON_CHECKPOINTS.length) {
          const cp = CANYON_CHECKPOINTS[this.checkpointIdx];
          if (Vector3.Distance(this.player.position, new Vector3(cp.x, cp.y, cp.z)) < cp.radius) {
            const doneRing = this.world.checkpointRings[this.checkpointIdx];
            if (doneRing) doneRing.setEnabled(false);
            this.score += 150;
            this.setKillFeed(`CHECKPOINT ${cp.id} CLEAR`);
            this.checkpointIdx++;
            if (!this.cutsceneMidTriggered && this.checkpointIdx === 4 && this.currentChapter.id === 1) {
              this.cutsceneMidTriggered = true;
              this.showSubtitle(this.currentChapter.midLine);
            }
            if (this.checkpointIdx >= CANYON_CHECKPOINTS.length && this.currentChapter.goalType === 'checkpoints') {
              this.completeCurrentChapter();
            }
            if (this.checkpointIdx < this.world.checkpointRings.length) {
              const nm = this.world.checkpointRings[this.checkpointIdx].material as StandardMaterial;
              nm.emissiveColor = new Color3(1.1, 0.85, 0.35);
              nm.alpha = 0.55;
            }
          }
        }

        // Carrier repair & rearm zone
        const distCarrier = Vector3.Distance(this.player.position, this.world.carrierPos);
        const repairing = distCarrier < 420 && this.player.position.y < 190;
        if (repairing) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + dt * 22);
          this.player.ammo = Math.min(this.player.maxAmmo, this.player.ammo + Math.ceil(dt * 120));
          this.player.missiles = Math.min(this.player.maxMissiles, this.player.missiles + (dt > 0.01 ? 0 : 0));
          if (this.missionTime % 1.8 < dt && this.player.missiles < this.player.maxMissiles) this.player.missiles++;
          if (this.missionTime % 1.2 < dt && this.player.flares < this.player.maxFlares) this.player.flares++;
        }

        // Update enemies
        let incomingMissileDist = 9999;
        for (const m of this.missiles) {
          if (!m.fromPlayer) {
            const d = Vector3.Distance(m.pos, this.player.position);
            if (d < incomingMissileDist) incomingMissileDist = d;
          }
        }
        const playerFwd = this.player.getForward();
        for (const e of this.enemies) {
          let eInc = 9999;
          for (const m of this.missiles) {
            if (m.fromPlayer && m.targetId === e.id) {
              const d = Vector3.Distance(m.pos, e.position);
              if (d < eInc) eInc = d;
            }
          }
          e.update(
            dt,
            this.player.position,
            playerFwd,
            eInc,
            (orig, dir) => this.spawnBullet(orig, dir, false),
            (orig, dir) => this.spawnMissile(orig, dir, false, 'player'),
            (closing, dist) => this.audio.playFlybyDoppler(closing, dist, 'enemy_flyby')
          );
        }

        // Spatial audio: track each living enemy jet as a moving source
        for (const e of this.enemies) {
          if (e.alive) {
            this.audio.updateSpatialSource(`enemy_${e.id}`, {
              x: e.position.x,
              y: e.position.y,
              z: e.position.z,
            }, {
              x: e.velocity.x,
              y: e.velocity.y,
              z: e.velocity.z,
            });
          }
        }

        // ---- Mid-mission autosave checkpoint (industry-standard: retry from checkpoint, not chapter start) ----
        this.checkpointTimer += realDt;
        const diff = this.difficulty;
        const adjustedInterval = this.checkpointInterval * diff.checkpointIntervalMult;
        if (this.checkpointTimer - this.lastCheckpointTime >= adjustedInterval && this.phase === 'playing' && !this.cutsceneActive && !this.crashActive) {
          this.lastCheckpointTime = this.checkpointTimer;
          this.saveCheckpoint();
        }

        this.updateWeapons(dt);

        // Rotate radar towers gently
        for (const r of this.world.radars) {
          if (r.alive) r.dishNode.rotation.y += dt * 0.48;
        }

        // Check mission victory / defeat (combat damage defeat)
        const enemiesLeft = this.enemies.filter((e) => e.alive).length;
        const radarsLeft = this.world.radars.filter((r) => r.alive).length;
        if (this.player.hp <= 0 && !this.crashActive) {
          this.defeatReason = 'SHOT DOWN';
          this.vfx.spawnExplosion(this.player.position, 1.5);
          this.audio.playSpatialExplosion(
            { x: this.player.position.x, y: this.player.position.y, z: this.player.position.z },
            10,
            'player_crash'
          );
          this.setPhase('defeat');
        } else if (enemiesLeft === 0 && radarsLeft === 0) {
          this.setPhase('victory');
        }

        // VFX update: vapour cones strongly triggered at high-G turns AND transonic speed + pooled surface contact plumes
        const gVapour = Math.max(0, (this.player.gForce - 2.6) / 2.8) * 0.36;
        const speedVapour = Math.max(0, (this.player.speed - 215) / 110) * 0.38;
        const vapour = Math.min(0.46, Math.max(gVapour, speedVapour));
        this.vfx.update(dt, vapour, this.player.afterburner ? 1.0 : this.player.throttle * 0.42, this.player.abCones, this.player.vapourCone);
        this.vfx.updateSurfaceContact(this.player.position, groundY, this.player.speed);

        // High-G screen vignette
        const targetVig = Math.max(0, Math.min(0.88, (this.player.gForce - 2.9) / 3.6));
        this.gVignette += (targetVig - this.gVignette) * Math.min(1, realDt * 4.5);

        const canyonReverb = inCanyonCorridor ? Math.max(0, Math.min(1, (240 - this.player.position.y) / 140)) : 0;
        const terrainWarning = groundY > 4 ? this.player.position.y - groundY < 38 : this.player.position.y < 24;
        this.audio.update(
          realDt,
          true,
          this.player.throttle,
          this.player.afterburner,
          this.player.speed,
          this.lockProgress,
          this.lockProgress >= 1,
          incomingMissileDist < 550,
          Math.max(0, Math.min(1, 1 - (enemiesLeft + radarsLeft) / 7)),
          this.player.gForce,
          canyonReverb,
          this.timeScale,
          terrainWarning,
          this.player.stalling
        );
      } else if (this.phase === 'title') {
        this.vfx.update(realDt, 0.08, 0.38, this.player.abCones, this.player.vapourCone);
        this.audio.update(realDt, false, 0.4, false, 120, 0, false, false, 0.2, 1.0, 0.0, 1.0);
      } else if (freezeTime) {
        this.vfx.update(realDt, this.shotParam === 5 ? 0.36 : 0, this.player.afterburner ? 1 : 0.35, this.player.abCones, this.player.vapourCone);
      }

      if (!this.cutsceneActive && !this.crashActive) {
        this.updateCamera(dt, realDt, input.roll);
      }

      // Update audio listener to camera position each frame (spatial audio)
      this.audio.setListenerPosition(
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z
      );
      const listenerFwd = this.camera.getForwardRay().direction;
      this.audio.setListenerOrientation(
        listenerFwd.x, listenerFwd.y, listenerFwd.z,
        0, 1, 0
      );

      // Spatial audio: track player jet as a moving source
      const playerVel = this.player.velocity;
      this.audio.updateSpatialSource('player_jet', {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
      }, {
        x: playerVel.x,
        y: playerVel.y,
        z: playerVel.z,
      });

      // Stream zone chunks, check POI recon caches, and blend dynamic sky/weather mood
      const { lightningIntensity } = this.streamer
        ? this.streamer.update(
            realDt,
            this.player.position,
            this.worldProgress.collectedPois,
            (poiId, label) => {
              this.worldProgress.collectedPois.push(poiId);
              this.score += 250;
              this.setKillFeed(`COLLECTED · ${label}`);
              saveWorldProgress(this.worldProgress);
            }
          )
        : { lightningIntensity: 0 };

      const activeZone = detectZone(this.player.position.x, this.player.position.z);
      if (isPlaying && activeZone.id !== this.currentZoneId) {
        this.currentZoneId = activeZone.id;
        this.currentZoneName = activeZone.name;
        this.worldProgress.lastCheckpointZone = activeZone.id;
        if (!this.worldProgress.discoveredZones.includes(activeZone.id)) {
          this.worldProgress.discoveredZones.push(activeZone.id);
          this.setKillFeed(`DISCOVERED · ${activeZone.shortName}`);
        }
        saveWorldProgress(this.worldProgress);
      }
      if (!freezeTime) {
        this.env.blendMood(activeZone.mood, realDt, lightningIntensity, false);
      }

      // Slow cinema auto-exposure between sun glare & shadowed canyon floor
      const camFwd = this.camera.getForwardRay().direction;
      const sunAlign = Vector3.Dot(camFwd, this.env.sunFrom);
      const inShade = this.player.position.z > -500 && this.player.position.y < 165 ? 0.65 : 0;
      this.pipeline.updateAutoExposure(
        realDt,
        sunAlign,
        inShade + activeZone.mood.exposureBias,
        this.cameraRig.photo.active ? this.cameraRig.photo.exposure : undefined
      );

      this.env.update(this.elapsed, this.camera.position, this.player.position.y);
      this.scene.render();

      // Throttle UI updates to ~16 Hz so mobile render loop stays silky-smooth
      this.uiAccum += realDt;
      if (this.uiAccum >= 0.062) {
        this.uiAccum = 0;
        const enemiesLeft = this.enemies.filter((e) => e.alive).length;
        const radarsLeft = this.world.radars.filter((r) => r.alive).length;
        const distCarrier = Vector3.Distance(this.player.position, this.world.carrierPos);
        const fwd = this.player.getForward();
        const headingDeg = ((Math.atan2(fwd.x, fwd.z) * 180) / Math.PI + 360) % 360;
        const lockObj = this.getLockableTargets().find((t) => t.id === this.lockTargetId);
        const missileWarning = this.missiles.some((m) => !m.fromPlayer && Vector3.Distance(m.pos, this.player.position) < 550);

        // Interactive Chapter 1 tutorial step progression
        if (this.tutorialStep > 0 && !this.tutorialSkipped) {
          this.tutorialTimer += 0.062;
          if (this.tutorialStep === 1 && (((Math.abs(input.roll) > 0.2 || Math.abs(input.pitch) > 0.2) && this.tutorialTimer > 0.7) || this.checkpointIdx >= 1)) {
            this.tutorialStep = 2;
            this.tutorialTimer = 0;
          } else if (this.tutorialStep === 2 && ((((input.throttleTarget !== null && input.throttleTarget !== undefined) || input.throttleDelta !== 0 || input.afterburner) && this.tutorialTimer > 0.6) || this.checkpointIdx >= 2)) {
            this.tutorialStep = 3;
            this.tutorialTimer = 0;
          } else if (this.tutorialStep === 3 && this.tutorialTimer > 12) {
            this.tutorialStep = 4;
            this.tutorialTimer = 0;
          } else if (this.tutorialStep === 4 && this.tutorialTimer > 14) {
            this.tutorialStep = 5;
            this.tutorialTimer = 0;
          } else if (this.tutorialStep === 5 && this.tutorialTimer > 7.0) {
            this.tutorialStep = 0;
            this.tutorialTimer = 0;
          }
        }

        const missionStage =
          this.currentChapter.id === 1 && this.checkpointIdx < CANYON_CHECKPOINTS.length
            ? `FLY GATES ${this.checkpointIdx + 1}/${CANYON_CHECKPOINTS.length}`
            : this.checkpointIdx < CANYON_CHECKPOINTS.length
            ? `CANYON RUN ${this.checkpointIdx + 1}/${CANYON_CHECKPOINTS.length}`
            : radarsLeft > 0
            ? `DESTROY RADARS (${radarsLeft})`
            : enemiesLeft > 0
            ? `ENGAGE BANDITS (${enemiesLeft})`
            : 'RTB CARRIER';

        const { radarBlips, offscreenArrow } = this.computeRadarAndArrow(fwd);
        const tut = this.getTutorialInfo();

        this.hooks.onHud({
          phase: this.phase,
          speedMs: Math.round(this.player.speed),
          speedKnots: Math.round(this.player.speed * 1.94384),
          altitudeM: Math.round(this.player.position.y),
          headingDeg: Math.round(headingDeg),
          throttle: this.player.throttle,
          afterburner: this.player.afterburner,
          stalling: this.player.stalling,
          gForce: Number(this.player.gForce.toFixed(1)),
          hp: Math.round(this.player.hp),
          maxHp: this.player.maxHp,
          repairing: distCarrier < 420 && this.player.position.y < 190,
          ammo: this.player.ammo,
          maxAmmo: this.player.maxAmmo,
          ammoReloading: this.player.ammoReloading,
          ammoReloadProgress: this.player.ammoReloading ? Math.min(1, this.player.ammoReloadTimer / this.player.ammoReloadSec) : this.player.ammo / this.player.maxAmmo,
          missiles: this.player.missiles,
          maxMissiles: this.player.maxMissiles,
          missileReloadProgress: this.player.missiles < this.player.maxMissiles ? Math.min(1, this.player.missileRegenTimer / this.player.missileRegenSec) : 1,
          flares: this.player.flares,
          maxFlares: this.player.maxFlares,
          flareCooldown: this.player.flareCooldown,
          missileWarning,
          lockTargetId: this.lockTargetId,
          lockTargetLabel: lockObj?.label ?? '',
          lockProgress: this.lockProgress,
          locked: this.lockProgress >= 1,
          cameraMode: this.settings.cameraMode,
          enemiesRemaining: enemiesLeft,
          radarsRemaining: radarsLeft,
          canyonCheckpoint: this.checkpointIdx,
          canyonTotalCheckpoints: CANYON_CHECKPOINTS.length,
          missionStage,
          missionTime: this.missionTime,
          score: this.score,
          killFeed: this.killFeed,
          markers: this.phase === 'playing' && !this.shotParam && !this.cameraRig.photo.active ? this.projectMarkers() : [],
          pitchDeg: Math.round(Math.asin(Math.max(-1, Math.min(1, fwd.y))) * (180 / Math.PI)),
          rollDeg: Math.round(-this.player.getRight().y * 90),
          nearMissActive: this.nearMissTimer > 0,
          gVignette: this.gVignette,
          hudCalm: this.elapsed - this.lastActionTime > 4.0 && !missileWarning && !this.player.stalling && this.lockProgress < 0.05 && this.player.gForce < 2.2,
          photoMode: this.cameraRig.photo.active,
          photoHideHud: this.cameraRig.photo.hideHud,
          currentZoneId: this.currentZoneId,
          currentZoneName: this.currentZoneName,
          discoveredZones: [...this.worldProgress.discoveredZones],
          collectedPois: [...this.worldProgress.collectedPois],
          playerX: Math.round(this.player.position.x),
          playerZ: Math.round(this.player.position.z),
          streamedCount: this.streamer?.activeZoneCount ?? 0,
          chapterId: this.currentChapter.id,
          chapterTitle: this.currentChapter.title,
          chapterObjective: this.currentChapter.objectiveText,
          cutsceneActive: this.cutsceneActive,
          subtitleSpeaker: this.subtitleSpeaker,
          subtitleText: this.subtitleText,
          endingCredits: this.endingCredits,
          radarBlips,
          offscreenArrow,
          tutorialStep: this.tutorialSkipped || this.cutsceneActive ? 0 : this.tutorialStep,
          tutorialTitle: tut.title,
          tutorialBody: tut.body,
          tutorialTarget: tut.target,
          oobWarning: this.oobWarning,
          oobCountdown: this.oobWarning === 'critical' ? Math.max(1, Math.ceil(this.oobAutoTurnSec - this.oobCriticalTimer)) : 0,
        });

        if (this.showPerf) {
          this.hooks.onPerf(this.perf.snapshot(this.settings.quality));
        }
      }
    });

    window.addEventListener('resize', () => this.engine.resize());
  }

  public getPerfSnapshot(): PerfSnapshot {
    return this.perf.snapshot(this.settings.quality);
  }

  public dispose() {
    this.disposed = true;
    this.input.dispose();
    this.audio.dispose();
    this.perf?.dispose();
    this.pipeline?.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
