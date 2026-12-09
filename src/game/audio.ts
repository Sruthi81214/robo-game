// Complete HTML5 Web Audio API procedural sound effects & adaptive industrial music engine
// Uses shared noise buffers, per-event cooldown throttling, voice capping, and separate Music/SFX gain buses.

const AUDIO_STORAGE_KEY = 'facility09_audio_v1';

export interface AudioSettings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
}

export type DamageAudioKind = 'shock' | 'laser' | 'debris' | 'arc' | 'sentry' | 'generic';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function loadSavedAudioSettings(): AudioSettings {
  try {
    if (typeof window === 'undefined') {
      return { musicVolume: 0.45, sfxVolume: 0.75, muted: false };
    }
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { musicVolume: 0.45, sfxVolume: 0.75, muted: false };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      musicVolume: typeof parsed.musicVolume === 'number' ? clamp01(parsed.musicVolume) : 0.45,
      sfxVolume: typeof parsed.sfxVolume === 'number' ? clamp01(parsed.sfxVolume) : 0.75,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { musicVolume: 0.45, sfxVolume: 0.75, muted: false };
  }
}

function persistAudioSettings(settings: AudioSettings): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private sharedNoiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings = loadSavedAudioSettings();
  private unlocked = false;

  // Background music singleton state (guarantees only 1 track plays at any time)
  private musicRunning = false;
  private musicPaused = false;
  private musicInterval: number | null = null;
  private musicSessionId = 0;
  private musicStep = 0;
  private currentLevelTrack = 1;
  private powerLevel = 0; // 0..1 harmonic brightness as generators come online
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;

  // Optimization: voice limiter & cooldown throttling map
  private activeVoices = 0;
  private readonly maxVoices = 18;
  private cooldowns = new Map<string, number>();
  private stepParity = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();

      // Master dynamics compressor prevents clipping when multiple effects trigger
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.12;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.settings.muted ? 0 : 0.85;
      this.masterGain.connect(this.compressor);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.settings.musicVolume * 0.42;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.settings.sfxVolume * 0.72;
      this.sfxGain.connect(this.masterGain);

      this.buildSharedNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended' && this.unlocked) {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  private buildSharedNoiseBuffer(ctx: AudioContext): void {
    const length = ctx.sampleRate * 1.0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.sharedNoiseBuffer = buffer;
  }

  private canPlay(key: string, minIntervalMs: number): boolean {
    if (this.settings.muted || this.settings.sfxVolume <= 0.001) return false;
    if (this.activeVoices >= this.maxVoices) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.cooldowns.get(key) ?? -Infinity;
    if (now - last < minIntervalMs) return false;
    this.cooldowns.set(key, now);
    return true;
  }

  private trackVoice(node: AudioScheduledSourceNode): void {
    this.activeVoices++;
    node.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  // =========================================================================
  // PUBLIC SETTINGS, AUTOPLAY UNLOCK & VOLUME CONTROLS
  // =========================================================================

  public unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (this.musicRunning && !this.musicPaused && !this.droneOsc) {
            this.startAmbientDrone();
          }
        })
        .catch(() => {});
    } else if (this.musicRunning && !this.musicPaused && !this.droneOsc) {
      this.startAmbientDrone();
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public isMuted(): boolean {
    return this.settings.muted;
  }

  public setMuted(muted: boolean): void {
    this.settings.muted = muted;
    persistAudioSettings(this.settings);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.025);
    }
  }

  public setMusicVolume(volume: number): void {
    this.settings.musicVolume = clamp01(volume);
    persistAudioSettings(this.settings);
    if (this.musicGain && this.ctx) {
      const target = this.musicPaused ? 0 : this.settings.musicVolume * 0.42;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    }
  }

  public setSfxVolume(volume: number): void {
    this.settings.sfxVolume = clamp01(volume);
    persistAudioSettings(this.settings);
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume * 0.72, this.ctx.currentTime, 0.025);
    }
  }

  public setPowerLevel(level: number): void {
    this.powerLevel = clamp01(level);
    if (this.droneFilter && this.ctx) {
      this.droneFilter.frequency.setTargetAtTime(115 + this.powerLevel * 140, this.ctx.currentTime, 0.35);
    }
  }

  // =========================================================================
  // ADAPTIVE FACILITY BACKGROUND MUSIC (SINGLE-TRACK GUARANTEED)
  // =========================================================================

  public startMusic(levelId = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Strictly stop any existing music session so two tracks can never overlap
    this.stopMusic();

    this.currentLevelTrack = levelId;
    this.musicRunning = true;
    this.musicPaused = false;
    this.musicStep = 0;
    this.musicSessionId++;
    const session = this.musicSessionId;

    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.settings.musicVolume * 0.42, ctx.currentTime, 0.15);
    }

    this.startAmbientDrone();

    // Level 1: Mysterious D-minor/Dorian abandoned facility pulse
    // Level 2: Deeper, tenser C-minor industrial reactor sequence
    const bassSeq =
      levelId === 2
        ? [65.41, 65.41, 77.78, 65.41, 61.74, 65.41, 73.42, 58.27]
        : [73.42, 73.42, 87.31, 73.42, 65.41, 65.41, 82.41, 69.3];
    const arpSeq =
      levelId === 2
        ? [261.63, 311.13, 392.0, 349.23, 311.13, 293.66]
        : [293.66, 349.23, 440.0, 392.0, 329.63, 293.66];
    const stepMs = levelId === 2 ? 410 : 460;

    this.musicInterval = window.setInterval(() => {
      if (
        session !== this.musicSessionId ||
        !this.musicRunning ||
        this.musicPaused ||
        !this.ctx ||
        !this.musicGain ||
        this.settings.muted ||
        this.settings.musicVolume <= 0.001 ||
        this.ctx.state !== 'running'
      ) {
        return;
      }

      const now = this.ctx.currentTime;
      const bassIdx = this.musicStep % bassSeq.length;

      // 1. Deep metallic sub-pulse
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bassSeq[bassIdx], now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(165 + this.powerLevel * 220, now);

      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.24, now + 0.035);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.41);

      // 2. Haunting abandoned-facility metallic chime every 3rd or 4th beat
      if (this.musicStep % 4 === 0 || (this.powerLevel > 0.45 && this.musicStep % 2 === 0)) {
        const arpOsc = this.ctx.createOscillator();
        const arpEnv = this.ctx.createGain();
        const note = arpSeq[Math.floor(this.musicStep / 2) % arpSeq.length];
        arpOsc.type = 'sine';
        arpOsc.frequency.setValueAtTime(note * (this.powerLevel > 0.7 ? 1.5 : 1), now);

        arpEnv.gain.setValueAtTime(0.001, now);
        arpEnv.gain.linearRampToValueAtTime(0.065 + this.powerLevel * 0.055, now + 0.06);
        arpEnv.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

        arpOsc.connect(arpEnv);
        arpEnv.connect(this.musicGain);
        arpOsc.start(now);
        arpOsc.stop(now + 1.1);
      }

      // 3. Soft industrial percussion tick on off-beats
      if (this.sharedNoiseBuffer && this.musicStep % 2 === 1) {
        const tick = this.ctx.createBufferSource();
        tick.buffer = this.sharedNoiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(levelId === 2 ? 2400 : 1850, now);
        hp.Q.value = 5;

        const tickEnv = this.ctx.createGain();
        tickEnv.gain.setValueAtTime(0.001, now);
        tickEnv.gain.linearRampToValueAtTime(0.032, now + 0.005);
        tickEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

        tick.connect(hp);
        hp.connect(tickEnv);
        tickEnv.connect(this.musicGain);
        tick.start(now);
        tick.stop(now + 0.065);
      }

      this.musicStep++;
    }, stepMs);
  }

  private startAmbientDrone(): void {
    if (!this.ctx || !this.musicGain || this.droneOsc) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.currentLevelTrack === 2 ? 48.99 : 55.0, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(115 + this.powerLevel * 140, now);
    filter.Q.value = 1.8;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.8);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);

    this.droneOsc = osc;
    this.droneFilter = filter;
    this.droneGain = gain;
  }

  private stopAmbientDrone(): void {
    if (this.droneOsc && this.droneGain && this.ctx) {
      const now = this.ctx.currentTime;
      try {
        this.droneGain.gain.cancelScheduledValues(now);
        this.droneGain.gain.setTargetAtTime(0.0001, now, 0.04);
        this.droneOsc.stop(now + 0.14);
      } catch {
        // Ignore already-stopped oscillator
      }
    }
    this.droneOsc = null;
    this.droneFilter = null;
    this.droneGain = null;
  }

  public pauseMusic(): void {
    this.musicPaused = true;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  public resumeMusic(): void {
    this.musicPaused = false;
    if (this.musicGain && this.ctx && this.musicRunning) {
      this.musicGain.gain.setTargetAtTime(this.settings.musicVolume * 0.42, this.ctx.currentTime, 0.12);
    }
  }

  public stopMusic(): void {
    this.musicRunning = false;
    this.musicPaused = false;
    this.musicSessionId++;
    if (this.musicInterval !== null) {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
    this.stopAmbientDrone();
  }

  // =========================================================================
  // SOUND EFFECTS — ALL GAMEPLAY EVENTS
  // =========================================================================

  /** 2. Robot walking & servo movement */
  public playStep(): void {
    if (!this.canPlay('step', 210)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    this.stepParity = !this.stepParity;
    const baseFreq = this.stepParity ? 132 : 114;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.055);

    env.gain.setValueAtTime(0.09, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** 3. Energy battery collection */
  public playCellPickup(tier: 'small' | 'medium' | 'large' = 'medium'): void {
    if (!this.canPlay('cell', 80)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const notes =
      tier === 'large'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : tier === 'medium'
          ? [523.25, 659.25, 783.99, 1046.5]
          : [587.33, 783.99, 1046.5];
    const peakGain = tier === 'large' ? 0.25 : tier === 'medium' ? 0.22 : 0.19;

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = i >= notes.length - 1 ? 'triangle' : 'sine';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(peakGain, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      osc.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** 4a. Partial generator cell insertion */
  public playGeneratorCharge(): void {
    if (!this.canPlay('gen_charge', 140)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.22);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, now);

    env.gain.setValueAtTime(0.01, now);
    env.gain.linearRampToValueAtTime(0.2, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** 4b. Generator full activation & power restoration */
  public playGeneratorRestore(): void {
    if (!this.canPlay('gen_restore', 250)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Turbine spin-up sweep
    const sweep = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const sweepEnv = ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(72, now);
    sweep.frequency.exponentialRampToValueAtTime(460, now + 0.62);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);

    sweepEnv.gain.setValueAtTime(0.008, now);
    sweepEnv.gain.linearRampToValueAtTime(0.24, now + 0.22);
    sweepEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.78);

    sweep.connect(lp);
    lp.connect(sweepEnv);
    sweepEnv.connect(this.sfxGain);
    this.trackVoice(sweep);
    sweep.start(now);
    sweep.stop(now + 0.82);

    // Resonant power-grid online chord
    [293.66, 369.99, 440.0, 587.33].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + 0.34 + i * 0.05;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.18, t + 0.06);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  /** 5a. Circuit switch toggle */
  public playSwitch(): void {
    if (!this.canPlay('switch', 120)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.setValueAtTime(520, now + 0.045);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);

    env.gain.setValueAtTime(0.16, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** 5b. Terminal / repair / salvage interaction */
  public playTerminal(kind: 'info' | 'repair' | 'salvage' = 'info'): void {
    if (!this.canPlay('terminal', 150)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const pattern =
      kind === 'repair'
        ? [440, 554.37, 659.25]
        : kind === 'salvage'
          ? [330, 493.88, 659.25]
          : [480, 640];

    pattern.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + i * 0.065;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.17, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  /** 5c. Security blast door unlocking & sliding open */
  public playDoorOpen(): void {
    if (!this.canPlay('door_open', 260)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Mechanical hydraulic slide rumble
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(88, now);
    osc.frequency.linearRampToValueAtTime(155, now + 0.3);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, now);
    env.gain.setValueAtTime(0.18, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.38);

    // Pneumatic air hiss using cached noise buffer
    if (this.sharedNoiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.sharedNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.Q.value = 1.5;

      const hissEnv = ctx.createGain();
      hissEnv.gain.setValueAtTime(0.09, now);
      hissEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      hiss.connect(bp);
      bp.connect(hissEnv);
      hissEnv.connect(this.sfxGain);
      this.trackVoice(hiss);
      hiss.start(now);
      hiss.stop(now + 0.27);
    }
  }

  /** 5d. Locked door / denied interaction feedback */
  public playLockedDoor(): void {
    if (!this.canPlay('locked_door', 650)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    [175, 130].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + i * 0.085;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);

      env.gain.setValueAtTime(0.15, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      osc.connect(lp);
      lp.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.11);
    });
  }

  public playDenied(): void {
    this.playLockedDoor();
  }

  /** 6a. Laser barrier zap / discharge */
  public playLaserZap(gainScale = 1): void {
    if (!this.canPlay('laser_zap', 240)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.2);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, now);
    bp.Q.value = 2.2;

    env.gain.setValueAtTime(0.26 * clamp01(gainScale), now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(bp);
    bp.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  /** 6b. Electric floor / arc surge shock */
  public playElectricShock(gainScale = 1): void {
    if (!this.canPlay('electric_shock', 240)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const vol = clamp01(gainScale);

    // High-voltage crackle noise burst
    if (this.sharedNoiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.sharedNoiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.24 * vol, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      noise.connect(hp);
      hp.connect(env);
      env.connect(this.sfxGain);
      this.trackVoice(noise);
      noise.start(now);
      noise.stop(now + 0.24);
    }

    // Alternating 60Hz/240Hz electrical buzz
    const buzz = ctx.createOscillator();
    const bEnv = ctx.createGain();
    buzz.type = 'square';
    buzz.frequency.setValueAtTime(240, now);
    buzz.frequency.setValueAtTime(120, now + 0.06);
    buzz.frequency.setValueAtTime(300, now + 0.12);
    bEnv.gain.setValueAtTime(0.16 * vol, now);
    bEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    buzz.connect(bEnv);
    bEnv.connect(this.sfxGain);
    this.trackVoice(buzz);
    buzz.start(now);
    buzz.stop(now + 0.23);
  }

  /** 6c. Explosion / heavy falling debris impact */
  public playExplosion(intensity = 1): void {
    if (!this.canPlay('explosion', 260)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const scale = clamp01(intensity);

    // Deep impact sub-punch
    const sub = ctx.createOscillator();
    const subEnv = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(105, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.34);
    subEnv.gain.setValueAtTime(0.36 * scale, now);
    subEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    sub.connect(subEnv);
    subEnv.connect(this.sfxGain);
    this.trackVoice(sub);
    sub.start(now);
    sub.stop(now + 0.4);

    // Filtered explosion rubble rumble
    if (this.sharedNoiseBuffer) {
      const rumble = ctx.createBufferSource();
      rumble.buffer = this.sharedNoiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(620, now);
      lp.frequency.exponentialRampToValueAtTime(120, now + 0.36);

      const rEnv = ctx.createGain();
      rEnv.gain.setValueAtTime(0.28 * scale, now);
      rEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      rumble.connect(lp);
      lp.connect(rEnv);
      rEnv.connect(this.sfxGain);
      this.trackVoice(rumble);
      rumble.start(now);
      rumble.stop(now + 0.4);
    }
  }

  public playDebrisImpact(distanceScale = 1): void {
    this.playExplosion(Math.max(0.28, distanceScale * 0.85));
  }

  /** 6d. Proximity-scoped hazard warning beep */
  public playHazardWarning(distanceScale = 0.7): void {
    if (!this.canPlay('hazard_warn', 780)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const vol = Math.max(0.15, clamp01(distanceScale)) * 0.13;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.setValueAtTime(880, now + 0.055);
    env.gain.setValueAtTime(vol, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** 7a. Enemy security robot movement whir (proximity-attenuated) */
  public playEnemyMove(distanceScale: number, chasing = false): void {
    if (!this.canPlay('enemy_move', chasing ? 320 : 520)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const vol = clamp01(distanceScale) * (chasing ? 0.12 : 0.075);
    if (vol < 0.01) return;

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(chasing ? 115 : 82, now);
    osc.frequency.linearRampToValueAtTime(chasing ? 96 : 70, now + 0.11);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(280, now);

    env.gain.setValueAtTime(vol, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** 7b. Enemy robot detection alert */
  public playEnemyAlert(): void {
    if (!this.canPlay('enemy_alert', 550)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    [660, 920].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + i * 0.075;
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1900, t);

      env.gain.setValueAtTime(0.16, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      osc.connect(lp);
      lp.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  /** 7c. Enemy robot attack strike */
  public playEnemyAttack(): void {
    if (!this.canPlay('enemy_attack', 260)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.22);

    env.gain.setValueAtTime(0.3, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /** 8a. Player damage routed by real hazard/enemy source */
  public playDamage(kind: DamageAudioKind = 'generic'): void {
    if (kind === 'laser') {
      this.playLaserZap(1);
      return;
    }
    if (kind === 'shock' || kind === 'arc') {
      this.playElectricShock(1);
      return;
    }
    if (kind === 'sentry') {
      this.playEnemyAttack();
      return;
    }
    if (kind === 'debris') {
      this.playExplosion(1);
      return;
    }

    if (!this.canPlay('damage', 220)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.25);

    env.gain.setValueAtTime(0.3, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** 8b. Low-health warning double pulse */
  public playLowHealthWarning(): void {
    if (!this.canPlay('low_hp', 2400)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    [520, 440].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + i * 0.14;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.11, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  /** 9a. Sector / level completion fanfare */
  public playLevelComplete(): void {
    if (!this.canPlay('level_complete', 400)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const melody = [392.0, 493.88, 587.33, 783.99];
    melody.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + i * 0.105;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.24, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  /** 9b. Final full-facility victory fanfare */
  public playVictory(): void {
    if (!this.canPlay('victory', 400)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const melody = [392.0, 493.88, 587.33, 783.99, 987.77];
    melody.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + i * 0.11;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.25, t + 0.025);
      env.gain.exponentialRampToValueAtTime(0.001, t + (i === 4 ? 0.85 : 0.4));
      osc.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + (i === 4 ? 0.9 : 0.44));
    });
  }

  /** 10. Game over & defeat power-down sound */
  public playDefeat(): void {
    if (!this.canPlay('defeat', 400)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const notes = [293.66, 261.63, 220.0, 146.83];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const env = ctx.createGain();
      const t = now + i * 0.15;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(580 - i * 80, t);
      env.gain.setValueAtTime(0.2, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

      osc.connect(lp);
      lp.connect(env);
      env.connect(this.sfxGain!);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /** UI preview ping when user adjusts SFX volume slider */
  public playUiTestPing(): void {
    if (!this.canPlay('ui_ping', 160)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    env.gain.setValueAtTime(0.16, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(env);
    env.connect(this.sfxGain);
    this.trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.12);
  }
}

export const soundEngine = new SoundEngine();
