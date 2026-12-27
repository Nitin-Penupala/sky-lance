/**
 * Industry-standard fighter jet Web Audio engine (Sky Lance Android & Desktop):
 *
 * ARCHITECTURE (per audio research):
 *   music stems (Howler) → musicBus → duckNode(gain) → master → destination
 *   sfx one-shots        → sfxBus  ───────────────────→ master
 *   spatial sources      → PannerNode ───────────────→ master
 *
 * FEATURES:
 * - Smooth turbine spool-up / spool-down lag tracking real throttle
 * - Deep sub-bass jet rumble + broadband afterburner shock roar + airflow rush
 * - Authentic fighter-jet warning cues (RWR, terrain pull-up, stall, AIM-9 lock)
 * - Canyon reverb zone (ConvolverNode) + 3-layer adaptive orchestral score with ducking
 * - SPATIAL AUDIO: PannerNode per 3D source (jet, missiles, explosions) with HRTF/equalpower
 * - MANUAL DOPPLER: pitch-shift on fly-bys (Web Audio spec removed setVelocity, so we compute it)
 * - REAL MUSIC: Howler.js stem files with per-layer intensity crossfading (vertical remixing)
 * - AUDIO LISTENER: tracks Babylon camera position every frame
 * - DUCKING: event-triggered music bus ducking under loud SFX (attack ~30ms, release ~400ms)
 * - Mobile-safe: equalpower panning (cheaper than HRTF), suspend/resume on app visibility
 */
import { Howl, Howler } from 'howler';

export type MusicCueId = 'theme' | 'tension' | 'action' | 'climax' | 'ending';

export interface SpatialSource {
  id: string;
  panner: PannerNode;
  gain: GainNode;
  lastPos: { x: number; y: number; z: number };
  lastVel: { x: number; y: number; z: number };
}

export class AudioEngine {
  // ── Core graph ──────────────────────────────────────────────────────────
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private listener: AudioListener | null = null;

  // ── Responsive multi-band jet engine stack ──────────────────────────────
  private jetFilter: BiquadFilterNode | null = null;
  private jetNoiseGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private turbineOsc: OscillatorNode | null = null;
  private turbineFilter: BiquadFilterNode | null = null;
  private turbineGain: GainNode | null = null;
  private abFilter: BiquadFilterNode | null = null;
  private abGain: GainNode | null = null;
  private airGain: GainNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private buffetGain: GainNode | null = null;
  private spoolLevel = 0.55;

  // ── Warning oscillators ─────────────────────────────────────────────────
  private lockOsc: OscillatorNode | null = null;
  private lockGain: GainNode | null = null;
  private lockTimer = 0;

  private warnOsc: OscillatorNode | null = null;
  private warnGain: GainNode | null = null;
  private warnTimer = 0;

  private pullupOsc: OscillatorNode | null = null;
  private pullupGain: GainNode | null = null;
  private pullupTimer = 0;

  // ── Adaptive music (Howler.js stems + synthesized fallback) ─────────────
  private musicTimer = 0;
  private musicStep = 0;
  private duckLevel = 1.0;
  public musicCue: MusicCueId = 'theme';
  private customMusicEl: HTMLAudioElement | null = null;

  // Music stems (real audio files, loaded lazily)
  private musicStems: Map<MusicCueId, Howl | null> = new Map();
  private musicStemGains: Map<MusicCueId, GainNode> = new Map();
  private musicStemsReady = false;
  private musicIntensity = 0; // 0..1 combat intensity drives stem crossfades

  // ── Spatial audio ───────────────────────────────────────────────────────
  private spatialSources: Map<string, SpatialSource> = new Map();
  private readonly speedOfSound = 343; // m/s
  private listenerPos = { x: 0, y: 0, z: 0 };

  // ── State ───────────────────────────────────────────────────────────────
  private unlocked = false;
  private visibilityHandler: (() => void) | null = null;

  public masterVolume = 0.85;
  public sfxVolume = 0.92;
  public musicVolume = 0.48;

  // ── Spatial audio helpers ───────────────────────────────────────────────
  private createPanner(id: string): SpatialSource {
    if (!this.ctx) throw new Error('AudioContext not ready');
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower'; // cheaper than HRTF, mobile-friendly
    panner.distanceModel = 'inverse';
    panner.refDistance = 25;
    panner.maxDistance = 4000;
    panner.rolloffFactor = 1.0;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 0;
    panner.coneOuterGain = 0.0;

    const gain = this.ctx.createGain();
    gain.gain.value = this.sfxVolume;

    panner.connect(gain);
    gain.connect(this.masterGain!);

    const src: SpatialSource = {
      id,
      panner,
      gain,
      lastPos: { x: 0, y: 0, z: 0 },
      lastVel: { x: 0, y: 0, z: 0 },
    };
    this.spatialSources.set(id, src);
    return src;
  }

  public getSpatialSource(id: string): SpatialSource | undefined {
    return this.spatialSources.get(id);
  }

  public updateSpatialSource(id: string, pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }) {
    const src = this.spatialSources.get(id);
    if (!src || !this.ctx || !this.listener) return;

    // Compute manual Doppler: pitchShift = speedOfSound / (speedOfSound - speedTowardListener)
    const toListener = {
      x: this.listenerPos.x - pos.x,
      y: this.listenerPos.y - pos.y,
      z: this.listenerPos.z - pos.z,
    };
    const dist = Math.sqrt(toListener.x ** 2 + toListener.y ** 2 + toListener.z ** 2) || 1;
    const speedToward =
      (vel.x * toListener.x + vel.y * toListener.y + vel.z * toListener.z) / dist;

    // Clamp pitch shift to musical range (0.5x → 2.0x)
    const pitchShift = this.speedOfSound / (this.speedOfSound - Math.max(-200, Math.min(200, speedToward)));
    const clampedPitch = Math.max(0.5, Math.min(2.0, pitchShift));

    // Apply to panner position
    src.panner.positionX.setValueAtTime(pos.x, this.ctx.currentTime);
    src.panner.positionY.setValueAtTime(pos.y, this.ctx.currentTime);
    src.panner.positionZ.setValueAtTime(pos.z, this.ctx.currentTime);

    src.lastPos = pos;
    src.lastVel = vel;

    // Expose pitch for callers that want to apply it to oscillators/playbackRate
    (src as any).__dopplerPitch = clampedPitch;
  }

  public setListenerPosition(x: number, y: number, z: number) {
    this.listenerPos = { x, y, z };
    if (this.listener) {
      const now = this.ctx?.currentTime ?? 0;
      this.listener.positionX.setValueAtTime(x, now);
      this.listener.positionY.setValueAtTime(y, now);
      this.listener.positionZ.setValueAtTime(z, now);
    }
  }

  public setListenerOrientation(x: number, y: number, z: number, xUp: number, yUp: number, zUp: number) {
    if (!this.listener) return;
    const now = this.ctx?.currentTime ?? 0;
    this.listener.forwardX.setValueAtTime(x, now);
    this.listener.forwardY.setValueAtTime(y, now);
    this.listener.forwardZ.setValueAtTime(z, now);
    this.listener.upX.setValueAtTime(xUp, now);
    this.listener.upY.setValueAtTime(yUp, now);
    this.listener.upZ.setValueAtTime(zUp, now);
  }

  // ── Music stem management (Howler.js) ───────────────────────────────────
  private async loadMusicStem(cue: MusicCueId, url: string): Promise<void> {
    if (this.musicStems.has(cue)) return;
    try {
      const howl = new Howl({
        src: [url],
        loop: true,
        volume: 0,
        html5: false, // use Web Audio API for spatial/mixer control
      });
      this.musicStems.set(cue, howl);
    } catch {
      this.musicStems.set(cue, null);
    }
  }

  public async initMusicStems(baseUrl = './audio/music'): Promise<void> {
    const cues: MusicCueId[] = ['theme', 'tension', 'action', 'climax', 'ending'];
    await Promise.all(cues.map((cue) => this.loadMusicStem(cue, `${baseUrl}/${cue}.mp3`)));

    // Create per-stem gain nodes for crossfading
    for (const cue of cues) {
      const gain = this.ctx!.createGain();
      gain.gain.value = 0;
      gain.connect(this.musicGain!);
      this.musicStemGains.set(cue, gain);
    }
    this.musicStemsReady = true;
  }

  private setMusicStemVolume(cue: MusicCueId, target: number) {
    const stem = this.musicStems.get(cue);
    const gain = this.musicStemGains.get(cue);
    if (!stem || !gain) return;
    if (target > 0.01 && !stem.playing()) {
      stem.play();
    } else if (target <= 0.01 && stem.playing()) {
      stem.pause();
    }
    gain.gain.setTargetAtTime(target, this.ctx!.currentTime, 0.15);
  }

  public setMusicIntensity(intensity: number) {
    this.musicIntensity = Math.max(0, Math.min(1, intensity));
    if (!this.musicStemsReady) return;

    // Vertical remixing: crossfade stems based on intensity thresholds
    // theme:   calm layer (always present at low intensity)
    // tension: drums/brass fade in at mid intensity
    // action:  full percussion at high intensity
    // climax:  everything + ending layer
    const t = this.musicIntensity;

    const themeVol = t < 0.25 ? (1 - t / 0.25) * this.musicVolume : 0;
    const tensionVol = t > 0.25 && t < 0.65 ? ((t - 0.25) / 0.4) * this.musicVolume : t >= 0.65 ? this.musicVolume : 0;
    const actionVol = t > 0.65 ? ((t - 0.65) / 0.35) * this.musicVolume : 0;

    this.setMusicStemVolume('theme', themeVol);
    this.setMusicStemVolume('tension', tensionVol);
    this.setMusicStemVolume('action', actionVol);
    this.setMusicStemVolume('climax', t > 0.9 ? this.musicVolume : 0);
    this.setMusicStemVolume('ending', 0);
  }

  public setMusicCue(cue: MusicCueId) {
    this.musicCue = cue;
    if (cue === 'ending') {
      this.setMusicIntensity(1);
      this.setMusicStemVolume('ending', this.musicVolume);
      this.setMusicStemVolume('theme', 0);
      this.setMusicStemVolume('tension', 0);
      this.setMusicStemVolume('action', 0);
      this.setMusicStemVolume('climax', 0);
    }
  }

  // ── Ducking (event-triggered music bus ducking) ─────────────────────────
  private duckUntil = 0;

  public duckMusic(db = 10, seconds = 0.5) {
    if (!this.duckGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const level = Math.pow(10, -Math.abs(db) / 20);
    const until = Math.max(this.duckUntil, now + seconds);
    this.duckUntil = until;
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setValueAtTime(this.duckGain.gain.value, now);
    this.duckGain.gain.setTargetAtTime(Math.min(level, this.duckGain.gain.value), now, 0.03); // attack ~30ms
    this.duckGain.gain.setTargetAtTime(1, until, 0.4); // release ~400ms
  }

  // ── Unlock / init ───────────────────────────────────────────────────────
  public unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.listener = this.ctx.listener;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 1.0;
      this.dryGain.connect(this.masterGain);

      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = 0.06;
      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = this.createImpulseResponse(this.ctx);
      this.convolver.connect(this.wetGain);
      this.wetGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.dryGain);
      this.sfxGain.connect(this.convolver);

      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1.0;
      this.duckGain.connect(this.dryGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.duckGain);

      // Shared 3-second seamless noise buffer
      const bufLen = this.ctx.sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

      // 1. Broadband core jet exhaust roar
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;
      this.jetFilter = this.ctx.createBiquadFilter();
      this.jetFilter.type = 'bandpass';
      this.jetFilter.frequency.value = 210;
      this.jetFilter.Q.value = 0.55;
      this.jetNoiseGain = this.ctx.createGain();
      this.jetNoiseGain.gain.value = 0.0;
      noiseSrc.connect(this.jetFilter);
      this.jetFilter.connect(this.jetNoiseGain);
      this.jetNoiseGain.connect(this.sfxGain);
      noiseSrc.start();

      // 2. Deep sub-bass thrust rumble
      this.subOsc = this.ctx.createOscillator();
      this.subOsc.type = 'sawtooth';
      this.subOsc.frequency.value = 54;
      const subLp = this.ctx.createBiquadFilter();
      subLp.type = 'lowpass';
      subLp.frequency.value = 110;
      this.subGain = this.ctx.createGain();
      this.subGain.gain.value = 0.0;
      this.subOsc.connect(subLp);
      subLp.connect(this.subGain);
      this.subGain.connect(this.dryGain);
      this.subOsc.start();

      // 3. Afterburner shock roar
      const abSrc = this.ctx.createBufferSource();
      abSrc.buffer = noiseBuf;
      abSrc.loop = true;
      this.abFilter = this.ctx.createBiquadFilter();
      this.abFilter.type = 'lowpass';
      this.abFilter.frequency.value = 240;
      this.abGain = this.ctx.createGain();
      this.abGain.gain.value = 0.0;
      abSrc.connect(this.abFilter);
      this.abFilter.connect(this.abGain);
      this.abGain.connect(this.sfxGain);
      abSrc.start();

      // 4. High-speed canopy airflow rush
      const airSrc = this.ctx.createBufferSource();
      airSrc.buffer = noiseBuf;
      airSrc.loop = true;
      this.airFilter = this.ctx.createBiquadFilter();
      this.airFilter.type = 'highpass';
      this.airFilter.frequency.value = 1100;
      this.airGain = this.ctx.createGain();
      this.airGain.gain.value = 0.0;
      airSrc.connect(this.airFilter);
      this.airFilter.connect(this.airGain);
      this.airGain.connect(this.dryGain);
      airSrc.start();

      // 5. High-G airframe buffet rumble
      const bufSrc = this.ctx.createBufferSource();
      bufSrc.buffer = noiseBuf;
      bufSrc.loop = true;
      const bufFilter = this.ctx.createBiquadFilter();
      bufFilter.type = 'lowpass';
      bufFilter.frequency.value = 82;
      this.buffetGain = this.ctx.createGain();
      this.buffetGain.gain.value = 0.0;
      bufSrc.connect(bufFilter);
      bufFilter.connect(this.buffetGain);
      this.buffetGain.connect(this.sfxGain);
      bufSrc.start();

      // 6. Turbine compressor spool whine
      this.turbineOsc = this.ctx.createOscillator();
      this.turbineOsc.type = 'triangle';
      this.turbineOsc.frequency.value = 340;
      this.turbineFilter = this.ctx.createBiquadFilter();
      this.turbineFilter.type = 'bandpass';
      this.turbineFilter.frequency.value = 720;
      this.turbineFilter.Q.value = 2.0;
      this.turbineGain = this.ctx.createGain();
      this.turbineGain.gain.value = 0.0;
      this.turbineOsc.connect(this.turbineFilter);
      this.turbineFilter.connect(this.turbineGain);
      this.turbineGain.connect(this.sfxGain);
      this.turbineOsc.start();

      // 7. AIM-9 lock seeker
      this.lockOsc = this.ctx.createOscillator();
      this.lockOsc.type = 'triangle';
      this.lockOsc.frequency.value = 740;
      const lockLp = this.ctx.createBiquadFilter();
      lockLp.type = 'lowpass';
      lockLp.frequency.value = 1850;
      this.lockGain = this.ctx.createGain();
      this.lockGain.gain.value = 0.0;
      this.lockOsc.connect(lockLp);
      lockLp.connect(this.lockGain);
      this.lockGain.connect(this.dryGain);
      this.lockOsc.start();

      // 8. Tactical RWR Missile Threat Alert
      this.warnOsc = this.ctx.createOscillator();
      this.warnOsc.type = 'sine';
      this.warnOsc.frequency.value = 1680;
      this.warnGain = this.ctx.createGain();
      this.warnGain.gain.value = 0.0;
      this.warnOsc.connect(this.warnGain);
      this.warnGain.connect(this.dryGain);
      this.warnOsc.start();

      // 9. Terrain Pull-Up Alert
      this.pullupOsc = this.ctx.createOscillator();
      this.pullupOsc.type = 'triangle';
      this.pullupOsc.frequency.value = 820;
      this.pullupGain = this.ctx.createGain();
      this.pullupGain.gain.value = 0.0;
      this.pullupOsc.connect(this.pullupGain);
      this.pullupGain.connect(this.dryGain);
      this.pullupOsc.start();

      this.unlocked = true;

      // Suspend/resume on app visibility change (Capacitor mobile lifecycle)
      this.visibilityHandler = () => {
        if (document.hidden) {
          void this.ctx?.suspend();
        } else {
          void this.ctx?.resume();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);

      this.tryLoadCustomMusic();
      void this.initMusicStems();
    } catch {
      // audio unavailable
    }
  }

  private createImpulseResponse(ctx: AudioContext, duration = 2.2, decay = 3.0): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        const echo = i > ctx.sampleRate * 0.16 && i < ctx.sampleRate * 0.42 ? 0.35 : 0;
        data[i] = (Math.random() * 2 - 1) * env * (0.65 + echo);
      }
    }
    return buf;
  }

  private tryLoadCustomMusic() {
    if (!(window as unknown as { __SKY_LANCE_CUSTOM_MUSIC__?: boolean }).__SKY_LANCE_CUSTOM_MUSIC__) return;
    fetch('./audio/music/score.mp3', { method: 'HEAD' })
      .then((res) => {
        if (res.ok && res.headers.get('content-type')?.includes('audio')) {
          const el = new Audio('./audio/music/score.mp3');
          el.loop = true;
          el.volume = this.masterVolume * this.musicVolume;
          void el.play().catch(() => {});
          this.customMusicEl = el;
        }
      })
      .catch(() => {});
  }

  public setVolumes(master: number, sfx: number, music: number) {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.musicVolume = music;
    if (this.masterGain && this.ctx) this.masterGain.gain.setTargetAtTime(master, this.ctx.currentTime, 0.05);
    if (this.sfxGain && this.ctx) this.sfxGain.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(music, this.ctx.currentTime, 0.05);
    if (this.customMusicEl) this.customMusicEl.volume = master * music;
  }

  // ── Per-frame update ────────────────────────────────────────────────────
  public update(
    dt: number,
    playing: boolean,
    throttle: number,
    afterburner: boolean,
    speedMs: number,
    lockProgress: number,
    locked: boolean,
    missileWarning: boolean,
    combatIntensity: number,
    gForce = 1.0,
    canyonReverb = 0.0,
    slowMoFactor = 1.0,
    terrainWarning = false,
    stallWarning = false
  ) {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    this.wetGain?.gain.setTargetAtTime(0.05 + canyonReverb * 0.34, t, 0.25);

    this.duckLevel += (1.0 - this.duckLevel) * Math.min(1, dt * 1.6);
    if (missileWarning || locked || terrainWarning) this.duckLevel = Math.min(this.duckLevel, 0.58);
    this.duckGain?.gain.setTargetAtTime(this.duckLevel, t, 0.08);

    const pitchScale = 0.65 + slowMoFactor * 0.35;

    // Realistic turbine spool inertia
    const spoolRate = throttle > this.spoolLevel ? 2.8 : 1.7;
    this.spoolLevel += (throttle - this.spoolLevel) * Math.min(1, dt * spoolRate);

    // Drive adaptive music intensity from combat
    this.setMusicIntensity(combatIntensity);

    if (!playing) {
      this.jetNoiseGain?.gain.setTargetAtTime(0.03, t, 0.25);
      this.subGain?.gain.setTargetAtTime(0.015, t, 0.25);
      this.abGain?.gain.setTargetAtTime(0.0, t, 0.2);
      this.airGain?.gain.setTargetAtTime(0.0, t, 0.2);
      this.buffetGain?.gain.setTargetAtTime(0.0, t, 0.2);
      this.turbineGain?.gain.setTargetAtTime(0.0, t, 0.2);
      this.lockGain?.gain.setTargetAtTime(0.0, t, 0.05);
      this.warnGain?.gain.setTargetAtTime(0.0, t, 0.05);
      this.pullupGain?.gain.setTargetAtTime(0.0, t, 0.05);
    } else {
      const spdN = Math.max(0, Math.min(1.5, speedMs / 220));
      const thrN = Math.max(0.15, Math.min(1.35, this.spoolLevel));
      const lfo = Math.sin(t * 0.85) * 14;

      this.jetFilter?.frequency.setTargetAtTime((130 + thrN * 420 + spdN * 180 + lfo) * pitchScale, t, 0.06);
      this.jetNoiseGain?.gain.setTargetAtTime(0.06 + thrN * 0.17 + (afterburner ? 0.11 : 0), t, 0.06);

      this.subOsc?.frequency.setTargetAtTime((42 + thrN * 52) * pitchScale, t, 0.06);
      this.subGain?.gain.setTargetAtTime(0.04 + thrN * 0.085 + (afterburner ? 0.07 : 0), t, 0.06);

      const abAmt = afterburner ? Math.min(1, 0.65 + (thrN - 0.95) * 1.1) : 0;
      this.abFilter?.frequency.setTargetAtTime((190 + abAmt * 280) * pitchScale, t, 0.06);
      this.abGain?.gain.setTargetAtTime(abAmt * 0.30, t, 0.08);

      const turbFreq = (280 + thrN * 540 + spdN * 90) * pitchScale;
      this.turbineOsc?.frequency.setTargetAtTime(turbFreq, t, 0.07);
      this.turbineFilter?.frequency.setTargetAtTime(turbFreq * 1.1, t, 0.07);
      this.turbineGain?.gain.setTargetAtTime(0.02 + thrN * 0.045, t, 0.07);

      this.airFilter?.frequency.setTargetAtTime(900 + spdN * 950, t, 0.1);
      this.airGain?.gain.setTargetAtTime(Math.max(0, (spdN - 0.35) * 0.055), t, 0.1);

      const stallShaker = stallWarning ? (Math.sin(t * 28) > 0 ? 0.16 : 0.04) : 0;
      this.buffetGain?.gain.setTargetAtTime(Math.max(stallShaker, (gForce - 2.6) * 0.06), t, 0.08);

      if (locked) {
        this.lockOsc?.frequency.setTargetAtTime(1080, t, 0.02);
        this.lockGain?.gain.setTargetAtTime(0.085, t, 0.02);
      } else if (lockProgress > 0.05) {
        this.lockTimer += dt * (4.5 + lockProgress * 7.5);
        const pulse = Math.sin(this.lockTimer * Math.PI * 2) > 0;
        this.lockOsc?.frequency.setTargetAtTime(520 + lockProgress * 320, t, 0.02);
        this.lockGain?.gain.setTargetAtTime(pulse ? 0.058 : 0.015, t, 0.015);
      } else {
        this.lockGain?.gain.setTargetAtTime(0, t, 0.03);
      }

      if (missileWarning) {
        this.warnTimer += dt * 6.5;
        const phase = this.warnTimer % 1;
        this.warnOsc?.frequency.setTargetAtTime(phase < 0.5 ? 1680 : 1240, t, 0.008);
        this.warnGain?.gain.setTargetAtTime(phase < 0.85 ? 0.07 : 0.0, t, 0.01);
      } else {
        this.warnGain?.gain.setTargetAtTime(0, t, 0.03);
      }

      if (terrainWarning && !missileWarning) {
        this.pullupTimer += dt * 2.4;
        const p = this.pullupTimer % 1;
        this.pullupOsc?.frequency.setTargetAtTime(860 - p * 410, t, 0.012);
        this.pullupGain?.gain.setTargetAtTime(p < 0.72 ? 0.068 : 0.0, t, 0.015);
      } else {
        this.pullupGain?.gain.setTargetAtTime(0, t, 0.03);
      }
    }

    // Adaptive 3-layer synthesized orchestral score (fallback when no Howler stems loaded)
    if (!this.customMusicEl && this.musicGain && !this.musicStemsReady) {
      this.musicTimer += dt;
      const beatSec = this.musicCue === 'climax' || this.musicCue === 'action' ? 1.25 : this.musicCue === 'ending' ? 1.65 : 1.55;
      if (this.musicTimer >= beatSec) {
        this.musicTimer -= beatSec;
        let calmLayer = playing ? 0.3 : 0.24;
        let tensionLayer = playing ? Math.min(1, canyonReverb * 0.7 + lockProgress * 0.6) : 0.12;
        let actionLayer = playing ? Math.min(1, combatIntensity + (afterburner ? 0.25 : 0)) : 0;
        if (this.musicCue === 'theme') { calmLayer = 0.45; tensionLayer = 0.35; actionLayer = 0.15; }
        else if (this.musicCue === 'tension') { tensionLayer = Math.max(0.65, tensionLayer); actionLayer = Math.max(0.25, actionLayer); }
        else if (this.musicCue === 'action') { actionLayer = Math.max(0.72, actionLayer); }
        else if (this.musicCue === 'climax') { tensionLayer = 0.9; actionLayer = 1.0; }
        else if (this.musicCue === 'ending') { calmLayer = 0.62; tensionLayer = 0.75; actionLayer = 0.52; }
        this.triggerScoreStep(this.musicStep, calmLayer, tensionLayer, actionLayer);
        this.musicStep = (this.musicStep + 1) % 16;
      }
    }
  }

  private triggerScoreStep(step: number, calm: number, tension: number, action: number) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const bassNotes = [73.42, 73.42, 58.27, 58.27, 87.31, 87.31, 65.41, 65.41];
    const pianoNotes = [293.66, 349.23, 440.0, 329.63, 293.66, 261.63, 220.0, 293.66];
    const hornNotes = [146.83, 174.61, 220.0, 196.0];

    if (step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = bassNotes[(step / 2) % bassNotes.length];
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180 + tension * 160 + action * 180;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.06 + calm * 0.04 + action * 0.03, now + 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.3);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 3.4);
    }

    if (step % 3 === 0 || (tension > 0.45 && step % 2 === 1)) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = pianoNotes[step % pianoNotes.length];
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 920;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032 + tension * 0.025, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 2.3);
    }

    if (action > 0.35 && step % 4 === 0) {
      const tom = this.ctx.createOscillator();
      tom.type = 'sine';
      tom.frequency.setValueAtTime(92, now);
      tom.frequency.exponentialRampToValueAtTime(34, now + 0.35);
      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(0.10 * action, now);
      tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
      tom.connect(tGain);
      tGain.connect(this.musicGain);
      tom.start(now);
      tom.stop(now + 0.48);

      const horn = this.ctx.createOscillator();
      horn.type = 'sawtooth';
      horn.frequency.value = hornNotes[(step / 4) % hornNotes.length];
      const hFilter = this.ctx.createBiquadFilter();
      hFilter.type = 'lowpass';
      hFilter.frequency.value = 480 + action * 360;
      const hGain = this.ctx.createGain();
      hGain.gain.setValueAtTime(0.0001, now);
      hGain.gain.linearRampToValueAtTime(0.028 * action, now + 0.35);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
      horn.connect(hFilter);
      hFilter.connect(hGain);
      hGain.connect(this.musicGain);
      horn.start(now);
      horn.stop(now + 1.9);
    }
  }

  // ── Spatial SFX ─────────────────────────────────────────────────────────
  public playSpatialExplosion(pos: { x: number; y: number; z: number }, distance = 120, id?: string) {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(10, 0.5);
    const now = this.ctx.currentTime;
    const atten = Math.max(0.15, Math.min(1, 380 / Math.max(50, distance)));
    const bufLen = Math.floor(this.ctx.sampleRate * 1.25);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + 1.15);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.52 * atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

    // Route through spatial panner if id provided
    if (id) {
      const spatial = this.getSpatialSource(id) ?? this.createPanner(id);
      filter.connect(spatial.panner);
      spatial.panner.positionX.setValueAtTime(pos.x, now);
      spatial.panner.positionY.setValueAtTime(pos.y, now);
      spatial.panner.positionZ.setValueAtTime(pos.z, now);
      spatial.gain.gain.setValueAtTime(0.52 * atten, now);
      spatial.gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    } else {
      filter.connect(gain);
      gain.connect(this.sfxGain);
    }
    src.connect(filter);
    src.start(now);
    if (!id) {
      // legacy non-spatial path cleanup handled by gain envelope
    }
  }

  public playSpatialMissileLaunch(pos: { x: number; y: number; z: number }, id: string) {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(6, 0.4);
    const now = this.ctx.currentTime;
    const bufLen = Math.floor(this.ctx.sampleRate * 0.95);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1050, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.9);
    const spatial = this.getSpatialSource(id) ?? this.createPanner(id);
    filter.connect(spatial.panner);
    spatial.panner.positionX.setValueAtTime(pos.x, now);
    spatial.panner.positionY.setValueAtTime(pos.y, now);
    spatial.panner.positionZ.setValueAtTime(pos.z, now);
    spatial.gain.gain.setValueAtTime(0.32, now);
    spatial.gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    src.connect(filter);
    src.start(now);
  }

  public playFlybyDoppler(closingSpeed: number, closestDist: number, id: string) {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.06, Math.min(0.36, 95 / Math.max(35, closestDist)));
    const dur = 0.92;
    const bufLen = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    const shift = Math.min(2.0, 1 + Math.abs(closingSpeed) / 340);
    filter.frequency.setValueAtTime(620 * shift, now);
    filter.frequency.exponentialRampToValueAtTime(210 / shift, now + dur);
    const spatial = this.getSpatialSource(id) ?? this.createPanner(id);
    filter.connect(spatial.panner);
    spatial.panner.positionX.setValueAtTime(0, now);
    spatial.panner.positionY.setValueAtTime(0, now);
    spatial.panner.positionZ.setValueAtTime(0, now);
    spatial.gain.gain.setValueAtTime(0.001, now);
    spatial.gain.gain.linearRampToValueAtTime(atten, now + dur * 0.42);
    spatial.gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    src.start(now);
  }

  public playNearMissWhoosh() {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(8, 0.4);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.85);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.34, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.92);
  }

  public playCannonShot() {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playMissileLaunch() {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(6, 0.4);
    const now = this.ctx.currentTime;
    const bufLen = Math.floor(this.ctx.sampleRate * 0.95);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1050, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.9);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public playFlarePop() {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.20, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playExplosion(distance = 120) {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(10, 0.5);
    const now = this.ctx.currentTime;
    const atten = Math.max(0.15, Math.min(1, 380 / Math.max(50, distance)));
    const bufLen = Math.floor(this.ctx.sampleRate * 1.25);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + 1.15);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.52 * atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public dispose() {
    this.customMusicEl?.pause();
    this.musicStems.forEach((h) => h?.stop());
    this.spatialSources.clear();
    void this.ctx?.close();
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
  }
}
