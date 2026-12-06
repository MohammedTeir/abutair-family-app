// D75: every chat style, light and dark, keeps text at 4.5:1 and icons at 3:1 (DESIGN §4).
import { palette } from '@/theme';
import { CHAT_STYLES, chatSkin, nameColor } from '@/lib/chat-skin';

const rgb = (s: string, under?: number[]): number[] => {
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(s);
  if (m) { const a = Number(m[4]); const u = under ?? [255, 255, 255]; return [0, 1, 2].map((i) => Number(m[i + 1]) * a + u[i] * (1 - a)); }
  const h = s.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (fg: string, bg: string, under?: string) => { const b = rgb(bg, under ? rgb(under) : undefined); const f = rgb(fg, b); const [x, y] = [lum(f), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('chat styles', () => {
  for (const dark of [false, true]) for (const { id } of CHAT_STYLES) {
    const c = dark ? palette.dark : palette.light; const s = chatSkin(id, c, dark);
    it(`${id} ${dark ? 'dark' : 'light'} reads well`, () => {
      const text: [string, string, string?][] = [[s.mineText, s.mineBg], [s.mineMeta, s.mineBg], [s.otherText, s.otherBg], [s.otherMeta, s.otherBg],
        [s.dayText, s.dayBg, s.bg], [s.quoteNameMine, s.mineBg], [s.quoteTextMine, s.mineBg], [s.onAccent, s.accent], [c.muted, s.pillBg],
        ...s.names.map((n) => [n, s.otherBg] as [string, string])];
      if (s.header) text.push([s.header.text, s.header.bg], [s.header.sub, s.header.bg]);
      const low = text.filter(([f, b, u]) => ratio(f, b, u) < 4.5).map(([f, b, u]) => `${f} on ${b}: ${ratio(f, b, u).toFixed(2)}`);
      expect(low).toEqual([]);
      for (const [f, b] of [[s.mineRead, s.mineBg], s.playMine.slice().reverse(), s.playOther.slice().reverse()] as [string, string][]) expect(ratio(f, b)).toBeGreaterThanOrEqual(3);
    });
  }
  it('gives a person the same name color every time', () => {
    const s = chatSkin('olive', palette.light, false);
    expect(nameColor(s, 'u1')).toBe(nameColor(s, 'u1'));
  });
});
