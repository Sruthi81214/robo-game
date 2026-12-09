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
}

export const soundEngine = new SoundEngine();
