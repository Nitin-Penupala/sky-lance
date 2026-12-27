/**
 * Throttle-responsive fighter jet Web Audio engine (Sky Lance Android & Desktop):
 * - Smooth turbine spool-up / spool-down lag tracking real throttle
 * - Deep sub-bass jet rumble + broadband afterburner shock roar + airflow rush
 * - Authentic redesigned fighter-jet warning cues:
 *   • RWR Missile Threat: rapid tactical dual-tone chirp (1680Hz <-> 1240Hz)
 *   • Terrain Pull-Up: classic descending cockpit "WHOOP-WHOOP"
 *   • Stall Caution: muted stick-shaker pulse
 *   • AIM-9 Lock Seeker: pulsing infrared growl -> solid crisp lock tone
 * - Canyon reverb zone (ConvolverNode) + 3-layer adaptive orchestral score with ducking
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;

  // Responsive multi-band jet engine stack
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

  // Redesigned authentic warning oscillators
  private lockOsc: OscillatorNode | null = null;
  private lockGain: GainNode | null = null;
  private lockTimer = 0;

  private warnOsc: OscillatorNode | null = null;
  private warnGain: GainNode | null = null;
  private warnTimer = 0;

  private pullupOsc: OscillatorNode | null = null;
  private pullupGain: GainNode | null = null;
  private pullupTimer = 0;

  private musicTimer = 0;
  private musicStep = 0;
  private duckLevel = 1.0;
  public musicCue: 'theme' | 'tension' | 'action' | 'climax' | 'ending' = 'theme';
  private customMusicEl: HTMLAudioElement | null = null;
  private unlocked = false;

  public masterVolume = 0.85;
  public sfxVolume = 0.92;
  public musicVolume = 0.48;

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

  public unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();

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

      // 2. Deep sub-bass thrust rumble (gives real chest-thump throttle response!)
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

      // 3. Afterburner shock roar (sweeps dramatically above 100% throttle!)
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

      // 7. Authentic AIM-9 Sidewinder lock seeker (smooth triangle tone)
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

      // 8. Tactical RWR Missile Threat Alert (clean dual-tone chirp 1680Hz <-> 1240Hz)
      this.warnOsc = this.ctx.createOscillator();
      this.warnOsc.type = 'sine';
      this.warnOsc.frequency.value = 1680;
      this.warnGain = this.ctx.createGain();
      this.warnGain.gain.value = 0.0;
      this.warnOsc.connect(this.warnGain);
      this.warnGain.connect(this.dryGain);
      this.warnOsc.start();

      // 9. Low-Altitude Terrain Pull-Up Alert (swept descending "WHOOP-WHOOP")
      this.pullupOsc = this.ctx.createOscillator();
      this.pullupOsc.type = 'triangle';
      this.pullupOsc.frequency.value = 820;
      this.pullupGain = this.ctx.createGain();
      this.pullupGain.gain.value = 0.0;
      this.pullupOsc.connect(this.pullupGain);
      this.pullupGain.connect(this.dryGain);
      this.pullupOsc.start();

      this.unlocked = true;
      this.tryLoadCustomMusic();
    } catch {
      // audio unavailable
    }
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

  public duckMusic(targetGain = 0.42) {
    this.duckLevel = Math.min(this.duckLevel, targetGain);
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

    // Realistic turbine spool inertia (spools up slightly faster than spool down!)
    const spoolRate = throttle > this.spoolLevel ? 2.8 : 1.7;
    this.spoolLevel += (throttle - this.spoolLevel) * Math.min(1, dt * spoolRate);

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

      // Broadband core exhaust sweeps dramatically with throttle
      this.jetFilter?.frequency.setTargetAtTime((130 + thrN * 420 + spdN * 180 + lfo) * pitchScale, t, 0.06);
      this.jetNoiseGain?.gain.setTargetAtTime(0.06 + thrN * 0.17 + (afterburner ? 0.11 : 0), t, 0.06);

      // Sub-bass jet rumble responds immediately to throttle surges
      this.subOsc?.frequency.setTargetAtTime((42 + thrN * 52) * pitchScale, t, 0.06);
      this.subGain?.gain.setTargetAtTime(0.04 + thrN * 0.085 + (afterburner ? 0.07 : 0), t, 0.06);

      // Afterburner roar erupts cleanly above military power (>100%)
      const abAmt = afterburner ? Math.min(1, 0.65 + (thrN - 0.95) * 1.1) : 0;
      this.abFilter?.frequency.setTargetAtTime((190 + abAmt * 280) * pitchScale, t, 0.06);
      this.abGain?.gain.setTargetAtTime(abAmt * 0.30, t, 0.08);

      // Turbine compressor whine tracks exact spool level
      const turbFreq = (280 + thrN * 540 + spdN * 90) * pitchScale;
      this.turbineOsc?.frequency.setTargetAtTime(turbFreq, t, 0.07);
      this.turbineFilter?.frequency.setTargetAtTime(turbFreq * 1.1, t, 0.07);
      this.turbineGain?.gain.setTargetAtTime(0.02 + thrN * 0.045, t, 0.07);

      // High-speed canopy airflow rush
      this.airFilter?.frequency.setTargetAtTime(900 + spdN * 950, t, 0.1);
      this.airGain?.gain.setTargetAtTime(Math.max(0, (spdN - 0.35) * 0.055), t, 0.1);

      // High-G airframe buffet rumble + stall stick-shaker pulse
      const stallShaker = stallWarning ? (Math.sin(t * 28) > 0 ? 0.16 : 0.04) : 0;
      this.buffetGain?.gain.setTargetAtTime(Math.max(stallShaker, (gForce - 2.6) * 0.06), t, 0.08);

      // Authentic AIM-9 lock seeker tone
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

      // Tactical RWR Missile Alert (dual-tone rapid chirp 1680Hz <-> 1240Hz)
      if (missileWarning) {
        this.warnTimer += dt * 6.5;
        const phase = this.warnTimer % 1;
        this.warnOsc?.frequency.setTargetAtTime(phase < 0.5 ? 1680 : 1240, t, 0.008);
        this.warnGain?.gain.setTargetAtTime(phase < 0.85 ? 0.07 : 0.0, t, 0.01);
      } else {
        this.warnGain?.gain.setTargetAtTime(0, t, 0.03);
      }

      // Classic Terrain Pull-Up Alert ("WHOOP-WHOOP" descending sweep)
      if (terrainWarning && !missileWarning) {
        this.pullupTimer += dt * 2.4;
        const p = this.pullupTimer % 1;
        this.pullupOsc?.frequency.setTargetAtTime(860 - p * 410, t, 0.012);
        this.pullupGain?.gain.setTargetAtTime(p < 0.72 ? 0.068 : 0.0, t, 0.015);
      } else {
        this.pullupGain?.gain.setTargetAtTime(0, t, 0.03);
      }
    }

    // Adaptive 3-layer cinematic orchestral score driven by story musicCue
    if (!this.customMusicEl && this.musicGain) {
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

  public playNearMissWhoosh() {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(0.35);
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
    this.duckMusic(0.5);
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
    this.duckMusic(0.35);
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

  public playFlybyDoppler(closingSpeed: number, closestDist: number) {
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
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(atten, now + dur * 0.42);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public dispose() {
    this.customMusicEl?.pause();
    void this.ctx?.close();
  }
}
