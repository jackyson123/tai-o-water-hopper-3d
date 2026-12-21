/**
 * Web Audio synthesised sound effects for Tai O Water Hopper 3D.
 * Everything is generated at runtime (oscillators + filtered noise), no audio files.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private mutedFlag = false;

  get muted(): boolean {
    return this.mutedFlag;
  }

  /** Must be called from a user gesture (click / key / touch). Safe to call repeatedly. */
  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.mutedFlag ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
      // white-noise buffer shared by splash / surf / bump sounds
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startAmbience();
    }
    if (this.ctx.state === "suspended") {
      try {
        void this.ctx.resume().catch(() => {
          // headless / no audio device — stay silent without throwing
        });
      } catch {
        // ignore
      }
    }
  }

  setMuted(muted: boolean): void {
    this.mutedFlag = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.03);
    }
  }

  private startAmbience(): void {
    if (!this.ctx || !this.master || !this.noiseBuf || this.ambienceGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.05;
    // slow swell so the surf breathes
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.14;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    lfo.start();
    this.ambienceGain = gain;
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
    delay = 0,
    attack = 0.006,
  ): void {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, filterFreq: number, gain: number, delay = 0, filterType: BiquadFilterType = "bandpass", q = 0.8): void {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0, Math.random() * 0.4);
    src.stop(t0 + dur + 0.03);
  }

  /** Wooden plank thud — a touch brighter on a PERFECT hop. */
  hop(perfect = false): void {
    this.tone(perfect ? 240 : 190, 0.09, "triangle", 0.16, 90);
    this.noise(0.06, perfect ? 900 : 620, 0.1, 0, "lowpass", 0.6);
    if (perfect) this.tone(880, 0.12, "sine", 0.07, 1320, 0.03);
  }

  bump(): void {
    this.tone(140, 0.12, "square", 0.1, 70);
    this.noise(0.1, 260, 0.12, 0, "lowpass", 0.6);
  }

  splash(): void {
    this.noise(0.6, 900, 0.32, 0, "lowpass", 0.4);
    this.noise(0.35, 2400, 0.14, 0.03, "bandpass", 0.7);
    this.tone(300, 0.4, "sine", 0.08, 70, 0.02);
  }

  barrelSplash(): void {
    this.noise(0.4, 700, 0.2, 0, "lowpass", 0.5);
    this.tone(160, 0.25, "sine", 0.08, 60, 0.02);
  }

  jar(): void {
    this.tone(880, 0.14, "sine", 0.16);
    this.tone(1320, 0.22, "sine", 0.12, undefined, 0.06);
    this.tone(1760, 0.18, "triangle", 0.06, undefined, 0.1);
  }

  fish(): void {
    this.tone(660, 0.12, "triangle", 0.14);
    this.tone(990, 0.12, "triangle", 0.12, undefined, 0.07);
    this.tone(1320, 0.25, "sine", 0.12, undefined, 0.14);
  }

  combo(level: number): void {
    const base = 520 + level * 90;
    this.tone(base, 0.1, "square", 0.07);
    this.tone(base * 1.25, 0.12, "square", 0.07, undefined, 0.07);
    this.tone(base * 1.5, 0.2, "triangle", 0.09, undefined, 0.14);
  }

  fever(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.28, "triangle", 0.14, undefined, i * 0.07);
      this.tone(n / 2, 0.3, "sine", 0.08, undefined, i * 0.07);
    });
    this.noise(0.5, 5200, 0.06, 0, "highpass", 0.5);
  }

  feverEnd(): void {
    this.tone(660, 0.2, "sine", 0.08, 440);
    this.tone(440, 0.25, "sine", 0.06, 330, 0.1);
  }

  dolphin(): void {
    this.tone(1300, 0.18, "sine", 0.12, 2100);
    this.tone(2100, 0.22, "sine", 0.1, 1500, 0.16);
    this.tone(1500, 0.14, "sine", 0.08, 1900, 0.33);
  }

  gameover(): void {
    const notes = [392, 329.6, 261.6, 196];
    notes.forEach((n, i) => this.tone(n, 0.32, "triangle", 0.14, undefined, i * 0.13));
    this.noise(0.7, 500, 0.12, 0.1, "lowpass", 0.5);
  }

  start(): void {
    this.tone(392, 0.12, "triangle", 0.12);
    this.tone(523.25, 0.14, "triangle", 0.12, undefined, 0.09);
    this.tone(659.25, 0.22, "triangle", 0.14, undefined, 0.18);
  }
}
