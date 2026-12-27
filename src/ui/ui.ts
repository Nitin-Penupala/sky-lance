import { CREDITS_LIST, HDRI_ASSET } from '../assets/manifest';
import { GameSettings, HudSnapshot, PerfSnapshot, QualityPresetId } from '../core/types';
import { SkyLanceGame } from '../game/game';
import { STORY_CHAPTERS } from '../game/story';
import { WORLD_ZONES, ZoneId } from '../game/worldZones';

export class UIController {
  private root: HTMLElement;
  private game: SkyLanceGame;
  private modal: 'none' | 'settings' | 'credits' | 'map' | 'chapters' = 'none';
  private loadingEl: HTMLElement;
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

  constructor(root: HTMLElement, game: SkyLanceGame) {
    this.root = root;
    this.game = game;

    this.loadingEl = this.el('div', 'screen-overlay');
    this.titleEl = this.el('div', 'title-screen');
    this.hudEl = this.el('div', 'hud-layer');
    this.markersEl = this.el('div', 'hud-layer');
    this.pauseEl = this.el('div', 'screen-overlay');
    this.endEl = this.el('div', 'screen-overlay');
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
      <div class="title-eyebrow">INITIALIZING FLIGHT SYSTEMS</div>
      <div class="title-logo" style="font-size:56px;">SKY LANCE</div>
      <div id="loading-msg" style="margin-top:16px;font-family:'JetBrains Mono',monospace;font-size:12px;color:#e4b57a;">Loading assets...</div>
    `;

    const params = new URLSearchParams(window.location.search);
    const isNativeAndroid = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    this.mobileMode =
      params.get('mobile') === '1' ||
      isNativeAndroid ||
      window.matchMedia('(pointer: coarse)').matches ||
      window.innerWidth <= 920;
    document.body.classList.toggle('mobile-hud', this.mobileMode);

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
  }

  private el(tag: string, cls: string) {
    const d = document.createElement(tag);
    d.className = cls;
    return d;
  }

  private buildTitle() {
    const resumeCh = this.game.storySave.currentChapter || 1;
    const chDef = STORY_CHAPTERS[resumeCh - 1] ?? STORY_CHAPTERS[0];
    this.titleEl.innerHTML = `
      <div>
        <div class="title-eyebrow">CARRIER STRIKE GROUP · SOLARA ARCHIPELAGO</div>
        <div class="title-logo">SKY LANCE</div>
        <div class="title-sub">A prototype test pilot forced into war across desert canyons, city skylines, radar ridges, and storm fronts.</div>
        <div class="btn-row">
          <button class="btn btn-primary" id="btn-launch">${resumeCh > 1 ? `Resume Ch.${resumeCh}: ${chDef.title}` : 'Launch Campaign'}</button>
          <button class="btn" id="btn-title-chapters">Chapters</button>
          <button class="btn" id="btn-title-settings">Settings</button>
          <button class="btn" id="btn-title-credits">Credits</button>
        </div>
      </div>
      <div class="controls-strip">
        <span><b>W/S</b> Pitch</span>
        <span><b>A/D</b> Roll</span>
        <span><b>Q/Z</b> Yaw</span>
        <span><b>SHIFT/CTRL</b> Throttle / AB</span>
        <span><b>SPACE</b> Cannon</span>
        <span><b>M</b> Missile</span>
        <span><b>F</b> Flares</span>
        <span><b>C</b> Camera</span>
        <span><b>N</b> Map</span>
        <span><b>ESC</b> Pause</span>
      </div>
    `;

    this.titleEl.querySelector('#btn-launch')?.addEventListener('click', () => this.game.startMission());
    this.titleEl.querySelector('#btn-title-chapters')?.addEventListener('click', () => {
      this.modal = 'chapters';
      this.renderPauseModal(true);
    });
    this.titleEl.querySelector('#btn-title-settings')?.addEventListener('click', () => {
      this.modal = 'settings';
      this.renderPauseModal(true);
    });
    this.titleEl.querySelector('#btn-title-credits')?.addEventListener('click', () => {
      this.modal = 'credits';
      this.renderPauseModal(true);
    });
  }

  private buildCreditsRoll() {
    const models = CREDITS_LIST.map((c) => `<div><b>${c.name}</b> — ${c.author} (${c.license})</div>`).join('');
    this.creditsRollEl.innerHTML = `
      <div class="credits-roll">
        <div style="font-family:'JetBrains Mono',monospace;font-size:12px;letter-spacing:0.26em;color:#e4b57a;">END OF SORTIE</div>
        <h2>SKY LANCE</h2>
        <div>Not bad for a test flight.</div>
        <h3>3D MODELS PROVIDED BY SKETCHFAB</h3>
        ${models}
        <h3>ENVIRONMENT HDRI</h3>
        <div><b>${HDRI_ASSET.name}</b> — ${HDRI_ASSET.author} (${HDRI_ASSET.license})</div>
        <h3>AUDIO & MUSIC</h3>
        <div>Procedural adaptive orchestral score & Web Audio synthesizer (custom slot: public/audio/music/score.mp3)</div>
        <h3>ENGINE & PHYSICS</h3>
        <div>Babylon.js (Apache 2.0) · Havok Physics (MIT) · glTF-Transform · Vite</div>
        <div style="margin-top:34px;color:#e4b57a;font-size:14px;">THANK YOU FOR FLYING</div>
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
          <div class="weapon-box"><div class="tele-label">CAN</div><div class="weapon-val" id="hud-ammo">600</div></div>
          <div class="weapon-box"><div class="tele-label">MSL</div><div class="weapon-val" id="hud-msl">8</div></div>
          <div class="weapon-box"><div class="tele-label">FLR</div><div class="weapon-val" id="hud-flr">16</div></div>
        </div>
      </div>
    `;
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
    this.modal = 'map';
    this.game.setPhase('paused');
    this.renderPauseModal(false);
  }

  private buildPhotoBar() {
    this.photoEl.innerHTML = `
      <span style="color:#e4b57a;font-weight:600;">PHOTO · WASD/QE + DRAG</span>
      <label>FOV <input type="range" id="pm-fov" min="24" max="75" value="42" /></label>
      <label>DOF <input type="checkbox" id="pm-dof" /></label>
      <label>FOCUS <input type="range" id="pm-focus" min="10" max="180" value="32" /></label>
      <label>EXP <input type="range" id="pm-exp" min="0.55" max="1.65" step="0.05" value="1.0" /></label>
      <button class="icon-btn" id="pm-hide">HIDE HUD</button>
      <button class="icon-btn" id="pm-exit" style="border-color:#e4b57a;color:#e4b57a;">EXIT</button>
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
      <!-- Top-left Pause & Settings square rounded buttons -->
      <div class="m-top-left">
        <button class="m-icon-square" id="m-btn-pause" aria-label="Pause">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
        </button>
        <button class="m-icon-square" id="m-btn-settings" aria-label="Settings">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 00.12-.64l-1.92-3.32a.5.5 0 00-.6-.22l-2.39.96a7.03 7.03 0 00-1.62-.94l-.36-2.54a.5.5 0 00-.49-.42h-3.84a.5.5 0 00-.49.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 00-.6.22L2.71 8.84a.5.5 0 00.12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 00-.12.64l1.92 3.32c.14.24.43.34.68.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.25.12.54.02.68-.22l1.92-3.32a.5.5 0 00-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1115.5 12 3.5 3.5 0 0112 15.5z"/></svg>
        </button>
      </div>

      <!-- Top-center Commander radio portrait banner -->
      <div class="m-radio-banner">
        <div class="m-radio-portrait">
          <svg width="38" height="38" viewBox="0 0 64 64">
            <path d="M12 22 L32 10 L52 22 L46 28 L18 28 Z" fill="#1b2028" stroke="#64748b" stroke-width="1.5"/>
            <ellipse cx="32" cy="34" rx="10" ry="12" fill="#0d1117"/>
            <path d="M10 60 C12 46 22 44 32 44 C42 44 52 46 54 60 Z" fill="#1f2937"/>
            <path d="M26 44 L32 56 L38 44 Z" fill="#94a3b8"/>
          </svg>
        </div>
        <div class="m-radio-msg" id="m-radio-msg">Go to the target place.</div>
      </div>

      <!-- Top-right circular sweeping radar minimap -->
      <div class="m-radar" id="m-radar" title="Open Map">
        <div class="m-radar-grid"></div>
        <div class="m-radar-sweep"></div>
        <div id="m-radar-blips"></div>
        <div class="m-radar-jet">▲</div>
      </div>

      <!-- Curved telemetry horizon arcs & green center reticle -->
      <svg class="m-arc-svg" viewBox="0 0 1000 500" preserveAspectRatio="none">
        <path d="M 210 90 A 320 320 0 0 0 210 410" fill="none" stroke="rgba(165,245,220,0.42)" stroke-width="1.8"/>
        <path d="M 790 90 A 320 320 0 0 1 790 410" fill="none" stroke="rgba(165,245,220,0.42)" stroke-width="1.8"/>
      </svg>
      <div class="m-pill-spd" id="m-spd">540kph</div>
      <div class="m-pill-alt" id="m-alt">120m</div>
      <svg class="m-reticle-green" viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="10" fill="none" stroke="#4ade80" stroke-width="2.2"/>
        <line x1="16" y1="2" x2="16" y2="8" stroke="#4ade80" stroke-width="2.2"/>
        <line x1="16" y1="24" x2="16" y2="30" stroke="#4ade80" stroke-width="2.2"/>
        <line x1="2" y1="16" x2="8" y2="16" stroke="#4ade80" stroke-width="2.2"/>
        <line x1="24" y1="16" x2="30" y2="16" stroke="#4ade80" stroke-width="2.2"/>
      </svg>

      <!-- Bottom-left circular 4-way directional flight pad -->
      <div class="m-dpad" id="t-stick">
        <div class="m-dpad-inner"></div>
        <span class="m-dpad-arrow up">▲</span>
        <span class="m-dpad-arrow dn">▼</span>
        <span class="m-dpad-arrow lt">◄</span>
        <span class="m-dpad-arrow rt">►</span>
        <div class="m-dpad-knob" id="t-knob"></div>
      </div>

      <!-- Bottom-center crimson Airframe Health Bar -->
      <div class="m-hp-wrap">
        <div class="m-hp-fill" id="m-hp-fill" style="width:100%;"></div>
        <div class="m-hp-txt" id="m-hp-txt">100%</div>
      </div>

      <!-- Bottom-right-center vertical Throttle Up/Down chevron buttons -->
      <div class="m-throttle-col">
        <button class="m-chev-btn" id="m-thr-up" aria-label="Throttle Up">▲</button>
        <button class="m-chev-btn" id="m-thr-dn" aria-label="Throttle Down">▼</button>
      </div>

      <!-- Flare pill & angled weapon cards (Missile top / Cannon bottom) -->
      <button class="m-flare-pill" id="t-flr">FLR <span id="m-flr-cnt">16</span></button>
      <div class="m-weapons">
        <button class="m-wcard" id="t-msl" aria-label="Fire Missile">
          <div class="m-wcard-fill" id="m-msl-fill" style="height:100%;"></div>
          <span class="m-wcard-count" id="m-msl-cnt">8</span>
          <svg class="m-wcard-icon" width="52" height="22" viewBox="0 0 64 24">
            <path d="M6 12 L18 7 L48 7 L58 12 L48 17 L18 17 Z" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.5"/>
            <polygon points="10,7 4,2 18,7" fill="#475569"/>
            <polygon points="10,17 4,22 18,17" fill="#475569"/>
            <polygon points="48,7 58,12 48,17" fill="#f59e0b"/>
          </svg>
        </button>
        <button class="m-wcard" id="t-fire" aria-label="Fire Cannon">
          <div class="m-wcard-fill" id="m-ammo-fill" style="height:100%;"></div>
          <span class="m-wcard-count" id="m-ammo-cnt">600</span>
          <svg class="m-wcard-icon" width="48" height="26" viewBox="0 0 64 32">
            <rect x="6" y="4" width="38" height="4" rx="1" fill="#e2e8f0"/>
            <rect x="6" y="11" width="38" height="4" rx="1" fill="#e2e8f0"/>
            <rect x="6" y="18" width="38" height="4" rx="1" fill="#e2e8f0"/>
            <rect x="6" y="25" width="38" height="4" rx="1" fill="#e2e8f0"/>
            <polygon points="44,4 58,6 44,8" fill="#fbbf24"/>
            <polygon points="44,11 58,13 44,15" fill="#fbbf24"/>
            <polygon points="44,18 58,20 44,22" fill="#fbbf24"/>
            <polygon points="44,25 58,27 44,29" fill="#fbbf24"/>
          </svg>
        </button>
      </div>
    `;

    // Wire 4-way flight pad joystick
    const stick = this.touchEl.querySelector('#t-stick') as HTMLElement;
    const knob = this.touchEl.querySelector('#t-knob') as HTMLElement;
    let activeId: number | null = null;
    const updateStick = (clientX: number, clientY: number) => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.42;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.game.input.setTouchStick(dx / maxR, dy / maxR);
    };
    stick.addEventListener('pointerdown', (e) => { activeId = e.pointerId; stick.setPointerCapture(e.pointerId); updateStick(e.clientX, e.clientY); });
    stick.addEventListener('pointermove', (e) => { if (activeId === e.pointerId) updateStick(e.clientX, e.clientY); });
    const resetStick = () => { activeId = null; knob.style.transform = 'translate(-50%,-50%)'; this.game.input.setTouchStick(0, 0); };
    stick.addEventListener('pointerup', resetStick);
    stick.addEventListener('pointercancel', resetStick);

    const bindHold = (id: string, fn: (on: boolean) => void) => {
      const b = this.touchEl.querySelector(id);
      b?.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(true); });
      b?.addEventListener('pointerup', () => fn(false));
      b?.addEventListener('pointercancel', () => fn(false));
      b?.addEventListener('pointerleave', () => fn(false));
    };

    // Hold cannon card to fire continuously; hold throttle chevrons to accelerate/afterburner or brake
    bindHold('#t-fire', (on) => this.game.input.setTouchFire(on));
    bindHold('#m-thr-up', (on) => {
      this.game.input.setTouchThrottle(on ? 1 : 0);
      this.game.input.setTouchAfterburner(on);
    });
    bindHold('#m-thr-dn', (on) => {
      this.game.input.setTouchThrottle(on ? -1 : 0);
    });

    this.touchEl.querySelector('#t-msl')?.addEventListener('click', () => this.game.input.triggerMissile());
    this.touchEl.querySelector('#t-flr')?.addEventListener('click', () => this.game.input.triggerFlare());
    this.touchEl.querySelector('#m-btn-pause')?.addEventListener('click', () => this.game.togglePause());
    this.touchEl.querySelector('#m-btn-settings')?.addEventListener('click', () => {
      this.modal = 'settings';
      this.game.setPhase('paused');
      this.renderPauseModal(false);
    });
    this.touchEl.querySelector('#m-radar')?.addEventListener('click', () => this.openMap());
  }

  public setLoadingText(text: string) {
    const el = this.loadingEl.querySelector('#loading-msg');
    if (el) el.textContent = text;
  }

  public setPhase(phase: HudSnapshot['phase']) {
    this.loadingEl.style.display = phase === 'loading' ? 'flex' : 'none';
    this.titleEl.style.display = phase === 'title' ? 'flex' : 'none';
    this.hudEl.style.display = phase === 'playing' ? 'block' : 'none';
    this.markersEl.style.display = phase === 'playing' ? 'block' : 'none';
    this.touchEl.classList.toggle('active', phase === 'playing' && this.mobileMode);
    this.endEl.style.display = phase === 'victory' || phase === 'defeat' ? 'flex' : 'none';

    if (phase === 'paused') {
      this.modal = 'none';
      this.renderPauseModal(false);
    } else if (phase !== 'title') {
      this.pauseEl.style.display = 'none';
    }

    if (phase === 'victory' || phase === 'defeat') {
      const reason = this.game.defeatReason || 'AIRCRAFT LOST';
      this.endEl.innerHTML = `
        <div class="panel-card" style="text-align:center;">
          <div class="title-eyebrow">${phase === 'victory' ? 'AIRSPACE SECURED' : reason}</div>
          <div class="panel-title">${phase === 'victory' ? 'MISSION COMPLETE' : 'AIRCRAFT DESTROYED'}</div>
          <div class="btn-row" style="justify-content:center;">
            <button class="btn btn-primary" id="btn-retry">${phase === 'victory' ? 'Fly Again' : 'Retry Chapter'}</button>
            <button class="btn" id="btn-menu">Main Menu</button>
          </div>
        </div>
      `;
      this.endEl.querySelector('#btn-retry')?.addEventListener('click', () => this.game.startMission());
      this.endEl.querySelector('#btn-menu')?.addEventListener('click', () => this.game.setPhase('title'));
    }
  }

  private renderPauseModal(fromTitle: boolean) {
    this.pauseEl.style.display = 'flex';
    const s = this.game.settings;

    if (this.modal === 'chapters') {
      const save = this.game.storySave;
      const cards = STORY_CHAPTERS.map((ch) => {
        const unlocked = ch.id <= save.unlockedChapter;
        const done = save.completedChapters.includes(ch.id);
        return `
          <div class="zone-card" style="border-color:${done ? '#6ee7b7' : unlocked ? '#e4b57a' : 'rgba(255,255,255,0.14)'}">
            <div style="color:${done ? '#6ee7b7' : '#e4b57a'};font-weight:600;letter-spacing:0.1em;">CH.${ch.id} · ${ch.title.toUpperCase()}</div>
            <div style="font-size:12px;opacity:0.8;">${ch.objectiveText}</div>
            <button class="btn ${unlocked ? 'btn-primary' : ''}" data-ch="${ch.id}">${done ? 'Replay' : unlocked ? 'Play Chapter' : 'Preview'}</button>
          </div>
        `;
      }).join('');
      this.pauseEl.innerHTML = `
        <div class="panel-card" style="width:min(720px,94vw);">
          <div class="panel-title">Chapter Select</div>
          <div class="map-grid">${cards}</div>
          <div class="btn-row"><button class="btn" id="btn-back">Back</button></div>
        </div>
      `;
      this.pauseEl.querySelectorAll('[data-ch]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = parseInt(b.getAttribute('data-ch') || '1', 10);
          this.modal = 'none';
          this.pauseEl.style.display = 'none';
          this.game.startChapter(id, true);
        });
      });
      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', () => {
        if (fromTitle) this.pauseEl.style.display = 'none';
        else { this.modal = 'none'; this.renderPauseModal(false); }
      });
      return;
    }

    if (this.modal === 'map') {
      const disc = this.game.worldProgress.discoveredZones;
      const cards = WORLD_ZONES.map((z) => {
        const found = disc.includes(z.id);
        return `
          <div class="zone-card" style="border-color:${found ? z.accent : 'rgba(255,255,255,0.12)'}">
            <div style="color:${z.accent};font-weight:600;letter-spacing:0.1em;">${z.shortName}</div>
            <div style="font-size:12px;opacity:0.78;">${z.landmarkName}</div>
            <button class="btn ${found ? 'btn-primary' : ''}" data-travel="${z.id}">${found ? 'Fast Travel' : 'Chart / Travel'}</button>
          </div>
        `;
      }).join('');
      this.pauseEl.innerHTML = `
        <div class="panel-card" style="width:min(700px,94vw);">
          <div class="panel-title">Solara Airspace Map</div>
          <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:#e4b57a;">
            DISCOVERED ${disc.length}/${WORLD_ZONES.length} ZONES · CACHES ${this.game.worldProgress.collectedPois.length}/3
          </div>
          <div class="map-grid">${cards}</div>
          <div class="btn-row"><button class="btn" id="btn-back">Resume</button></div>
        </div>
      `;
      this.pauseEl.querySelectorAll('[data-travel]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-travel') as ZoneId;
          this.modal = 'none';
          this.pauseEl.style.display = 'none';
          this.game.fastTravelToZone(id);
        });
      });
      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', () => {
        this.modal = 'none';
        this.game.togglePause();
      });
      return;
    }

    if (this.modal === 'credits') {
      const items = CREDITS_LIST.map(
        (c) => `
          <div class="credit-item">
            <b>${c.name}</b> by ${c.author} — ${c.license}<br/>
            <a href="${c.sketchfabUrl}" target="_blank" rel="noreferrer">${c.sketchfabUrl}</a>
          </div>`
      ).join('');
      this.pauseEl.innerHTML = `
        <div class="panel-card">
          <div class="panel-title">Credits</div>
          <div style="color:#e4b57a;font-size:15px;margin-bottom:10px;">3D models provided by Sketchfab</div>
          ${items}
          <div class="credit-item">
            <b>${HDRI_ASSET.name} HDRI</b> by ${HDRI_ASSET.author} — ${HDRI_ASSET.license}<br/>
            <a href="${HDRI_ASSET.url}" target="_blank" rel="noreferrer">${HDRI_ASSET.url}</a>
          </div>
          <div class="btn-row"><button class="btn btn-primary" id="btn-back">Back</button></div>
        </div>
      `;
      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', () => {
        if (fromTitle) {
          this.pauseEl.style.display = 'none';
        } else {
          this.modal = 'none';
          this.renderPauseModal(false);
        }
      });
      return;
    }

    if (this.modal === 'settings') {
      const presets: QualityPresetId[] = ['Low', 'Medium', 'High', 'Ultra'];
      this.pauseEl.innerHTML = `
        <div class="panel-card">
          <div class="panel-title">Settings</div>
          <div class="setting-row">
            <span>Quality Preset</span>
            <div class="preset-pills">
              ${presets.map((p) => `<button class="preset-pill ${s.quality === p ? 'active' : ''}" data-preset="${p}">${p}</button>`).join('')}
            </div>
          </div>
          <div class="setting-row">
            <span>Master Volume</span>
            <input type="range" id="rng-master" min="0" max="1" step="0.05" value="${s.masterVolume}" />
          </div>
          <div class="setting-row">
            <span>Music Volume</span>
            <input type="range" id="rng-music" min="0" max="1" step="0.05" value="${s.musicVolume}" />
          </div>
          <div class="setting-row">
            <span>Invert Pitch</span>
            <input type="checkbox" id="chk-inv" ${s.invertPitch ? 'checked' : ''} />
          </div>
          <div class="setting-row">
            <span>Control Sensitivity</span>
            <input type="range" id="rng-sens" min="0.5" max="1.6" step="0.1" value="${s.sensitivity}" />
          </div>
          <div class="setting-row">
            <span>Touch Pad HUD</span>
            <input type="checkbox" id="chk-mobile" ${this.mobileMode ? 'checked' : ''} />
          </div>
          <div class="btn-row"><button class="btn btn-primary" id="btn-back">Done</button></div>
        </div>
      `;
      this.pauseEl.querySelectorAll('[data-preset]').forEach((b) => {
        b.addEventListener('click', () => {
          const p = b.getAttribute('data-preset') as QualityPresetId;
          this.game.setQuality(p);
          this.renderPauseModal(fromTitle);
        });
      });
      this.pauseEl.querySelector('#rng-master')?.addEventListener('input', (e) => {
        this.game.updateSettings({ masterVolume: parseFloat((e.target as HTMLInputElement).value) });
      });
      this.pauseEl.querySelector('#rng-music')?.addEventListener('input', (e) => {
        this.game.updateSettings({ musicVolume: parseFloat((e.target as HTMLInputElement).value) });
      });
      this.pauseEl.querySelector('#chk-inv')?.addEventListener('change', (e) => {
        this.game.updateSettings({ invertPitch: (e.target as HTMLInputElement).checked });
      });
      this.pauseEl.querySelector('#rng-sens')?.addEventListener('input', (e) => {
        this.game.updateSettings({ sensitivity: parseFloat((e.target as HTMLInputElement).value) });
      });
      this.pauseEl.querySelector('#chk-mobile')?.addEventListener('change', (e) => {
        this.mobileMode = (e.target as HTMLInputElement).checked;
        document.body.classList.toggle('mobile-hud', this.mobileMode);
        this.touchEl.classList.toggle('active', this.game.phase === 'playing' && this.mobileMode);
      });
      this.pauseEl.querySelector('#btn-back')?.addEventListener('click', () => {
        if (fromTitle) this.pauseEl.style.display = 'none';
        else { this.modal = 'none'; this.renderPauseModal(false); }
      });
      return;
    }

    this.pauseEl.innerHTML = `
      <div class="panel-card" style="text-align:center;">
        <div class="panel-title">Paused</div>
        <div class="btn-row" style="justify-content:center;flex-direction:column;">
          <button class="btn btn-primary" id="btn-resume">Resume</button>
          <button class="btn" id="btn-open-ch">Chapter Select</button>
          <button class="btn" id="btn-open-map">World Map / Fast Travel</button>
          <button class="btn" id="btn-settings">Settings</button>
          <button class="btn" id="btn-credits">Credits</button>
          <button class="btn" id="btn-restart">Restart Chapter</button>
        </div>
      </div>
    `;
    this.pauseEl.querySelector('#btn-resume')?.addEventListener('click', () => this.game.togglePause());
    this.pauseEl.querySelector('#btn-open-ch')?.addEventListener('click', () => { this.modal = 'chapters'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-open-map')?.addEventListener('click', () => { this.modal = 'map'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-settings')?.addEventListener('click', () => { this.modal = 'settings'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-credits')?.addEventListener('click', () => { this.modal = 'credits'; this.renderPauseModal(false); });
    this.pauseEl.querySelector('#btn-restart')?.addEventListener('click', () => this.game.startMission());
  }

  public updateHud(h: HudSnapshot) {
    if (h.phase !== 'playing') {
      this.photoEl.style.display = 'none';
      this.gVigEl.style.opacity = '0';
      return;
    }

    // Cutscene letterboxing, radio subtitles, and rolling ending credits
    this.letterTopEl.classList.toggle('active', h.cutsceneActive);
    this.letterBotEl.classList.toggle('active', h.cutsceneActive);
    this.creditsRollEl.classList.toggle('active', h.endingCredits);

    if (h.subtitleText) {
      this.subtitleEl.classList.add('active');
      this.subtitleEl.innerHTML = `
        <div class="subtitle-speaker">${h.subtitleSpeaker}</div>
        <div class="subtitle-text">${h.subtitleText}</div>
        ${h.cutsceneActive && !h.endingCredits ? '<button class="skip-pill" id="btn-skip-cut">SKIP [SPACE]</button>' : ''}
      `;
      this.subtitleEl.querySelector('#btn-skip-cut')?.addEventListener('click', () => this.game.skipCutscene());
    } else {
      this.subtitleEl.classList.remove('active');
    }

    // Photo mode / cutscene HUD visibility
    const hidePlayHud = h.photoMode || h.cutsceneActive;
    this.photoEl.style.display = h.photoMode ? 'flex' : 'none';
    this.hudEl.style.display = hidePlayHud ? 'none' : 'block';
    this.markersEl.style.display = hidePlayHud ? 'none' : 'block';
    this.touchEl.classList.toggle('active', !hidePlayHud && this.mobileMode);

    // Sync mobile touch HUD values (matching uploaded layout: kph, m, crimson HP bar, weapon fill bars, sweeping radar)
    if (this.mobileMode) {
      const mSet = (id: string, txt: string) => { const e = this.touchEl.querySelector(id); if (e) e.textContent = txt; };
      mSet('#m-spd', `${Math.round(h.speedMs * 3.6)}kph`);
      mSet('#m-alt', `${h.altitudeM}m`);
      mSet('#m-hp-txt', `${h.hp}%`);
      mSet('#m-msl-cnt', String(h.missiles));
      mSet('#m-ammo-cnt', String(h.ammo));
      mSet('#m-flr-cnt', String(h.flares));
      mSet('#m-radio-msg', h.subtitleText || h.chapterObjective || 'Go to the target place.');
      const mHp = this.touchEl.querySelector('#m-hp-fill') as HTMLElement | null;
      if (mHp) mHp.style.width = `${(h.hp / h.maxHp) * 100}%`;
      const mMsl = this.touchEl.querySelector('#m-msl-fill') as HTMLElement | null;
      if (mMsl) mMsl.style.height = `${(h.missiles / h.maxMissiles) * 100}%`;
      const mAmmo = this.touchEl.querySelector('#m-ammo-fill') as HTMLElement | null;
      if (mAmmo) mAmmo.style.height = `${(h.ammo / h.maxAmmo) * 100}%`;
      const blips = this.touchEl.querySelector('#m-radar-blips');
      if (blips) {
        const toR = (v: number) => Math.max(8, Math.min(92, ((v + 4200) / 8400) * 100));
        blips.innerHTML = WORLD_ZONES.map((z) => {
          const rx = toR(z.landmarkPos.x);
          const ry = 100 - toR(z.landmarkPos.z);
          return `<div class="m-radar-blip" style="left:${rx.toFixed(1)}%;top:${ry.toFixed(1)}%;background:${z.accent};"></div>`;
        }).join('');
      }
    }
    if (h.photoMode && h.photoHideHud) {
      this.photoEl.style.opacity = '0.28';
    } else {
      this.photoEl.style.opacity = '1';
    }

    // Minimal HUD fades softly when cruising calmly
    this.hudEl.classList.toggle('calm', h.hudCalm);
    this.gVigEl.style.opacity = String(h.gVignette.toFixed(2));
    this.hudEl.querySelector('#hud-slowmo')?.classList.toggle('active', h.nearMissActive);

    const set = (id: string, txt: string) => {
      const e = this.hudEl.querySelector(id);
      if (e) e.textContent = txt;
    };
    set('#hud-mission', `CH.${h.chapterId} ${h.chapterTitle.toUpperCase()} · ${h.missionStage}`);
    set('#hud-hdg', `HDG ${String(h.headingDeg).padStart(3, '0')}`);

    // Update corner minimap dots (5 zones + player position)
    const mm = this.hudEl.querySelector('#hud-minimap') as HTMLElement | null;
    if (mm) {
      const toPct = (v: number) => Math.max(4, Math.min(96, ((v + 4200) / 8400) * 100));
      const zoneDots = WORLD_ZONES.map((z) => {
        const px = toPct(z.landmarkPos.x);
        const py = 100 - toPct(z.landmarkPos.z);
        return `<div class="minimap-dot" style="left:${px.toFixed(1)}%;top:${py.toFixed(1)}%;background:${z.accent};opacity:${h.discoveredZones.includes(z.id) ? 0.95 : 0.4};"></div>`;
      }).join('');
      const plX = toPct(h.playerX);
      const plY = 100 - toPct(h.playerZ);
      mm.innerHTML = `${zoneDots}<div class="minimap-player" style="left:${plX.toFixed(1)}%;top:${plY.toFixed(1)}%;"></div>`;
    }
    set('#btn-cam', `CAM: ${h.cameraMode.toUpperCase()}`);
    set('#hud-spd', String(h.speedKnots));
    set('#hud-ab', h.afterburner ? 'A/B MAX' : `${Math.round(h.throttle * 100)}%`);
    set('#hud-alt', String(h.altitudeM));
    set('#hud-g', `${h.gForce.toFixed(1)} G`);
    set('#hud-hp-txt', `${h.hp}%`);
    set('#hud-ammo', String(h.ammo));
    set('#hud-msl', String(h.missiles));
    set('#hud-flr', String(h.flares));
    set('#hud-killfeed', h.killFeed);

    const thr = this.hudEl.querySelector('#hud-thr-fill') as HTMLElement | null;
    if (thr) thr.style.height = `${Math.min(100, (h.throttle / 1.32) * 100)}%`;

    const hpFill = this.hudEl.querySelector('#hud-hp-fill') as HTMLElement | null;
    if (hpFill) {
      hpFill.style.width = `${(h.hp / h.maxHp) * 100}%`;
      hpFill.classList.toggle('low', h.hp < 35);
    }

    const stall = this.hudEl.querySelector('#hud-stall') as HTMLElement | null;
    if (stall) stall.style.display = h.stalling ? 'block' : 'none';
    const rep = this.hudEl.querySelector('#hud-repair') as HTMLElement | null;
    if (rep) rep.style.display = h.repairing ? 'inline' : 'none';
    const warn = this.hudEl.querySelector('#hud-warn') as HTMLElement | null;
    if (warn) warn.style.display = h.missileWarning ? 'block' : 'none';

    // Render world-projected target & waypoint markers
    this.markersEl.innerHTML = h.markers
      .filter((m) => m.inFront)
      .map((m) => {
        const cls = `marker ${m.type} ${m.isLocked ? 'locked' : ''}`;
        const lockTxt = m.isLocked ? ' · LOCK' : m.isLocking ? ` · ${Math.round(m.lockProgress * 100)}%` : '';
        return `
          <div class="${cls}" style="left:${(m.x * 100).toFixed(2)}%;top:${(m.y * 100).toFixed(2)}%;">
            <div class="marker-box"></div>
            <div class="marker-label">${m.label} ${m.distance}m${lockTxt}</div>
          </div>
        `;
      })
      .join('');
  }

  public updatePerf(p: PerfSnapshot) {
    if (!this.game.showPerf) return;
    this.perfEl.innerHTML = `
      <span><b>${p.preset}</b></span>
      <span>FPS ${p.fps}</span>
      <span>AVG ${p.avgFps}</span>
      <span>1%L ${p.onePercentLow}</span>
      <span>DC ${p.drawCalls}</span>
      <span>TRI ${Math.round(p.triangles / 1000)}k</span>
      <span>TEX ${p.textureMemoryMB}MB</span>
    `;
  }

  public onSettings(_s: GameSettings) {}
}
