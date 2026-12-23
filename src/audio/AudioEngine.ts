/**
 * Procedural Web Audio API Hydrophone Engine.
 * ON by default; auto-resumes on first user gesture if browser suspends autoplay. Zero external audio files.
 */
class HydrophoneAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private thrashFilter: BiquadFilterNode | null = null;
  private thrashGain: GainNode | null = null;
  private bubbleOsc: OscillatorNode | null = null;
  private bubbleGain: GainNode | null = null;
  private currentThrash = 0;
  private running = false;

  public start(): void {
    if (this.running) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // ignore autoplay block until next gesture
        });
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // ignore autoplay block until next gesture
      });
    }
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.001;
    this.masterGain.connect(this.ctx.destination);

    // Filtered pink-ish ocean noise for hydrophone water movement
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    this.ambientFilter = this.ctx.createBiquadFilter();
    this.ambientFilter.type = 'lowpass';
    this.ambientFilter.frequency.value = 420;

    noiseSrc.connect(this.ambientFilter);
    this.ambientFilter.connect(this.masterGain);
    noiseSrc.start();

    // Cursor water-thrash hydrophone swirl path (responds dynamically to cursor whip/thrash)
    this.thrashFilter = this.ctx.createBiquadFilter();
    this.thrashFilter.type = 'bandpass';
    this.thrashFilter.Q.value = 1.8;
    this.thrashFilter.frequency.value = 220;

    this.thrashGain = this.ctx.createGain();
    this.thrashGain.gain.value = 0.00001;

    noiseSrc.connect(this.thrashFilter);
    this.thrashFilter.connect(this.thrashGain);
    this.thrashGain.connect(this.masterGain);

    // Subtle resonant aquatic bubble undertone
    this.bubbleOsc = this.ctx.createOscillator();
    this.bubbleOsc.type = 'triangle';
    this.bubbleOsc.frequency.value = 74;
    this.bubbleGain = this.ctx.createGain();
    this.bubbleGain.gain.value = 0.00001;

    this.bubbleOsc.connect(this.bubbleGain);
    this.bubbleGain.connect(this.masterGain);
    this.bubbleOsc.start();

    // Deep abyssal sub-bass drone
    this.subOsc = this.ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 44;
    this.subGain = this.ctx.createGain();
    this.subGain.gain.value = 0.02;
    this.subOsc.connect(this.subGain);
    this.subGain.connect(this.masterGain);
    this.subOsc.start();

    this.masterGain.gain.exponentialRampToValueAtTime(0.32, this.ctx.currentTime + 0.8);
    this.running = true;
  }

  public stop(): void {
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;
    if (this.masterGain) {
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    }
    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        // ignore close errors
      }
    }, 400);
    this.ctx = null;
    this.masterGain = null;
    this.ambientFilter = null;
    this.subOsc = null;
    this.subGain = null;
    this.thrashFilter = null;
    this.thrashGain = null;
    this.bubbleOsc = null;
    this.bubbleGain = null;
    this.currentThrash = 0;
    this.running = false;
  }

  public updateCursorThrash(thrashNorm: number, dt: number): void {
    if (!this.running || !this.ctx || !this.thrashGain || !this.thrashFilter || !this.bubbleGain || !this.bubbleOsc) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, thrashNorm));
    // Fast attack (dt * 18), natural hydrodynamic decay (dt * 5.5)
    const k = clamped > this.currentThrash ? 18.0 : 5.5;
    this.currentThrash += (clamped - this.currentThrash) * Math.min(1, dt * k);

    const amp = this.currentThrash;
    const targetGain = amp > 0.012 ? amp * 0.28 : 0.00001;
    this.thrashGain.gain.setTargetAtTime(targetGain, now, 0.035);
    this.thrashFilter.frequency.setTargetAtTime(200 + amp * 560, now, 0.045);

    const bubbleTargetGain = amp > 0.04 ? amp * 0.052 : 0.00001;
    this.bubbleGain.gain.setTargetAtTime(bubbleTargetGain, now, 0.05);
    this.bubbleOsc.frequency.setTargetAtTime(68 + amp * 64 + Math.sin(now * 15.0) * 14.0, now, 0.035);
  }

  public updateDepth(depthMeters: number): void {
    if (!this.running || !this.ctx || !this.ambientFilter || !this.subOsc || !this.subGain) return;
    const now = this.ctx.currentTime;
    // Higher frequencies absorb/muffle with depth around ~400Hz hydrophone baseline
    const t = Math.min(1, depthMeters / 10935);
    const cutoff = 440 - t * 240;
    this.ambientFilter.frequency.setTargetAtTime(Math.max(160, cutoff), now, 0.25);

    const ventProximity = Math.max(0, 1 - Math.abs(depthMeters - 2550) / 220);
    this.subOsc.frequency.setTargetAtTime(46 - t * 14 + ventProximity * 12, now, 0.3);
    this.subGain.gain.setTargetAtTime(0.02 + t * 0.09 + ventProximity * 0.14, now, 0.25);
  }


  public playDing(): void {
    if (!this.running || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.85);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.9);
  }

  public playWhoosh(durationSec = 2.2): void {
    if (!this.running || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * durationSec);
    const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + durationSec * 0.42);
    filter.frequency.exponentialRampToValueAtTime(220, now + durationSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + durationSec * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + durationSec + 0.05);
  }
}

export const audioEngine = new HydrophoneAudioEngine();
