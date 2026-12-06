import { toWaveform, waveBars, WAVE_BARS } from '@/lib/waveform';

describe('voice waveform (D62)', () => {
  it('maps silence to 0 and loud to 9, and caps the bar count', () => {
    const w = toWaveform([...Array(100).fill(-160), ...Array(100).fill(0)]);
    expect(w).toHaveLength(WAVE_BARS);
    expect(w[0]).toBe('0'); expect(w[w.length - 1]).toBe('9');
    expect(w).toMatch(/^[0-9]+$/);
  });
  it('keeps one bar per sample when there are few, and refuses too few', () => {
    expect(toWaveform(Array(10).fill(-25))).toBe('5555555555');
    expect(toWaveform([-10, -20])).toBe('');
    expect(toWaveform([NaN, NaN, -10, -10, -10, -10, -10, -10, -10, -10])).toHaveLength(8);
  });
  it('draws even bars when no waveform was sent', () => {
    expect(new Set(waveBars(null))).toEqual(new Set([0.35]));
    expect(waveBars('09')).toEqual([0.15, 1]);
  });
});
