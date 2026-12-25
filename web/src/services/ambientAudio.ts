export type AmbientPreset = "off" | "rain" | "wind" | "koto" | "lofi";

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private kotoTimer: number | null = null;
  private preset: AmbientPreset = "off";
  private volume = 0.25;

  setPreset(preset: AmbientPreset, volume?: number) {
    if (volume !== undefined) this.volume = Math.max(0, Math.min(1, volume));
    if (this.preset === preset && preset !== "off") {
      this.setVolume(this.volume);
      return;
    }
    this.stop();
    this.preset = preset;
    if (preset === "off") return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});

    const master = this.ctx.createGain();
    master.gain.setValueAtTime(0.001, this.ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.01, this.volume * 0.35), this.ctx.currentTime + 0.8);
    master.connect(this.ctx.destination);
    this.masterGain = master;

    if (preset === "rain") this.startNoise("rain", 900, 0.7);
    else if (preset === "wind") this.startNoise("wind", 420, 2.2);
    else if (preset === "koto") this.startKotoPad();
    else if (preset === "lofi") this.startLofiChords();
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(Math.max(0.001, this.volume * 0.35), this.ctx.currentTime, 0.15);
    }
  }

  stop() {
    if (this.kotoTimer !== null) {
      window.clearInterval(this.kotoTimer);
      this.kotoTimer = null;
    }
    for (const node of this.activeNodes) {
      try {
        if ("stop" in node && typeof (node as AudioBufferSourceNode).stop === "function") {
          (node as AudioBufferSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
    if (this.masterGain) {
      try { this.masterGain.disconnect(); } catch { /* ignore */ }
      this.masterGain = null;
    }
    this.preset = "off";
  }

  private startNoise(mode: "rain" | "wind", cutoff: number, q: number) {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink/brown noise blend
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.4;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = mode === "rain" ? "lowpass" : "bandpass";
    filter.frequency.value = cutoff;
    filter.Q.value = q;

    if (mode === "wind") {
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.activeNodes.push(lfo, lfoGain);
    }

    src.connect(filter);
    filter.connect(this.masterGain);
    src.start();
    this.activeNodes.push(src, filter);
  }

  private startKotoPad() {
    if (!this.ctx || !this.masterGain) return;
    // Japanese Hirajoshi pentatonic frequencies (D4, E4, F4, A4, Bb4, D5, E5, A5)
    const scale = [293.66, 329.63, 349.23, 440.0, 466.16, 587.33, 659.25, 880.0];
    const pluck = () => {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const freq = scale[Math.floor(Math.random() * scale.length)];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.7);
    };
    pluck();
    this.kotoTimer = window.setInterval(pluck, 2300);
  }

  private startLofiChords() {
    if (!this.ctx || !this.masterGain) return;
    // Warm jazzy Japanese Lo-fi Maj7/Min9 chord progression
    const chords = [
      [261.63, 329.63, 392.0, 493.88],  // Cmaj7
      [220.0, 261.63, 329.63, 392.0],   // Am7
      [174.61, 220.0, 261.63, 329.63],  // Fmaj7
      [196.0, 246.94, 293.66, 349.23],  // G7
    ];
    let step = 0;
    const playChord = () => {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const notes = chords[step++ % chords.length];
      for (const freq of notes) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.06, now + 0.6);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 4.0);
      }
    };
    playChord();
    this.kotoTimer = window.setInterval(playChord, 4000);
  }
}

export const ambientAudio = new AmbientAudioEngine();
