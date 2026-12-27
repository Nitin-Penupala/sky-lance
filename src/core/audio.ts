/**
 * Parameter-driven Web Audio engine for Sky Lance (Prompt 2):
 * - Layered continuous jet roar, turbine whine, afterburner shock rumble, and G-load airframe buffet
 * - Dynamic canyon reverb zone (synthesized stereo impulse-response ConvolverNode)
 * - Adaptive 3-layer cinematic music (Calm / Tension / Action) with smooth cross-fades
 * - Automatic ducking under explosions, missile launches, lock alerts, and near-miss slow-mo
 * - Drop optional custom score at public/audio/music/score.mp3 (opt-in flag)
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

  private jetNoiseGain: GainNode | null = null;
  private jetFilter: BiquadFilterNode | null = null;
  private turbineOsc: OscillatorNode | null = null;
  private turbineGain: GainNode | null = null;
  private abGain: GainNode | null = null;
  private buffetGain: GainNode | null = null;

  private lockOsc: OscillatorNode | null = null;
  private lockGain: GainNode | null = null;
  private lockTimer = 0;

  private warningOsc: OscillatorNode | null = null;
  private warningGain: GainNode | null = null;
  private warnTimer = 0;

  private musicTimer = 0;
  private musicStep = 0;
  private duckLevel = 1.0;
  public musicCue: 'theme' | 'tension' | 'action' | 'climax' | 'ending' = 'theme';
  private customMusicEl: HTMLAudioElement | null = null;
  private unlocked = false;

  public masterVolume = 0.75;
  public sfxVolume = 0.85;
  public musicVolume = 0.55;

  private createImpulseResponse(ctx: AudioContext, duration = 2.4, decay = 2.8): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        // Soft desert canyon slap-echo tail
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

      // Dry / wet reverb bus for canyon acoustic zone
      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 1.0;
      this.dryGain.connect(this.masterGain);

      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = 0.08;
      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = this.createImpulseResponse(this.ctx, 2.2, 3.0);
      this.convolver.connect(this.wetGain);
      this.wetGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.dryGain);
      this.sfxGain.connect(this.convolver);

      // Music bus with dedicated ducking stage
      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1.0;
      this.duckGain.connect(this.dryGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.duckGain);

      const bufLen = this.ctx.sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

      // Jet roar layer with LFO-modulated filter so no audible loop ever forms
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;
      this.jetFilter = this.ctx.createBiquadFilter();
      this.jetFilter.type = 'bandpass';
      this.jetFilter.frequency.value = 180;
      this.jetFilter.Q.value = 0.65;
      this.jetNoiseGain = this.ctx.createGain();
      this.jetNoiseGain.gain.value = 0.0;
      noiseSrc.connect(this.jetFilter);
      this.jetFilter.connect(this.jetNoiseGain);
      this.jetNoiseGain.connect(this.sfxGain);
      noiseSrc.start();

      // Afterburner shock rumble
      const abSrc = this.ctx.createBufferSource();
      abSrc.buffer = noiseBuf;
      abSrc.loop = true;
      const abFilter = this.ctx.createBiquadFilter();
      abFilter.type = 'lowpass';
      abFilter.frequency.value = 135;
      this.abGain = this.ctx.createGain();
      this.abGain.gain.value = 0.0;
      abSrc.connect(abFilter);
      abFilter.connect(this.abGain);
      this.abGain.connect(this.sfxGain);
      abSrc.start();

      // High-G airframe buffet rumble
      const bufSrc = this.ctx.createBufferSource();
      bufSrc.buffer = noiseBuf;
      bufSrc.loop = true;
      const bufFilter = this.ctx.createBiquadFilter();
      bufFilter.type = 'lowpass';
      bufFilter.frequency.value = 78;
      this.buffetGain = this.ctx.createGain();
      this.buffetGain.gain.value = 0.0;
      bufSrc.connect(bufFilter);
      bufFilter.connect(this.buffetGain);
      this.buffetGain.connect(this.sfxGain);
      bufSrc.start();

      // Turbine whine
      this.turbineOsc = this.ctx.createOscillator();
      this.turbineOsc.type = 'triangle';
      this.turbineOsc.frequency.value = 260;
      this.turbineGain = this.ctx.createGain();
      this.turbineGain.gain.value = 0.0;
      this.turbineOsc.connect(this.turbineGain);
      this.turbineGain.connect(this.sfxGain);
      this.turbineOsc.start();

      // Lock tone
      this.lockOsc = this.ctx.createOscillator();
      this.lockOsc.type = 'sine';
      this.lockOsc.frequency.value = 880;
      this.lockGain = this.ctx.createGain();
      this.lockGain.gain.value = 0.0;
      this.lockOsc.connect(this.lockGain);
      this.lockGain.connect(this.sfxGain);
      this.lockOsc.start();

      // Incoming missile warning
      this.warningOsc = this.ctx.createOscillator();
      this.warningOsc.type = 'sawtooth';
      this.warningOsc.frequency.value = 1420;
      this.warningGain = this.ctx.createGain();
      this.warningGain.gain.value = 0.0;
      this.warningOsc.connect(this.warningGain);
      this.warningGain.connect(this.sfxGain);
      this.warningOsc.start();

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
    slowMoFactor = 1.0
  ) {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    // Cross-fade canyon reverb zone
    this.wetGain?.gain.setTargetAtTime(0.05 + canyonReverb * 0.34, t, 0.25);

    // Smooth music duck recovery
    this.duckLevel += (1.0 - this.duckLevel) * Math.min(1, dt * 1.6);
    if (missileWarning || locked) this.duckLevel = Math.min(this.duckLevel, 0.65);
    this.duckGain?.gain.setTargetAtTime(this.duckLevel, t, 0.08);

    const pitchScale = 0.65 + slowMoFactor * 0.35;

    if (!playing) {
      this.jetNoiseGain?.gain.setTargetAtTime(0.025, t, 0.25);
      this.abGain?.gain.setTargetAtTime(0.0, t, 0.2);
      this.buffetGain?.gain.setTargetAtTime(0.0, t, 0.2);
      this.turbineGain?.gain.setTargetAtTime(0.0, t, 0.2);
      this.lockGain?.gain.setTargetAtTime(0.0, t, 0.05);
      this.warningGain?.gain.setTargetAtTime(0.0, t, 0.05);
    } else {
      const spdN = Math.min(1.4, speedMs / 240);
      const lfo = Math.sin(t * 0.7) * 18;
      this.jetFilter?.frequency.setTargetAtTime((140 + throttle * 320 + spdN * 180 + lfo) * pitchScale, t, 0.08);
      this.jetNoiseGain?.gain.setTargetAtTime(0.055 + throttle * 0.13 + (afterburner ? 0.09 : 0), t, 0.08);
      this.abGain?.gain.setTargetAtTime(afterburner ? 0.22 : 0.02, t, 0.12);
      this.buffetGain?.gain.setTargetAtTime(Math.max(0, (gForce - 2.6) * 0.055), t, 0.12);
      this.turbineOsc?.frequency.setTargetAtTime((220 + throttle * 260 + spdN * 90) * pitchScale, t, 0.1);
      this.turbineGain?.gain.setTargetAtTime(0.015 + throttle * 0.02, t, 0.08);

      if (locked) {
        this.lockOsc?.frequency.setTargetAtTime(1180, t, 0.02);
        this.lockGain?.gain.setTargetAtTime(0.075, t, 0.02);
      } else if (lockProgress > 0.05) {
        this.lockTimer += dt * (4 + lockProgress * 6);
        const on = Math.sin(this.lockTimer * Math.PI * 2) > 0.2;
        this.lockOsc?.frequency.setTargetAtTime(680 + lockProgress * 220, t, 0.02);
        this.lockGain?.gain.setTargetAtTime(on ? 0.05 : 0, t, 0.015);
      } else {
        this.lockGain?.gain.setTargetAtTime(0, t, 0.03);
      }

      if (missileWarning) {
        this.warnTimer += dt * 7;
        const on = Math.sin(this.warnTimer * Math.PI * 2) > 0;
        this.warningGain?.gain.setTargetAtTime(on ? 0.05 : 0, t, 0.01);
      } else {
        this.warningGain?.gain.setTargetAtTime(0, t, 0.03);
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

    // Layer 1 (Calm): warm low strings pad
    if (step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = bassNotes[(step / 2) % bassNotes.length];
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180 + tension * 160 + action * 180;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.065 + calm * 0.04 + action * 0.03, now + 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.3);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 3.4);
    }

    // Layer 2 (Tension): felt piano motif
    if (step % 3 === 0 || (tension > 0.45 && step % 2 === 1)) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = pianoNotes[step % pianoNotes.length];
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 920;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.035 + tension * 0.025, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 2.3);
    }

    // Layer 3 (Action): swelling brass harmonic + sparse low cinematic tom
    if (action > 0.35 && step % 4 === 0) {
      const tom = this.ctx.createOscillator();
      tom.type = 'sine';
      tom.frequency.setValueAtTime(92, now);
      tom.frequency.exponentialRampToValueAtTime(34, now + 0.35);
      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(0.11 * action, now);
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
      hGain.gain.linearRampToValueAtTime(0.032 * action, now + 0.35);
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
    gain.gain.setValueAtTime(0.32, now);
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
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playMissileLaunch() {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(0.55);
    const now = this.ctx.currentTime;
    const bufLen = Math.floor(this.ctx.sampleRate * 0.9);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.85);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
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
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playExplosion(distance = 120) {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    this.duckMusic(0.38);
    const now = this.ctx.currentTime;
    const atten = Math.max(0.12, Math.min(1, 350 / Math.max(60, distance)));
    const bufLen = Math.floor(this.ctx.sampleRate * 1.1);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(540, now);
    filter.frequency.exponentialRampToValueAtTime(58, now + 1.0);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.45 * atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public playFlybyDoppler(closingSpeed: number, closestDist: number) {
    if (!this.unlocked || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.05, Math.min(0.32, 85 / Math.max(35, closestDist)));
    const dur = 0.9;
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
