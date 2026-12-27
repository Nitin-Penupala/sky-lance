import { CREDITS_LIST, HDRI_ASSET } from '../assets/manifest';
import { haptics, setHapticsEnabled } from '../core/haptics';
import { DifficultyLevel, GameSettings, HudSnapshot, PerfSnapshot, QualityPresetId } from '../core/types';
import { SkyLanceGame } from '../game/game';
import { STORY_CHAPTERS } from '../game/story';
import { WORLD_ZONES, ZoneId } from '../game/worldZones';

const CONTROL_STYLE_KEY = 'sky_lance_stick_style';
const HAPTICS_KEY = 'sky_lance_haptics';

interface MarkerDom {
  el: HTMLElement;
  labelEl: HTMLElement;
  lastCls: string;
  lastText: string;
}

export class UIController {
  private root: HTMLElement;
  private game: SkyLanceGame;
  private modal: 'none' | 'settings' | 'credits' | 'map' | 'chapters' = 'none';
  private loadingEl: HTMLElement;
  private loadingFillEl: HTMLElement | null = null;
  private loadingPct = 10;
  private titleEl: HTMLElement;
  private hudEl: HTMLElement;
  private markersEl: HTMLElement;
  private pauseEl: HTMLElement;
  private endEl: HTMLElement;
  private perfEl: HTMLElement;
  private touchEl: HTMLElement;
  private gVigEl: HTMLElement;
  private photoEl: HTMLElement;
  private letterTopEl: HTMLElement;
  private letterBotEl: HTMLElement;
  private subtitleEl: HTMLElement;
  private creditsRollEl: HTMLElement;
  private mobileMode = false;
  private dynamicStick = true;
  private hapticsOn = true;
  private remappingAction: string | null = null;
  private lastLocked = false;
  private lastSubtitleKey = '';
  private lastEndKey = '';
  private lastTitleChapter = -1;
  private markerPool = new Map<string, MarkerDom>();
  private radarBlipPool = new Map<string, HTMLElement>();
  private mRadarBlipsEl: HTMLElement | null = null;
  private mStickEl: HTMLElement | null = null;
  private mThrRailEl: HTMLElement | null = null;
  private mTutCard: HTMLElement | null = null;
  private mTutTitle: HTMLElement | null = null;
  private mTutBody: HTMLElement | null = null;
  private mOffArrow: HTMLElement | null = null;
  private mOffArrowTri: HTMLElement | null = null;
  private mOffArrowLbl: HTMLElement | null = null;
  private mOobPill: HTMLElement | null = null;
  private dMinimapInit = false;
  private dMinimapPlayer: HTMLElement | null = null;

  // Cached mobile HUD nodes (zero querySelector thrash per frame!)
  private mSpd: HTMLElement | null = null;
  private mAlt: HTMLElement | null = null;
  private mHpTxt: HTMLElement | null = null;
  private mHpFill: HTMLElement | null = null;
  private mMslBtn: HTMLElement | null = null;
  private mMslCnt: HTMLElement | null = null;
  private mMslFill: HTMLElement | null = null;
  private mGunBtn: HTMLElement | null = null;
  private mAmmoCnt: HTMLElement | null = null;
  private mAmmoFill: HTMLElement | null = null;
  private mFlrBtn: HTMLElement | null = null;
  private mFlrCnt: HTMLElement | null = null;
  private mThrFill: HTMLElement | null = null;
  private mThrKnob: HTMLElement | null = null;
  private mThrTxt: HTMLElement | null = null;
  private mObjPill: HTMLElement | null = null;
  private mObjTxt: HTMLElement | null = null;
  private mWarnPill: HTMLElement | null = null;
  private mKillTxt: HTMLElement | null = null;
  private mCamBtn: HTMLElement | null = null;
  private thrDragging = false;
  private lastAbDetent = false;

  // Cached desktop HUD nodes
  private dMission: HTMLElement | null = null;
  private dHdg: HTMLElement | null = null;
  private dCam: HTMLElement | null = null;
  private dSpd: HTMLElement | null = null;
  private dAb: HTMLElement | null = null;
  private dAlt: HTMLElement | null = null;
  private dG: HTMLElement | null = null;
  private dHpTxt: HTMLElement | null = null;
  private dHpFill: HTMLElement | null = null;
  private dThrFill: HTMLElement | null = null;
  private dAmmo: HTMLElement | null = null;
  private dMsl: HTMLElement | null = null;
  private dFlr: HTMLElement | null = null;
  private dKill: HTMLElement | null = null;
  private dStall: HTMLElement | null = null;
  private dRepair: HTMLElement | null = null;
  private dWarn: HTMLElement | null = null;
  private dSlowmo: HTMLElement | null = null;

  constructor(root: HTMLElement, game: SkyLanceGame) {
    this.root = root;
    this.game = game;

    try {
      this.dynamicStick = localStorage.getItem(CONTROL_STYLE_KEY) !== 'fixed';
      this.hapticsOn = localStorage.getItem(HAPTICS_KEY) !== '0';
    } catch {
      // private mode
    }
    setHapticsEnabled(this.hapticsOn);

    this.loadingEl = this.el('div', 'splash-screen');
    this.titleEl = this.el('div', 'title-screen');
    this.hudEl = this.el('div', 'hud-layer');
    this.markersEl = this.el('div', 'hud-layer markers-layer');
    this.pauseEl = this.el('div', 'sheet-backdrop');
    this.endEl = this.el('div', 'sheet-backdrop');
    this.perfEl = this.el('div', 'perf-overlay');
    this.touchEl = this.el('div', 'touch-controls');
    this.gVigEl = this.el('div', 'g-vignette');
    this.photoEl = this.el('div', 'photo-bar');
    this.photoEl.style.display = 'none';
    this.letterTopEl = this.el('div', 'letterbox top');
    this.letterBotEl = this.el('div', 'letterbox bottom');
    this.subtitleEl = this.el('div', 'subtitle-bar');
    this.creditsRollEl = this.el('div', 'credits-roll-wrap');
    this.buildCreditsRoll();

    this.loadingEl.innerHTML = `
      <div class="splash-center">
        <svg class="wing-emblem" width="76" height="28" viewBox="0 0 120 44" fill="none">
          <path d="M60 6 L72 22 L116 14 L82 28 L66 26 L60 38 L54 26 L38 28 L4 14 L48 22 Z" fill="#f0b86b"/>
        </svg>
        <div class="splash-title">SKY LANCE</div>
        <div class="splash-track"><div class="splash-fill" id="splash-fill" style="width:12%;"></div></div>
        <div id="loading-msg" class="splash-msg">Initializing flight systems...</div>
      </div>
    `;
    this.loadingFillEl = this.loadingEl.querySelector('#splash-fill');

    const params = new URLSearchParams(window.location.search);
    const isNativeAndroid = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    this.mobileMode =
      params.get('mobile') === '1' ||
      isNativeAndroid ||
      window.matchMedia('(pointer: coarse)').matches ||
      window.innerWidth <= 920;
    document.body.classList.toggle('mobile-hud', this.mobileMode);
    if (this.game.settings.colorblindMode !== 'none') {
      document.body.classList.add(`colorblind-${this.game.settings.colorblindMode}`);
    }

    this.buildTitle();
    this.buildHud();
    this.buildTouchControls();
    this.buildPhotoBar();

    this.root.append(
      this.gVigEl,
      this.hudEl,
      this.markersEl,
      this.touchEl,
      this.creditsRollEl,
      this.letterTopEl,
      this.letterBotEl,
      this.subtitleEl,
      this.photoEl,
      this.titleEl,
      this.pauseEl,
      this.endEl,
      this.perfEl,
      this.loadingEl
    );

    this.titleEl.style.display = 'none';
    this.hudEl.style.display = 'none';
    this.markersEl.style.display = 'none';
    this.pauseEl.style.display = 'none';
    this.endEl.style.display = 'none';
    this.perfEl.style.display = game.showPerf ? 'flex' : 'none';

    // Native Android back button & keyboard shortcuts
    document.addEventListener('backbutton', (e) => {
      e.preventDefault();
      this.handleBackAction();
    });
  }

  private handleBackAction() {
    if (this.modal !== 'none') {
      haptics.tap();
      this.modal = 'none';
      if (this.game.phase === 'title') this.pauseEl.style.display = 'none';
      else this.renderPauseModal(false);
      return;
    }
    if (this.game.phase === 'playing') {
      haptics.tap();
      if (this.game.cameraRig.photo.active) this.game.togglePhotoMode(false);
      else this.game.togglePause();
    } else if (this.game.phase === 'paused') {
      haptics.tap();
      this.game.togglePause();
    }
  }

  private el(tag: string, cls: string) {
    const d = document.createElement(tag);
    d.className = cls;
    return d;
  }

  private defaultKeyFor(action: string): string {
    const defaults: Record<string, string> = {
      missile: 'M', flare: 'F', camera: 'C', target: 'TAB', pause: 'ESC', gear: 'G', canopy: 'H',
    };
    return defaults[action] ?? '-';
  }

  private buildTitle() {
    const resumeCh = this.game.storySave.currentChapter || 1;
    this.lastTitleChapter = resumeCh;
    const chDef = STORY_CHAPTERS[resumeCh - 1] ?? STORY_CHAPTERS[0];
    const muted = this.game.settings.masterVolume <= 0.01;

    this.titleEl.innerHTML = `
      <div class="t-topbar">
        <div class="t-brand">
          <svg width="34" height="16" viewBox="0 0 120 44" fill="none">
            <path d="M60 6 L72 22 L116 14 L82 28 L66 26 L60 38 L54 26 L38 28 L4 14 L48 22 Z" fill="#f0b86b"/>
          </svg>
          <span class="t-brand-name">SKY LANCE</span>
        </div>
        <div class="t-top-icons">
          <button class="t-badge-btn" id="btn-title-qual" aria-label="Quality">${this.game.settings.quality.toUpperCase()}</button>
          <button class="t-circle-btn" id="btn-title-mute" aria-label="Audio">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z"/>
              ${muted ? '<line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>' : '<path d="M15.5 8.5a5 5 0 010 7"/><path d="M19 5a9 9 0 010 14"/>'}
            </svg>
          </button>
          <button class="t-circle-btn" id="btn-title-credits" aria-label="Credits">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><circle cx="12" cy="7.5" r="0.6" fill="currentColor"/>
            </svg>
          </button>
          <button class="t-circle-btn" id="btn-title-settings" aria-label="Settings">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.65.24 1.15.81 1.32 1.5.1.38.18.78.18 1.5s-.08 1.12-.18 1.5c-.17.69-.67 1.26-1.32 1.5z"/>
            </svg>
          </button>
        </div>
      </div>

      <div class="t-dock">
        <button class="t-mission-pill" id="btn-title-chapters">
          <div class="t-mp-kicker">SOLARA CAMPAIGN · CH.${resumeCh}</div>
          <div class="t-mp-title">${chDef.title.toUpperCase()}</div>
          <span class="t-mp-chev">›</span>
        </button>

        <div class="t-play-wrap">
          <div class="controls-strip">
            <span><b>W/S</b> Pitch</span>
            <span><b>A/D</b> Roll</span>
            <span><b>SHIFT</b> A/B</span>
            <span><b>SPACE</b> Gun</span>
            <span><b>M</b> Msl</span>
            <span><b>F</b> Flare</span>
          </div>
          <button class="t-play-btn" id="btn-launch">
            <span>${resumeCh > 1 ? 'SORTIE' : 'PLAY'}</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>
          </button>
        </div>
      </div>
    `;

    this.titleEl.querySelector('#btn-launch')?.addEventListener('click', () => {
      haptics.tap();
      this.game.startMission();
    });
    this.titleEl.querySelector('#btn-title-chapters')?.addEventListener('click', () => {
      haptics.tap();
      this.modal = 'chapters';
      this.renderPauseModal(true);
    });
    this.titleEl.querySelector('#btn-title-settings')?.addEventListener('click', () => {
      haptics.tap();
      this.modal = 'settings';
      this.renderPauseModal(true);
    });
    this.titleEl.querySelector('#btn-title-credits')?.addEventListener('click', () => {
      haptics.tap();
      this.modal = 'credits';
      this.renderPauseModal(true);
    });
    this.titleEl.querySelector('#btn-title-mute')?.addEventListener('click', () => {
      haptics.toggle();
      this.game.toggleMute();
      this.buildTitle();
    });
    this.titleEl.querySelector('#btn-title-qual')?.addEventListener('click', () => {
      haptics.toggle();
      const order: QualityPresetId[] = ['Low', 'Medium', 'High', 'Ultra'];
      const next = order[(order.indexOf(this.game.settings.quality) + 1) % order.length];
      this.game.setQuality(next);
      this.buildTitle();
    });
  }

  private buildCreditsRoll() {
    const models = CREDITS_LIST.map((c) => `<div><b>${c.name}</b> — ${c.author} (${c.license})</div>`).join('');
    this.creditsRollEl.innerHTML = `
      <div class="credits-roll">
        <div style="font-family:var(--mono);font-size:12px;letter-spacing:0.26em;color:#f0b86b;">END OF SORTIE</div>
        <h2>SKY LANCE</h2>
        <div>Not bad for a test flight.</div>
        <h3>3D MODELS PROVIDED BY SKETCHFAB</h3>
        ${models}
        <h3>ENVIRONMENT HDRI</h3>
        <div><b>${HDRI_ASSET.name}</b> — ${HDRI_ASSET.author} (${HDRI_ASSET.license})</div>
        <h3>AUDIO & MUSIC</h3>
        <div>Procedural adaptive orchestral score & Web Audio synthesizer</div>
        <h3>ENGINE & PHYSICS</h3>
        <div>Babylon.js (Apache 2.0) · Havok Physics (MIT) · glTF-Transform · Vite</div>
        <div style="margin-top:34px;color:#f0b86b;font-size:14px;">THANK YOU FOR FLYING</div>
      </div>
    `;
  }

  private buildHud() {
    this.hudEl.innerHTML = `
      <div class="hud-top">
        <div class="hud-pill hud-mission" id="hud-mission">CANYON RUN</div>
        <div class="hud-pill hud-heading" id="hud-hdg">HDG 000</div>
        <div class="hud-actions-top">
          <button class="icon-btn" id="btn-map">MAP [N]</button>
          <button class="icon-btn" id="btn-photo">PHOTO</button>
          <button class="icon-btn" id="btn-cam">CAM: CHASE</button>
          <button class="icon-btn" id="btn-pause">PAUSE</button>
        </div>
      </div>
      <div class="slowmo-badge" id="hud-slowmo">NEAR MISS</div>
      <div class="minimap" id="hud-minimap" title="Open Tactical Map"></div>
      <div class="reticle"></div>
      <div class="killfeed" id="hud-killfeed"></div>
      <div class="warning-banner" id="hud-warn" style="display:none;">MISSILE ALERT — FLARES [F]</div>
      <div class="hud-telemetry-left">
        <div class="tele-label">IAS KTS</div>
        <div class="tele-val" id="hud-spd">295</div>
        <div class="tele-sub" id="hud-ab">MIL</div>
        <div class="throttle-bar"><div class="throttle-fill" id="hud-thr-fill" style="height:55%;"></div></div>
      </div>
      <div class="hud-telemetry-right">
        <div class="tele-label">ALT M</div>
        <div class="tele-val" id="hud-alt">120</div>
        <div class="tele-sub" id="hud-g">1.0 G</div>
        <div class="tele-sub" id="hud-stall" style="color:#ff6b57;display:none;">STALL</div>
      </div>
      <div class="hud-bottom">
        <div>
          <div style="font-size:11px;letter-spacing:0.12em;">AIRFRAME <span id="hud-hp-txt">100%</span> <span id="hud-repair" style="color:#6ee7b7;display:none;">· REPAIRING</span></div>
          <div class="hp-bar-wrap"><div class="hp-bar-fill" id="hud-hp-fill" style="width:100%;"></div></div>
        </div>
        <div class="weapon-rack">
          <div class="weapon-box"><div class="tele-label">CAN</div><div class="weapon-val" id="hud-ammo">60</div></div>
          <div class="weapon-box"><div class="tele-label">MSL</div><div class="weapon-val" id="hud-msl">2</div></div>
          <div class="weapon-box"><div class="tele-label">FLR</div><div class="weapon-val" id="hud-flr">16</div></div>
        </div>
      </div>
    `;
    this.dMission = this.hudEl.querySelector('#hud-mission');
    this.dHdg = this.hudEl.querySelector('#hud-hdg');
    this.dCam = this.hudEl.querySelector('#btn-cam');
    this.dSpd = this.hudEl.querySelector('#hud-spd');
    this.dAb = this.hudEl.querySelector('#hud-ab');
    this.dAlt = this.hudEl.querySelector('#hud-alt');
    this.dG = this.hudEl.querySelector('#hud-g');
    this.dHpTxt = this.hudEl.querySelector('#hud-hp-txt');
    this.dHpFill = this.hudEl.querySelector('#hud-hp-fill');
    this.dThrFill = this.hudEl.querySelector('#hud-thr-fill');
    this.dAmmo = this.hudEl.querySelector('#hud-ammo');
    this.dMsl = this.hudEl.querySelector('#hud-msl');
    this.dFlr = this.hudEl.querySelector('#hud-flr');
    this.dKill = this.hudEl.querySelector('#hud-killfeed');
    this.dStall = this.hudEl.querySelector('#hud-stall');
    this.dRepair = this.hudEl.querySelector('#hud-repair');
    this.dWarn = this.hudEl.querySelector('#hud-warn');
    this.dSlowmo = this.hudEl.querySelector('#hud-slowmo');

    this.hudEl.querySelector('#btn-map')?.addEventListener('click', () => this.openMap());
    this.hudEl.querySelector('#hud-minimap')?.addEventListener('click', () => this.openMap());
    this.hudEl.querySelector('#btn-photo')?.addEventListener('click', () => this.game.togglePhotoMode(true));
    this.hudEl.querySelector('#btn-cam')?.addEventListener('click', () => this.game.cycleCamera());
    this.hudEl.querySelector('#btn-pause')?.addEventListener('click', () => this.game.togglePause());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyN' && this.game.phase === 'playing' && !this.game.cameraRig.photo.active) {
        this.openMap();
      }
      if ((e.code === 'Enter' || e.code === 'Space') && this.game.phase === 'playing') {
        this.game.skipCutscene();
      }
    });
  }

  private openMap() {
    haptics.tap();
    this.modal = 'map';
    this.game.setPhase('paused');
    this.renderPauseModal(false);
  }

  private buildPhotoBar() {
    this.photoEl.innerHTML = `
      <span style="color:#f0b86b;font-weight:600;">PHOTO</span>
      <label>FOV <input type="range" id="pm-fov" min="24" max="75" value="42" /></label>
      <label>DOF <input type="checkbox" id="pm-dof" /></label>
      <label>FOCUS <input type="range" id="pm-focus" min="10" max="180" value="32" /></label>
      <label>EXP <input type="range" id="pm-exp" min="0.55" max="1.65" step="0.05" value="1.0" /></label>
      <button class="icon-btn" id="pm-hide">HIDE</button>
      <button class="icon-btn" id="pm-exit" style="border-color:#f0b86b;color:#f0b86b;">EXIT</button>
    `;
    this.photoEl.querySelector('#pm-fov')?.addEventListener('input', (e) => {
      this.game.updatePhotoModeParams({ fovDeg: parseFloat((e.target as HTMLInputElement).value) });
    });
    this.photoEl.querySelector('#pm-dof')?.addEventListener('change', (e) => {
      this.game.updatePhotoModeParams({ dofEnabled: (e.target as HTMLInputElement).checked });
    });
    this.photoEl.querySelector('#pm-focus')?.addEventListener('input', (e) => {
      this.game.updatePhotoModeParams({ focusDistM: parseFloat((e.target as HTMLInputElement).value) });
    });
    this.photoEl.querySelector('#pm-exp')?.addEventListener('input', (e) => {
      this.game.updatePhotoModeParams({ exposure: parseFloat((e.target as HTMLInputElement).value) });
    });
    this.photoEl.querySelector('#pm-hide')?.addEventListener('click', () => {
      this.game.updatePhotoModeParams({ hideHud: !this.game.cameraRig.photo.hideHud });
    });
    this.photoEl.querySelector('#pm-exit')?.addEventListener('click', () => this.game.togglePhotoMode(false));
  }

  private buildTouchControls() {
    this.touchEl.innerHTML = `
      <!-- Left half dynamic/fixed thumbstick touch zone -->
      <div class="m-stick-zone" id="m-stick-zone">
        <div class="m-dpad" id="t-stick">
          <div class="m-dpad-ring"></div>
          <div class="m-dpad-cross"></div>
          <div class="m-dpad-knob" id="t-knob"></div>
        </div>
      </div>

      <!-- Top-left compact native icon buttons -->
      <div class="m-top-left">
        <button class="m-icon-btn" id="m-btn-pause" aria-label="Pause">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.2"/><rect x="14" y="4" width="4" height="16" rx="1.2"/></svg>
        </button>
        <button class="m-icon-btn" id="m-btn-cam" aria-label="Camera">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>
        </button>
      </div>

      <!-- Top-center lean objective / radio pill -->
      <div class="m-obj-pill" id="m-obj-pill">
        <span class="m-obj-dot"></span>
        <span id="m-obj-txt">CANYON RUN</span>
      </div>
      <div class="m-warn-pill" id="m-warn-pill" style="display:none;">MISSILE ALERT · FLARE</div>
      <div class="m-oob-pill" id="m-oob-pill" style="display:none;">LEAVING AIRSPACE · TURN BACK</div>
      <div class="m-kill-txt" id="m-kill-txt"></div>

      <!-- Interactive Chapter 1 tutorial coach card -->
      <div class="m-tut-card" id="m-tut-card" style="display:none;">
        <div class="m-tut-copy">
          <div class="m-tut-title" id="m-tut-title">1/5 · STEER</div>
          <div class="m-tut-body" id="m-tut-body">Drag LEFT side to bank through golden gates</div>
        </div>
        <button class="m-tut-skip" id="m-tut-skip">SKIP</button>
      </div>

      <!-- Off-screen directional target pointer (never lose sight of bandits/gates!) -->
      <div class="m-off-arrow" id="m-off-arrow" style="display:none;">
        <div class="m-off-tri" id="m-off-tri">▸</div>
        <div class="m-off-lbl" id="m-off-lbl">BANDIT 1</div>
      </div>

      <!-- Top-right circular sweeping radar minimap (tap for World Map) -->
      <div class="m-radar" id="m-radar" title="Map">
        <div class="m-radar-grid"></div>
        <div class="m-radar-sweep"></div>
        <div id="m-radar-blips"></div>
        <div class="m-radar-jet">▲</div>
      </div>

      <!-- Clean minimal flight telemetry pills & center crosshair -->
      <div class="m-tele-left">
        <div class="m-tele-val" id="m-spd">540</div>
        <div class="m-tele-unit">KPH</div>
      </div>
      <div class="m-tele-right">
        <div class="m-tele-val" id="m-alt">120</div>
        <div class="m-tele-unit">ALT M</div>
      </div>
      <svg class="m-reticle" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="10" fill="none" stroke="rgba(110,238,180,0.82)" stroke-width="1.6"/>
        <circle cx="18" cy="18" r="1.8" fill="#6eeeb4"/>
        <line x1="1" y1="18" x2="7" y2="18" stroke="rgba(110,238,180,0.75)" stroke-width="1.6"/>
        <line x1="29" y1="18" x2="35" y2="18" stroke="rgba(110,238,180,0.75)" stroke-width="1.6"/>
      </svg>

      <!-- Bottom-center sleek Airframe HP bar -->
      <div class="m-hp-wrap">
        <div class="m-hp-fill" id="m-hp-fill" style="width:100%;"></div>
        <div class="m-hp-txt" id="m-hp-txt">100%</div>
      </div>

      <!-- Vertical Metalstorm-style Throttle Drag Rail (BRK / MIL / A/B) -->
      <div class="m-thr-rail" id="m-thr-rail" aria-label="Throttle">
        <div class="m-thr-ab-mark"></div>
        <div class="m-thr-fill" id="m-thr-fill" style="height:55%;"></div>
        <div class="m-thr-knob" id="m-thr-knob" style="bottom:55%;"></div>
        <div class="m-thr-txt" id="m-thr-txt">MIL</div>
      </div>

      <!-- Ergonomic right-thumb weapon cluster (TGT / FLR / MSL / GUN) -->
      <div class="m-weapons">
        <button class="m-wbtn m-tgt" id="t-tgt" aria-label="Switch Target">
          <span class="m-wbtn-tag">TGT</span>
        </button>
        <button class="m-wbtn m-flr" id="t-flr" aria-label="Flares">
          <span class="m-wbtn-tag">FLR</span>
          <span class="m-wbtn-num" id="m-flr-cnt">16</span>
        </button>
        <button class="m-wbtn m-msl" id="t-msl" aria-label="Missile">
          <div class="m-wbtn-bar" id="m-msl-fill" style="height:100%;"></div>
          <span class="m-wbtn-tag">MSL</span>
          <span class="m-wbtn-num" id="m-msl-cnt">2</span>
        </button>
        <button class="m-wbtn m-gun" id="t-fire" aria-label="Cannon">
          <div class="m-wbtn-bar gun" id="m-ammo-fill" style="height:100%;"></div>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L14 9H10L12 2ZM4 11H20V13H4V11ZM6 15H18V17H6V15ZM8 19H16V21H8V19Z"/>
          </svg>
          <span class="m-wbtn-num" id="m-ammo-cnt">60</span>
        </button>
      </div>
    `;

    // Cache mobile nodes once
    this.mSpd = this.touchEl.querySelector('#m-spd');
    this.mAlt = this.touchEl.querySelector('#m-alt');
    this.mHpTxt = this.touchEl.querySelector('#m-hp-txt');
    this.mHpFill = this.touchEl.querySelector('#m-hp-fill');
    this.mMslBtn = this.touchEl.querySelector('#t-msl');
    this.mMslCnt = this.touchEl.querySelector('#m-msl-cnt');
    this.mMslFill = this.touchEl.querySelector('#m-msl-fill');
    this.mGunBtn = this.touchEl.querySelector('#t-fire');
    this.mAmmoCnt = this.touchEl.querySelector('#m-ammo-cnt');
    this.mAmmoFill = this.touchEl.querySelector('#m-ammo-fill');
    this.mFlrBtn = this.touchEl.querySelector('#t-flr');
    this.mFlrCnt = this.touchEl.querySelector('#m-flr-cnt');
    this.mThrFill = this.touchEl.querySelector('#m-thr-fill');
    this.mThrKnob = this.touchEl.querySelector('#m-thr-knob');
    this.mThrTxt = this.touchEl.querySelector('#m-thr-txt');
    this.mObjPill = this.touchEl.querySelector('#m-obj-pill');
    this.mObjTxt = this.touchEl.querySelector('#m-obj-txt');
    this.mWarnPill = this.touchEl.querySelector('#m-warn-pill');
    this.mKillTxt = this.touchEl.querySelector('#m-kill-txt');
    this.mCamBtn = this.touchEl.querySelector('#m-btn-cam');
    this.mRadarBlipsEl = this.touchEl.querySelector('#m-radar-blips');
    this.mStickEl = this.touchEl.querySelector('#t-stick');
    this.mThrRailEl = this.touchEl.querySelector('#m-thr-rail');
    this.mTutCard = this.touchEl.querySelector('#m-tut-card');
    this.mTutTitle = this.touchEl.querySelector('#m-tut-title');
    this.mTutBody = this.touchEl.querySelector('#m-tut-body');
    this.mOffArrow = this.touchEl.querySelector('#m-off-arrow');
    this.mOffArrowTri = this.touchEl.querySelector('#m-off-tri');
    this.mOffArrowLbl = this.touchEl.querySelector('#m-off-lbl');
    this.mOobPill = this.touchEl.querySelector('#m-oob-pill');
    this.touchEl.querySelector('#t-tgt')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      haptics.toggle();
      this.game.input.triggerTargetCycle();
    });
    this.touchEl.querySelector('#m-tut-skip')?.addEventListener('click', () => {
      haptics.tap();
      this.game.skipTutorial();
    });

    // Dynamic floating / fixed virtual stick
    const zone = this.touchEl.querySelector('#m-stick-zone') as HTMLElement;
    const stick = this.touchEl.querySelector('#t-stick') as HTMLElement;
    const knob = this.touchEl.querySelector('#t-knob') as HTMLElement;
    let activeStickId: number | null = null;
    let originX = 0;
    let originY = 0;
    const maxR = 54;

    const placeStickRest = () => {
      stick.style.left = '';
      stick.style.top = '';
      stick.style.transform = '';
      stick.classList.remove('active');
      knob.style.transform = 'translate3d(-50%, -50%, 0)';
    };

    const moveStick = (cx: number, cy: number) => {
      let dx = cx - originX;
      let dy = cy - originY;
      const d = Math.hypot(dx, dy);
      if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
      knob.style.transform = `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0)`;
      this.game.input.setTouchStick(dx / maxR, dy / maxR);
    };

    zone.addEventListener('pointerdown', (e) => {
      if (activeStickId !== null) return;
      activeStickId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      if (this.dynamicStick) {
        const zr = zone.getBoundingClientRect();
        originX = e.clientX;
        originY = e.clientY;
        stick.style.left = `${e.clientX - zr.left}px`;
        stick.style.top = `${e.clientY - zr.top}px`;
        stick.style.transform = 'translate(-50%, -50%)';
      } else {
        const sr = stick.getBoundingClientRect();
        originX = sr.left + sr.width / 2;
        originY = sr.top + sr.height / 2;
      }
      stick.classList.add('active');
      moveStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (activeStickId === e.pointerId) moveStick(e.clientX, e.clientY);
    });
    const endStick = (e: PointerEvent) => {
      if (activeStickId !== e.pointerId) return;
      activeStickId = null;
      this.game.input.setTouchStick(0, 0);
      placeStickRest();
    };
    zone.addEventListener('pointerup', endStick);
    zone.addEventListener('pointercancel', endStick);

    // Smooth vertical Throttle Drag Rail (BRK → MIL → A/B with haptic detent)
    const rail = this.touchEl.querySelector('#m-thr-rail') as HTMLElement;
    let thrId: number | null = null;
    const applyThr = (clientY: number) => {
      const r = rail.getBoundingClientRect();
      const pad = 12;
      const t = Math.max(0, Math.min(1, 1 - (clientY - (r.top + pad)) / (r.height - pad * 2)));
      const inAb = t >= 0.84;
      if (inAb && !this.lastAbDetent) haptics.detent();
      this.lastAbDetent = inAb;
      this.game.input.setTouchThrottleTarget(t);
      if (this.mThrFill) {
        this.mThrFill.style.height = `${Math.round(t * 100)}%`;
        this.mThrFill.classList.toggle('ab', inAb);
      }
      if (this.mThrKnob) this.mThrKnob.style.bottom = `${Math.round(t * 100)}%`;
      if (this.mThrTxt) this.mThrTxt.textContent = inAb ? 'A/B' : t < 0.25 ? 'BRK' : `${Math.round(22 + t * 78)}%`;
    };
    rail.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      thrId = e.pointerId;
      this.thrDragging = true;
      rail.setPointerCapture(e.pointerId);
      applyThr(e.clientY);
    });
    rail.addEventListener('pointermove', (e) => {
      if (thrId === e.pointerId) applyThr(e.clientY);
    });
    const endThr = (e: PointerEvent) => {
      if (thrId !== e.pointerId) return;
      thrId = null;
      this.thrDragging = false;
      this.game.input.setTouchThrottleTarget(null);
    };
    rail.addEventListener('pointerup', endThr);
    rail.addEventListener('pointercancel', endThr);

    // Cannon continuous hold
    const gunBtn = this.touchEl.querySelector('#t-fire') as HTMLElement;
    let gunId: number | null = null;
    gunBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      gunId = e.pointerId;
      gunBtn.setPointerCapture(e.pointerId);
      gunBtn.classList.add('pressed');
      haptics.fire();
      this.game.input.setTouchFire(true);
    });
    const endGun = (e: PointerEvent) => {
      if (gunId !== e.pointerId) return;
      gunId = null;
      gunBtn.classList.remove('pressed');
      this.game.input.setTouchFire(false);
    };
    gunBtn.addEventListener('pointerup', endGun);
    gunBtn.addEventListener('pointercancel', endGun);

    this.touchEl.querySelector('#t-msl')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      haptics.tap();
      this.game.input.triggerMissile();
    });
    this.touchEl.querySelector('#t-flr')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      haptics.tap();
      this.game.input.triggerFlare();
    });
    this.touchEl.querySelector('#m-btn-pause')?.addEventListener('click', () => {
      haptics.tap();
      this.game.togglePause();
    });
    this.mCamBtn?.addEventListener('click', () => {
      haptics.toggle();
      this.game.cycleCamera();
    });
    this.touchEl.querySelector('#m-radar')?.addEventListener('click', () => this.openMap());
  }

  public setLoadingText(text: string) {
    const el = this.loadingEl.querySelector('#loading-msg');
    if (el) el.textContent = text;
    if (text.includes('atmosphere')) this.loadingPct = 32;
    else if (text.includes('Havok')) this.loadingPct = 58;
    else if (text.includes('fighter')) this.loadingPct = 78;
    else if (text.includes('Calibrating')) this.loadingPct = 88;
    else if (text.includes('Finalizing')) this.loadingPct = 96;
    else this.loadingPct = Math.min(92, this.loadingPct + 12);
    if (this.loadingFillEl) this.loadingFillEl.style.width = `${this.loadingPct}%`;
  }

  public setPhase(phase: HudSnapshot['phase']) {
    if (phase !== 'loading' && this.loadingFillEl) this.loadingFillEl.style.width = '100%';
    this.loadingEl.style.display = phase === 'loading' ? 'flex' : 'none';
    if (phase === 'title') {
      const ch = this.game.storySave.currentChapter || 1;
      if (ch !== this.lastTitleChapter) this.buildTitle();
    }
    this.titleEl.style.display = phase === 'title' ? 'flex' : 'none';
    this.hudEl.style.display = phase === 'playing' ? 'block' : 'none';
    this.markersEl.style.display = phase === 'playing' ? 'block' : 'none';
    this.touchEl.classList.toggle('active', phase === 'playing' && this.mobileMode);
    this.endEl.style.display = phase === 'victory' || phase === 'defeat' ? 'flex' : 'none';
    if (phase !== 'playing') this.lastEndKey = '';

    if (phase === 'paused') {
      this.modal = 'none';
      this.renderPauseModal(false);
    } else if (phase !== 'title') {
      this.pauseEl.style.display = 'none';
    }

    if (phase === 'victory' || phase === 'defeat') {
      const key = `${phase}:${this.game.defeatReason}`;
      if (key !== this.lastEndKey) {
        this.lastEndKey = key;
        const reason = this.game.defeatReason || 'AIRCRAFT LOST';
        const hasCheckpoint = phase === 'defeat' && this.game.hasCheckpoint();
        this.endEl.innerHTML = `
          <div class="sheet-card" style="text-align:center;">
            <div class="sheet-kicker" style="color:${phase === 'victory' ? '#6ee7b7' : '#f87171'};">${phase === 'victory' ? 'AIRSPACE SECURED' : reason}</div>
            <div class="sheet-title">${phase === 'victory' ? 'SORTIE COMPLETE' : 'AIRCRAFT LOST'}</div>
            <div class="sheet-actions" style="flex-direction:row;justify-content:center;gap:10px;">
              ${hasCheckpoint ? `<button class="t-play-btn compact" id="btn-resume-checkpoint">RESUME FROM CHECKPOINT</button>` : ''}
              <button class="t-play-btn compact" id="btn-retry">${phase === 'victory' ? 'FLY AGAIN' : 'RETRY CHAPTER'}</button>
              <button class="sheet-btn" id="btn-menu">HANGAR</button>
            </div>
          </div>
        `;
        if (hasCheckpoint) {
          this.endEl.querySelector('#btn-resume-checkpoint')?.addEventListener('click', () => {
            haptics.tap();
            if (this.game.restoreFromCheckpoint()) {
              this.endEl.style.display = 'none';
            }
          });
        }
        this.endEl.querySelector('#btn-retry')?.addEventListener('click', () => { haptics.tap(); this.game.startMission(); });
        this.endEl.querySelector('#btn-menu')?.addEventListener('click', () => { haptics.tap(); this.game.setPhase('title'); });
      }
    }
  }

  private renderPauseModal(fromTitle: boolean) {
    this.pauseEl.style.display = 'flex';
    const s = this.game.settings;

    const closeModal = () => {
      haptics.tap();
      if (fromTitle) {
        this.modal = 'none';
        this.pauseEl.style.display = 'none';
      } else {
        this.modal = 'none';
        this.renderPauseModal(false);
      }
    };

    if (this.modal === 'chapters') {
      const save = this.game.storySave;
      const cards = STORY_CHAPTERS.map((ch) => {
        const unlocked = ch.id <= save.unlockedChapter;
        const done = save.completedChapters.includes(ch.id);
        return `
          <button class="ch-card ${done ? 'done' : unlocked ? 'open' : ''}" data-ch="${ch.id}">
            <div class="ch-card-top">
              <span class="ch-num">CH.${ch.id}</span>
              <span class="ch-status">${done ? 'CLEARED' : unlocked ? 'ACTIVE' : 'PLAY'}</span>
            </div>
            <div class="ch-name">${ch.title}</div>
            <div class="ch-obj">${ch.objectiveText}</div>
          </button>
        `;
      }).join('');
      this.pauseEl.innerHTML = `
        <div class="sheet-card wide">
          <div class="sheet-header">
            <div class="sheet-title">Chapters</div>
            <button class="sheet-close" id="btn-back" aria-label="Close">✕</button>
          </div>
          <div class="ch-grid">${cards}</div>
        </div>
      `;
      this.pauseEl.querySelectorAll('[data-ch]').forEach((b) => {
        b.addEventListener('click', () => {
          haptics.tap();
          const id = parseInt(b.getAttribute('data-ch') || '1', 10);
          this.modal = 'none';
          this.pauseEl.style.display = 'none';
          this.game.startChapter(id, true);
        });
      });
      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', closeModal);
      return;
    }

    if (this.modal === 'map') {
      const disc = this.game.worldProgress.discoveredZones;
      const cards = WORLD_ZONES.map((z) => {
        const found = disc.includes(z.id);
        return `
          <button class="ch-card ${found ? 'open' : ''}" data-travel="${z.id}" style="--accent:${z.accent};">
            <div class="ch-card-top">
              <span class="ch-num" style="color:${z.accent};">${z.shortName}</span>
              <span class="ch-status">${found ? 'DEPLOY' : 'CHART'}</span>
            </div>
            <div class="ch-name">${z.landmarkName}</div>
          </button>
        `;
      }).join('');
      this.pauseEl.innerHTML = `
        <div class="sheet-card wide">
          <div class="sheet-header">
            <div>
              <div class="sheet-kicker">DISCOVERED ${disc.length}/${WORLD_ZONES.length} · CACHES ${this.game.worldProgress.collectedPois.length}/3</div>
              <div class="sheet-title">Solara Airspace</div>
            </div>
            <button class="sheet-close" id="btn-back" aria-label="Close">✕</button>
          </div>
          <div class="ch-grid">${cards}</div>
        </div>
      `;
      this.pauseEl.querySelectorAll('[data-travel]').forEach((b) => {
        b.addEventListener('click', () => {
          haptics.tap();
          const id = b.getAttribute('data-travel') as ZoneId;
          this.modal = 'none';
          this.pauseEl.style.display = 'none';
          this.game.fastTravelToZone(id);
        });
      });
      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', () => {
        haptics.tap();
        this.modal = 'none';
        this.game.togglePause();
      });
      return;
    }

    if (this.modal === 'credits') {
      const items = CREDITS_LIST.map(
        (c) => `<div class="credit-item"><b>${c.name}</b> · ${c.author} <span>(${c.license})</span></div>`
      ).join('');
      this.pauseEl.innerHTML = `
        <div class="sheet-card">
          <div class="sheet-header">
            <div>
              <div class="sheet-kicker">3D MODELS PROVIDED BY SKETCHFAB</div>
              <div class="sheet-title">Credits</div>
            </div>
            <button class="sheet-close" id="btn-back" aria-label="Close">✕</button>
          </div>
          <div class="credit-scroll">
            ${items}
            <div class="credit-item"><b>${HDRI_ASSET.name} HDRI</b> · ${HDRI_ASSET.author} <span>(${HDRI_ASSET.license})</span></div>
          </div>
        </div>
      `;
      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', closeModal);
      return;
    }

    if (this.modal === 'settings') {
      const presets: QualityPresetId[] = ['Low', 'Medium', 'High', 'Ultra'];
      this.pauseEl.innerHTML = `
        <div class="sheet-card wide">
          <div class="sheet-header">
            <div class="sheet-title">Settings</div>
            <button class="sheet-close" id="btn-back" aria-label="Done">✓</button>
          </div>
          <div class="set-grid">
            <div class="set-row">
              <span>Graphics</span>
              <div class="seg-group">
                ${presets.map((p) => `<button class="seg-btn ${s.quality === p ? 'active' : ''}" data-preset="${p}">${p === 'Medium' ? 'Med' : p}</button>`).join('')}
              </div>
            </div>
            <div class="set-row">
              <span>Stick</span>
              <div class="seg-group">
                <button class="seg-btn ${this.dynamicStick ? 'active' : ''}" id="stk-dyn">Dynamic</button>
                <button class="seg-btn ${!this.dynamicStick ? 'active' : ''}" id="stk-fix">Fixed</button>
              </div>
            </div>
            <div class="set-row">
              <span>Sensitivity</span>
              <input class="app-slider" type="range" id="rng-sens" min="0.4" max="1.4" step="0.05" value="${s.sensitivity}" />
            </div>
            <div class="set-row">
              <span>Master</span>
              <input class="app-slider" type="range" id="rng-master" min="0" max="1" step="0.05" value="${s.masterVolume}" />
            </div>
            <div class="set-row">
              <span>Music</span>
              <input class="app-slider" type="range" id="rng-music" min="0" max="1" step="0.05" value="${s.musicVolume}" />
            </div>
            <div class="set-row">
              <span>Invert Pitch</span>
              <button class="sw-btn ${s.invertPitch ? 'on' : ''}" id="sw-inv"><span></span></button>
            </div>
            <div class="set-row">
              <span>Haptics</span>
              <button class="sw-btn ${this.hapticsOn ? 'on' : ''}" id="sw-hap"><span></span></button>
            </div>
            <div class="set-row">
              <span>Touch HUD</span>
              <button class="sw-btn ${this.mobileMode ? 'on' : ''}" id="sw-mob"><span></span></button>
            </div>
            <div class="set-row">
              <span>Difficulty</span>
              <div class="seg-group">
                ${(['easy', 'normal', 'hard'] as const).map((d) => `<button class="seg-btn ${s.difficulty === d ? 'active' : ''}" data-diff="${d}">${d.charAt(0).toUpperCase() + d.slice(1)}</button>`).join('')}
              </div>
            </div>
            <div class="set-row">
              <span>Colorblind</span>
              <div class="seg-group">
                ${(['none', 'protanopia', 'deuteranopia', 'tritanopia'] as const).map((m) => `<button class="seg-btn ${s.colorblindMode === m ? 'active' : ''}" data-cb="${m}">${m.charAt(0).toUpperCase() + m.slice(1)}</button>`).join('')}
              </div>
            </div>
            <div class="set-row">
              <span>Controls</span>
              <div class="seg-group" style="flex-direction:column;gap:6px;align-items:flex-start;">
                ${(['missile', 'flare', 'camera', 'target', 'pause', 'gear', 'canopy'] as const).map((action) => {
                  const bound = s.controlRemap[action] || this.defaultKeyFor(action);
                  return `<button class="seg-btn" data-remap="${action}" style="width:140px;text-align:left;">${action.toUpperCase()}: ${bound}</button>`;
                }).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
      this.pauseEl.querySelectorAll('[data-preset]').forEach((b) => {
        b.addEventListener('click', () => {
          haptics.toggle();
          const p = b.getAttribute('data-preset') as QualityPresetId;
          this.game.setQuality(p);
          this.buildTitle();
          this.renderPauseModal(fromTitle);
        });
      });
      this.pauseEl.querySelector('#stk-dyn')?.addEventListener('click', () => {
        haptics.toggle();
        this.dynamicStick = true;
        try { localStorage.setItem(CONTROL_STYLE_KEY, 'dynamic'); } catch { /* noop */ }
        this.renderPauseModal(fromTitle);
      });
      this.pauseEl.querySelector('#stk-fix')?.addEventListener('click', () => {
        haptics.toggle();
        this.dynamicStick = false;
        try { localStorage.setItem(CONTROL_STYLE_KEY, 'fixed'); } catch { /* noop */ }
        this.renderPauseModal(fromTitle);
      });
      this.pauseEl.querySelector('#rng-master')?.addEventListener('input', (e) => {
        this.game.updateSettings({ masterVolume: parseFloat((e.target as HTMLInputElement).value) });
      });
      this.pauseEl.querySelector('#rng-music')?.addEventListener('input', (e) => {
        this.game.updateSettings({ musicVolume: parseFloat((e.target as HTMLInputElement).value) });
      });
      this.pauseEl.querySelector('#rng-sens')?.addEventListener('input', (e) => {
        this.game.updateSettings({ sensitivity: parseFloat((e.target as HTMLInputElement).value) });
      });
      this.pauseEl.querySelector('#sw-inv')?.addEventListener('click', () => {
        haptics.toggle();
        this.game.updateSettings({ invertPitch: !s.invertPitch });
        this.renderPauseModal(fromTitle);
      });
      this.pauseEl.querySelector('#sw-hap')?.addEventListener('click', () => {
        this.hapticsOn = !this.hapticsOn;
        setHapticsEnabled(this.hapticsOn);
        haptics.toggle();
        try { localStorage.setItem(HAPTICS_KEY, this.hapticsOn ? '1' : '0'); } catch { /* noop */ }
        this.renderPauseModal(fromTitle);
      });
      this.pauseEl.querySelector('#sw-mob')?.addEventListener('click', () => {
        haptics.toggle();
        this.mobileMode = !this.mobileMode;
        document.body.classList.toggle('mobile-hud', this.mobileMode);
        this.touchEl.classList.toggle('active', this.game.phase === 'playing' && this.mobileMode);
        this.renderPauseModal(fromTitle);
      });
      this.pauseEl.querySelectorAll('[data-diff]').forEach((b) => {
        b.addEventListener('click', () => {
          haptics.toggle();
          const d = b.getAttribute('data-diff') as DifficultyLevel;
          this.game.updateSettings({ difficulty: d });
          this.renderPauseModal(fromTitle);
        });
      });
      this.pauseEl.querySelectorAll('[data-cb]').forEach((b) => {
        b.addEventListener('click', () => {
          haptics.toggle();
          const m = b.getAttribute('data-cb') as 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';
          this.game.updateSettings({ colorblindMode: m });
          // Apply colorblind class to body for CSS patterns
          document.body.className = document.body.className.replace(/colorblind-\S+/g, '');
          if (m !== 'none') document.body.classList.add(`colorblind-${m}`);
          this.renderPauseModal(fromTitle);
        });
      });
      // ---- Control remapping UI ----
      this.pauseEl.querySelectorAll('[data-remap]').forEach((b) => {
        b.addEventListener('click', () => {
          const action = b.getAttribute('data-remap')!;
          this.remappingAction = action;
          b.textContent = 'PRESS KEY…';
          b.classList.add('remapping');
        });
      });
      const onRemapKey = (e: KeyboardEvent) => {
        if (!this.remappingAction) return;
        e.preventDefault();
        const code = e.code;
        const remap = { ...this.game.settings.controlRemap };
        remap[this.remappingAction] = code;
        this.game.updateSettings({ controlRemap: remap });
        this.remappingAction = null;
        this.renderPauseModal(fromTitle);
        window.removeEventListener('keydown', onRemapKey);
      };
      window.addEventListener('keydown', onRemapKey);

      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', closeModal);
      return;
    }

    // Native compact Pause deck
    this.pauseEl.innerHTML = `
      <div class="sheet-card">
        <div class="sheet-header">
          <div>
            <div class="sheet-kicker">CH.${this.game.currentChapter.id} · ${this.game.currentChapter.title.toUpperCase()}</div>
            <div class="sheet-title">Paused</div>
          </div>
          <button class="sheet-close" id="btn-resume-x" aria-label="Resume">✕</button>
        </div>
        <div class="pause-grid">
          <button class="t-play-btn compact span-2" id="btn-resume">RESUME</button>
          <button class="sheet-btn" id="btn-open-ch">Chapters</button>
          <button class="sheet-btn" id="btn-open-map">Map</button>
          <button class="sheet-btn" id="btn-settings">Settings</button>
          <button class="sheet-btn" id="btn-credits">Credits</button>
          <button class="sheet-btn" id="btn-restart">Restart</button>
          <button class="sheet-btn" id="btn-home">Hangar</button>
        </div>
      </div>
    `;
    this.pauseEl.querySelector('#btn-resume')?.addEventListener('click', () => { haptics.tap(); this.game.togglePause(); });
    this.pauseEl.querySelector('#btn-resume-x')?.addEventListener('click', () => { haptics.tap(); this.game.togglePause(); });
    this.pauseEl.querySelector('#btn-open-ch')?.addEventListener('click', () => { haptics.tap(); this.modal = 'chapters'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-open-map')?.addEventListener('click', () => { haptics.tap(); this.modal = 'map'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-settings')?.addEventListener('click', () => { haptics.tap(); this.modal = 'settings'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-credits')?.addEventListener('click', () => { haptics.tap(); this.modal = 'credits'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-restart')?.addEventListener('click', () => { haptics.tap(); this.game.startMission(); });
    this.pauseEl.querySelector('#btn-home')?.addEventListener('click', () => { haptics.tap(); this.pauseEl.style.display = 'none'; this.game.setPhase('title'); });
  }

  public updateHud(h: HudSnapshot) {
    if (h.phase !== 'playing') {
      this.photoEl.style.display = 'none';
      this.gVigEl.style.opacity = '0';
      return;
    }

    if (h.locked && !this.lastLocked) haptics.lock();
    this.lastLocked = h.locked;

    // Cutscene letterboxing & rolling ending credits
    this.letterTopEl.classList.toggle('active', h.cutsceneActive);
    this.letterBotEl.classList.toggle('active', h.cutsceneActive);
    this.creditsRollEl.classList.toggle('active', h.endingCredits);

    // Dirty-checked subtitle bar (NO innerHTML rebuild every frame!)
    const subKey = `${h.subtitleSpeaker}|${h.subtitleText}|${h.cutsceneActive}|${h.endingCredits}`;
    if (subKey !== this.lastSubtitleKey) {
      this.lastSubtitleKey = subKey;
      if (h.subtitleText) {
        this.subtitleEl.classList.add('active');
        this.subtitleEl.innerHTML = `
          <div class="subtitle-speaker">${h.subtitleSpeaker}</div>
          <div class="subtitle-text">${h.subtitleText}</div>
          ${h.cutsceneActive && !h.endingCredits ? '<button class="skip-pill" id="btn-skip-cut">SKIP</button>' : ''}
        `;
        this.subtitleEl.querySelector('#btn-skip-cut')?.addEventListener('click', () => {
          haptics.tap();
          this.game.skipCutscene();
        });
      } else {
        this.subtitleEl.classList.remove('active');
      }
    }

    const hidePlayHud = h.photoMode || h.cutsceneActive;
    this.photoEl.style.display = h.photoMode ? 'flex' : 'none';
    this.hudEl.style.display = hidePlayHud ? 'none' : 'block';
    this.markersEl.style.display = hidePlayHud ? 'none' : 'block';
    this.touchEl.classList.toggle('active', !hidePlayHud && this.mobileMode);

    if (this.mobileMode && !hidePlayHud) {
      if (this.mSpd) this.mSpd.textContent = String(Math.round(h.speedMs * 3.6));
      if (this.mAlt) this.mAlt.textContent = String(h.altitudeM);
      if (this.mHpTxt) this.mHpTxt.textContent = `${h.hp}%`;
      if (this.mHpFill) {
        this.mHpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, h.hp / h.maxHp)).toFixed(3)})`;
        this.mHpFill.classList.toggle('low', h.hp < 35);
      }
      if (this.mMslCnt) this.mMslCnt.textContent = h.missiles > 0 ? String(h.missiles) : `${Math.round(h.missileReloadProgress * 100)}%`;
      if (this.mMslFill) this.mMslFill.style.transform = `scaleY(${(h.missiles < h.maxMissiles ? h.missileReloadProgress : 1).toFixed(3)})`;
      if (this.mMslBtn) {
        this.mMslBtn.classList.toggle('locked', h.locked && h.missiles > 0);
        this.mMslBtn.classList.toggle('reloading', h.missiles === 0);
      }
      if (this.mAmmoCnt) this.mAmmoCnt.textContent = h.ammoReloading ? 'RLD' : String(h.ammo);
      if (this.mAmmoFill) this.mAmmoFill.style.transform = `scaleY(${h.ammoReloadProgress.toFixed(3)})`;
      if (this.mGunBtn) this.mGunBtn.classList.toggle('reloading', h.ammoReloading);
      if (this.mFlrCnt) this.mFlrCnt.textContent = String(h.flares);
      if (this.mFlrBtn) this.mFlrBtn.classList.toggle('alert', h.missileWarning);
      if (this.mObjTxt) this.mObjTxt.textContent = h.missionStage || h.chapterObjective;
      if (this.mObjPill) this.mObjPill.classList.toggle('calm', h.hudCalm && !h.subtitleText);
      if (this.mWarnPill) this.mWarnPill.style.display = h.missileWarning ? 'block' : 'none';
      if (this.mOobPill) {
        if (h.oobWarning === 'none') {
          this.mOobPill.style.display = 'none';
        } else {
          this.mOobPill.style.display = 'block';
          this.mOobPill.classList.toggle('critical', h.oobWarning === 'critical');
          this.mOobPill.textContent =
            h.oobWarning === 'critical'
              ? `RESTRICTED ZONE · AUTO-TURN ${h.oobCountdown}s`
              : 'LEAVING AIRSPACE · TURN BACK';
        }
      }
      if (this.mKillTxt) this.mKillTxt.textContent = h.killFeed;

      // Keep throttle slider visually synced when not actively dragging
      if (!this.thrDragging) {
        const pct = Math.round(Math.max(0, Math.min(1, (h.throttle - 0.1) / 1.22)) * 100);
        if (this.mThrFill) {
          this.mThrFill.style.height = `${pct}%`;
          this.mThrFill.classList.toggle('ab', h.afterburner);
        }
        if (this.mThrKnob) this.mThrKnob.style.bottom = `${pct}%`;
        if (this.mThrTxt) this.mThrTxt.textContent = h.afterburner ? 'A/B' : `${Math.round(h.throttle * 100)}%`;
      }

      // Live heading-relative radar blips (pooled DOM nodes — zero GC churn!)
      if (this.mRadarBlipsEl) {
        const seenB = new Set<string>();
        for (const b of h.radarBlips) {
          seenB.add(b.id);
          let dot = this.radarBlipPool.get(b.id);
          if (!dot) {
            dot = document.createElement('div');
            dot.className = `m-radar-blip ${b.kind}`;
            this.mRadarBlipsEl.appendChild(dot);
            this.radarBlipPool.set(b.id, dot);
          }
          dot.style.display = 'block';
          dot.style.background = b.color;
          dot.style.left = `${(b.x * 100).toFixed(1)}%`;
          dot.style.top = `${(b.y * 100).toFixed(1)}%`;
        }
        for (const [id, dot] of this.radarBlipPool) {
          if (!seenB.has(id)) dot.style.display = 'none';
        }
      }

      // Off-screen target pointer arrow
      if (this.mOffArrow && this.mOffArrowTri && this.mOffArrowLbl) {
        if (h.offscreenArrow) {
          const a = h.offscreenArrow;
          this.mOffArrow.style.display = 'flex';
          this.mOffArrow.style.left = `${(a.x * 100).toFixed(1)}%`;
          this.mOffArrow.style.top = `${(a.y * 100).toFixed(1)}%`;
          this.mOffArrow.style.color = a.color;
          this.mOffArrowTri.style.transform = `rotate(${a.angleDeg}deg)`;
          this.mOffArrowLbl.textContent = `${a.label} · ${a.distM}m`;
        } else {
          this.mOffArrow.style.display = 'none';
        }
      }

      // Interactive Chapter 1 tutorial card + soft highlight on the exact control to try!
      const tutActive = h.tutorialStep > 0;
      if (this.mTutCard && this.mTutTitle && this.mTutBody) {
        this.mTutCard.style.display = tutActive ? 'flex' : 'none';
        if (tutActive) {
          this.mTutTitle.textContent = h.tutorialTitle;
          this.mTutBody.textContent = h.tutorialBody;
        }
      }
      this.mStickEl?.classList.toggle('tut-pulse', tutActive && h.tutorialTarget === 'stick');
      this.mThrRailEl?.classList.toggle('tut-pulse', tutActive && h.tutorialTarget === 'throttle');
      this.mGunBtn?.classList.toggle('tut-pulse', tutActive && h.tutorialTarget === 'gun');
      this.mMslBtn?.classList.toggle('tut-pulse', tutActive && h.tutorialTarget === 'msl');
      this.mFlrBtn?.classList.toggle('tut-pulse', tutActive && h.tutorialTarget === 'flr');
    }

    this.photoEl.style.opacity = h.photoMode && h.photoHideHud ? '0.28' : '1';
    this.hudEl.classList.toggle('calm', h.hudCalm);
    this.gVigEl.style.opacity = String(h.gVignette.toFixed(2));
    this.dSlowmo?.classList.toggle('active', h.nearMissActive);

    // Desktop HUD updates (zero querySelector calls)
    if (!this.mobileMode && !hidePlayHud) {
      if (this.dMission) this.dMission.textContent = `CH.${h.chapterId} ${h.chapterTitle.toUpperCase()} · ${h.missionStage}`;
      if (this.dHdg) this.dHdg.textContent = `HDG ${String(h.headingDeg).padStart(3, '0')}`;
      if (this.dCam) this.dCam.textContent = `CAM: ${h.cameraMode.toUpperCase()}`;
      if (this.dSpd) this.dSpd.textContent = String(h.speedKnots);
      if (this.dAb) this.dAb.textContent = h.afterburner ? 'A/B MAX' : `${Math.round(h.throttle * 100)}%`;
      if (this.dAlt) this.dAlt.textContent = String(h.altitudeM);
      if (this.dG) this.dG.textContent = `${h.gForce.toFixed(1)} G`;
      if (this.dHpTxt) this.dHpTxt.textContent = `${h.hp}%`;
      if (this.dAmmo) this.dAmmo.textContent = h.ammoReloading ? `RLD ${Math.round(h.ammoReloadProgress * 100)}%` : `${h.ammo}/${h.maxAmmo}`;
      if (this.dMsl) this.dMsl.textContent = h.missiles < h.maxMissiles ? `${h.missiles}/${h.maxMissiles} (${Math.round(h.missileReloadProgress * 100)}%)` : `${h.missiles}/${h.maxMissiles}`;
      if (this.dFlr) this.dFlr.textContent = String(h.flares);
      if (this.dKill) this.dKill.textContent = h.killFeed;
      if (this.dThrFill) this.dThrFill.style.height = `${Math.min(100, (h.throttle / 1.32) * 100)}%`;
      if (this.dHpFill) {
        this.dHpFill.style.width = `${(h.hp / h.maxHp) * 100}%`;
        this.dHpFill.classList.toggle('low', h.hp < 35);
      }
      if (this.dStall) this.dStall.style.display = h.stalling ? 'block' : 'none';
      if (this.dRepair) this.dRepair.style.display = h.repairing ? 'inline' : 'none';
      if (this.dWarn) this.dWarn.style.display = h.missileWarning ? 'block' : 'none';

      // Init desktop minimap dots once
      const mm = this.hudEl.querySelector('#hud-minimap') as HTMLElement | null;
      if (mm) {
        const toPct = (v: number) => Math.max(4, Math.min(96, ((v + 4200) / 8400) * 100));
        if (!this.dMinimapInit) {
          mm.innerHTML = WORLD_ZONES.map((z) => {
            const px = toPct(z.landmarkPos.x);
            const py = 100 - toPct(z.landmarkPos.z);
            return `<div class="minimap-dot" style="left:${px.toFixed(1)}%;top:${py.toFixed(1)}%;background:${z.accent};"></div>`;
          }).join('') + `<div class="minimap-player" id="mm-player"></div>`;
          this.dMinimapPlayer = mm.querySelector('#mm-player');
          this.dMinimapInit = true;
        }
        if (this.dMinimapPlayer) {
          this.dMinimapPlayer.style.left = `${toPct(h.playerX).toFixed(1)}%`;
          this.dMinimapPlayer.style.top = `${(100 - toPct(h.playerZ)).toFixed(1)}%`;
        }
      }
    }

    // Pooled GPU-composited world target markers (ZERO innerHTML thrashing!)
    if (!hidePlayHud) {
      const seen = new Set<string>();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      for (const m of h.markers) {
        if (!m.inFront) continue;
        const id = m.id;
        seen.add(id);
        let entry = this.markerPool.get(id);
        if (!entry) {
          const el = document.createElement('div');
          const box = document.createElement('div');
          box.className = 'marker-box';
          box.innerHTML = '<i class="lc tl"></i><i class="lc tr"></i><i class="lc bl"></i><i class="lc br"></i>';
          const hpWrap = document.createElement('div');
          hpWrap.className = 'marker-hp';
          const hpBar = document.createElement('div');
          hpBar.className = 'marker-hp-fill';
          hpWrap.appendChild(hpBar);
          const labelEl = document.createElement('div');
          labelEl.className = 'marker-label';
          el.append(box, hpWrap, labelEl);
          this.markersEl.appendChild(el);
          entry = { el, labelEl, lastCls: '', lastText: '' };
          this.markerPool.set(id, entry);
        }
        const cls = `marker ${m.type}${m.isLocked ? ' locked' : ''}${m.isLocking ? ' locking' : ''}`;
        if (cls !== entry.lastCls) {
          entry.el.className = cls;
          entry.lastCls = cls;
        }
        const hpFill = entry.el.querySelector('.marker-hp-fill') as HTMLElement | null;
        if (hpFill) hpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, m.hpRatio)).toFixed(2)})`;
        const lockTxt = m.isLocked ? ' · LOCK' : m.isLocking ? ` · ${Math.round(m.lockProgress * 100)}%` : '';
        const text = m.isLocked ? `LOCK · ${m.label} ${m.distance}m` : `${m.label} ${m.distance}m${lockTxt}`;
        if (text !== entry.lastText) {
          entry.labelEl.textContent = text;
          entry.lastText = text;
        }
        entry.el.style.display = 'block';
        entry.el.style.transform = `translate3d(${(m.x * vw).toFixed(1)}px, ${(m.y * vh).toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
      for (const [id, entry] of this.markerPool) {
        if (!seen.has(id)) entry.el.style.display = 'none';
      }
    }
  }

  public updatePerf(p: PerfSnapshot) {
    if (!this.game.showPerf) return;
    this.perfEl.textContent = `${p.preset} | FPS ${p.fps} | AVG ${p.avgFps} | 1%L ${p.onePercentLow} | DC ${p.drawCalls} | ${Math.round(p.triangles / 1000)}k tri | ${p.textureMemoryMB}MB`;
  }

  public onSettings(_s: GameSettings) {}
}
