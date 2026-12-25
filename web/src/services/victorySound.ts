import type { CelebrationStyle } from "./gameProgression";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) sharedCtx = new AudioCtx();
  if (sharedCtx.state === "suspended") sharedCtx.resume().catch(() => {});
  return sharedCtx;
}

/** Plays a short pleasant synthesized Web Audio victory fanfare tailored to each celebration theme. */
export function playCelebrationFanfare(style: CelebrationStyle) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  // Bright Japanese Yo / Pentatonic celebratory arpeggios
  const melodies: Record<CelebrationStyle, { freqs: number[]; type: OscillatorType; step: number }> = {
    hanabi: { freqs: [392.0, 523.25, 659.25, 783.99, 1046.5], type: "triangle", step: 0.085 },
    sakura_storm: { freqs: [440.0, 523.25, 659.25, 880.0, 1046.5], type: "sine", step: 0.095 },
    confetti_burst: { freqs: [523.25, 659.25, 783.99, 1046.5, 1318.5], type: "triangle", step: 0.075 },
    lantern_sky: { freqs: [293.66, 392.0, 440.0, 587.33, 880.0], type: "sine", step: 0.12 },
    golden_stars: { freqs: [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5], type: "triangle", step: 0.07 },
  };

  const { freqs, type, step } = melodies[style];

  freqs.forEach((freq, idx) => {
    const t = now + idx * step;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);

    const peak = idx === freqs.length - 1 ? 0.14 : 0.09;
    const dur = idx === freqs.length - 1 ? 1.15 : 0.45;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  });
}

/** Subtle crisp feedback chime when climbing a combo milestone (×5, ×10). */
export function playComboChime(level: number) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const base = 523.25 * Math.pow(1.12, Math.min(level, 6));
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(base, now);
  osc.frequency.exponentialRampToValueAtTime(base * 1.25, now + 0.14);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.07, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.24);
}
