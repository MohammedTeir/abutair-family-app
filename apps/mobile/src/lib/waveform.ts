// D62: the voice-message waveform. While recording, the phone reads the loudness (in dB, about -160 to 0) every
// quarter second; on send it is reduced to at most 48 bars, one digit 0-9 each, and sent with the file.
export const WAVE_BARS = 48;
const FLOOR_DB = -50;

/** Loudness samples (dB) to the digit string the server stores, or '' when there are too few samples. */
export function toWaveform(samples: number[], bars = WAVE_BARS): string {
  const s = samples.filter((v) => Number.isFinite(v));
  if (s.length < 8) return '';
  const n = Math.min(bars, s.length); let out = '';
  for (let i = 0; i < n; i++) {
    const part = s.slice(Math.floor((i * s.length) / n), Math.floor(((i + 1) * s.length) / n));
    const peak = Math.max(...part);
    out += String(Math.round(Math.max(0, Math.min(1, (peak - FLOOR_DB) / -FLOOR_DB)) * 9));
  }
  return out;
}

/** Bar heights 0.15-1 for drawing. A message sent without a waveform (older app, or too short) gets even bars. */
export function waveBars(wave: string | null | undefined, fallback = 32): number[] {
  if (!wave || !/^[0-9]+$/.test(wave)) return Array.from({ length: fallback }, () => 0.35);
  return [...wave].map((d) => 0.15 + (Number(d) / 9) * 0.85);
}
