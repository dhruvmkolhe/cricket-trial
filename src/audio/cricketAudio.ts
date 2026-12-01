class CricketAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private available = true;

  constructor() {
    if (typeof window === 'undefined') {
      this.available = false;
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      this.available = false;
    }
  }

  public isAvailable(): boolean {
    return this.available;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (!this.available) return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      this.available = false;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 0.45;
    }
    return buffer;
  }

  private ensureReady(): AudioContext | null {
    if (!this.available || this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playBatCrack(intensity = 1, isEdge = false): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Woody willow resonant transient
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isEdge ? 'triangle' : 'sine';
    const baseFreq = isEdge ? 1480 : 320 + intensity * 120;
    osc.frequency.setValueAtTime(baseFreq * (0.94 + Math.random() * 0.12), now);
    osc.frequency.exponentialRampToValueAtTime(isEdge ? 420 : 88, now + 0.065);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime((isEdge ? 0.28 : 0.55) * Math.min(1.2, intensity), now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isEdge ? 0.055 : 0.11));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // Crisp leather snap noise burst
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = isEdge ? 3200 : 1850;
      filter.Q.value = isEdge ? 3.5 : 1.4;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.4 * intensity, now + 0.002);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.06);
    }
  }

  public playBounce(onPitch = true): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(onPitch ? 145 : 95, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.06);

    gain.gain.setValueAtTime(onPitch ? 0.16 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playStumpsHit(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Three staggered timber clacks for stumps + bails
    const freqs = [920, 1280, 1680];
    freqs.forEach((freq, i) => {
      const t = now + i * 0.028;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.45, t + 0.09);

      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playCrowdCheer(level: 'boundary' | 'six' | 'wicket'): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const duration = level === 'six' ? 1.85 : level === 'wicket' ? 1.55 : 1.25;
    const peak = level === 'six' ? 0.34 : level === 'wicket' ? 0.3 : 0.22;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.linearRampToValueAtTime(level === 'six' ? 1350 : 1050, now + 0.35);
    filter.frequency.linearRampToValueAtTime(750, now + duration);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.05);
  }

  public playCelebrationFanfare(kind: 'milestone' | 'victory'): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes =
      kind === 'victory'
        ? [523.25, 659.25, 783.99, 1046.5] // C5-E5-G5-C6 major arpeggio
        : [440, 554.37, 659.25]; // A4-C#5-E5 bright milestone chord

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(kind === 'victory' ? 0.16 : 0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'victory' ? 0.55 : 0.36));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  public playAppealShout(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Rising crowd/fielders appeal roar
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.linearRampToValueAtTime(1120, now + 0.38);
      filter.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.6);
    }
  }

  public playUmpireDecision(decision: 'out' | 'not_out'): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = decision === 'out' ? [587.33, 880] : [392.0, 329.63];

    notes.forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /**
   * Synthesizes a mono PCM waveform buffer representing acoustic activity
   * around the bat-pass window for UltraEdge / Snickometer analysis.
   * Distinctly separates high-frequency bat-willow snick transients from
   * lower-frequency pad/ambient rumble, and supports real OfflineAudioContext rendering.
   */
  public synthesizeUltraEdgeWaveform(options: {
    durationSec: number;
    sampleRate?: number;
    batPassTimeSec: number;
    hasBatEdge: boolean;
    padImpactTimeSec?: number | null;
    edgeIntensity?: number;
  }): { samples: Float32Array; sampleRate: number } {
    const sampleRate = options.sampleRate ?? 8000;
    const totalSamples = Math.max(64, Math.round(options.durationSec * sampleRate));
    const samples = new Float32Array(totalSamples);
    const edgeIntensity = Math.max(0.35, Math.min(1.0, options.edgeIntensity ?? 0.92));

    // Deterministic micro-noise floor (air/stump mic ambience)
    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      let val = (nextRand() * 2 - 1) * 0.045;

      // Subtle aerodynamic ball swoosh as ball nears bat
      const distBat = Math.abs(t - options.batPassTimeSec);
      if (distBat < 0.06) {
        val += Math.sin(t * 240 * Math.PI) * 0.04 * (1 - distBat / 0.06);
      }

      // Crisp sharp high-frequency bat-ball edge transient (narrow 28ms spike window)
      if (options.hasBatEdge) {
        const dtEdge = t - options.batPassTimeSec;
        if (dtEdge >= -0.004 && dtEdge <= 0.032) {
          const env = dtEdge < 0 ? 1 + dtEdge / 0.004 : Math.exp(-dtEdge * 145);
          const crispOsc =
            Math.sin(dtEdge * 2 * Math.PI * 1680) * 0.62 +
            Math.sin(dtEdge * 2 * Math.PI * 3150) * 0.38;
          val += crispOsc * env * edgeIntensity;
        }
      }

      // Broader, lower-amplitude pad thump (clearly softer/wider than crisp edge)
      if (options.padImpactTimeSec != null) {
        const dtPad = t - options.padImpactTimeSec;
        if (dtPad >= 0 && dtPad <= 0.055) {
          const env = Math.exp(-dtPad * 70);
          val += Math.sin(dtPad * 2 * Math.PI * 165) * env * 0.22;
        }
      }

      samples[i] = Math.max(-1, Math.min(1, val));
    }

    return { samples, sampleRate };
  }

  /**
   * Uses the browser's Web Audio OfflineAudioContext + BiquadFilterNode when available
   * to render and extract a real band-passed UltraEdge audio buffer asynchronously.
   */
  public async renderUltraEdgeWithOfflineAudioContext(options: {
    durationSec: number;
    batPassTimeSec: number;
    hasBatEdge: boolean;
    padImpactTimeSec?: number | null;
    edgeIntensity?: number;
  }): Promise<{ samples: Float32Array; sampleRate: number }> {
    const sampleRate = 8000;
    const OfflineCtx =
      typeof window !== 'undefined'
        ? window.OfflineAudioContext ||
          (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
            .webkitOfflineAudioContext
        : undefined;

    if (!OfflineCtx) {
      return this.synthesizeUltraEdgeWaveform({ ...options, sampleRate });
    }

    try {
      const length = Math.max(64, Math.round(options.durationSec * sampleRate));
      const offline = new OfflineCtx(1, length, sampleRate);

      // Ambient stump mic floor
      const noiseBuf = offline.createBuffer(1, length, sampleRate);
      const noiseData = noiseBuf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        noiseData[i] = (Math.random() * 2 - 1) * 0.04;
      }
      const noiseSrc = offline.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.connect(offline.destination);
      noiseSrc.start(0);

      if (options.hasBatEdge) {
        const osc = offline.createOscillator();
        const filter = offline.createBiquadFilter();
        const gain = offline.createGain();
        const t = Math.max(0.01, Math.min(options.durationSec - 0.04, options.batPassTimeSec));
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(2650, t);
        osc.frequency.exponentialRampToValueAtTime(1450, t + 0.032);
        filter.type = 'bandpass';
        filter.frequency.value = 2150;
        filter.Q.value = 0.95;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(Math.min(1.45, (options.edgeIntensity ?? 0.95) * 1.45), t + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(offline.destination);
        osc.start(t);
        osc.stop(t + 0.035);
      }

      if (options.padImpactTimeSec != null) {
        const padOsc = offline.createOscillator();
        const padGain = offline.createGain();
        const tp = Math.max(0.01, Math.min(options.durationSec - 0.06, options.padImpactTimeSec));
        padOsc.type = 'sine';
        padOsc.frequency.setValueAtTime(165, tp);
        padGain.gain.setValueAtTime(0.18, tp);
        padGain.gain.exponentialRampToValueAtTime(0.001, tp + 0.05);
        padOsc.connect(padGain);
        padGain.connect(offline.destination);
        padOsc.start(tp);
        padOsc.stop(tp + 0.055);
      }

      const rendered = await offline.startRendering();
      return {
        samples: new Float32Array(rendered.getChannelData(0)),
        sampleRate: rendered.sampleRate,
      };
    } catch {
      return this.synthesizeUltraEdgeWaveform({ ...options, sampleRate });
    }
  }

  public playUiClick(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.035);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }
}

export const cricketAudio = new CricketAudioEngine();
