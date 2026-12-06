// D75: the chat screen's look, chosen by each person in the account screen (owner request 2026-12-06: "نضع كل الانماط ونختار").
// Four styles of our own, each with a light and a dark set. Text colors are checked for contrast in chat-skin.test.ts.
import type { Colors } from '@/theme';

export type ChatStyle = 'olive' | 'paper' | 'majlis' | 'heritage';
export const CHAT_STYLES: { id: ChatStyle; label: string; hint: string }[] = [
  { id: 'olive', label: 'زيتوني', hint: 'نقش التطريز الخفيف ورسائلك بأخضر فاتح' },
  { id: 'paper', label: 'ورقي', hint: 'بلا نقش، رسائلك بالأخضر الغامق' },
  { id: 'majlis', label: 'مجالس', hint: 'صورة المرسل بجانب رسائله في المجموعات' },
  { id: 'heritage', label: 'تراثي', hint: 'لون الطين وشريط غرز التطريز' },
];
export const isChatStyle = (v: unknown): v is ChatStyle => CHAT_STYLES.some((s) => s.id === v);

export type ChatSkin = {
  bg: string; pattern: string | null; patternOpacity: number;
  /** null: the app's usual header. */
  header: { bg: string; text: string; sub: string; tint: string; lightStatus: boolean } | null;
  stitch: string | null;
  mineBg: string; mineText: string; mineMeta: string; mineRead: string; mineBorder: string | null;
  otherBg: string; otherText: string; otherMeta: string; otherBorder: string | null; shadow: boolean;
  radius: number; /** The corner by the sender on the first message of a run; null keeps it round. */ tail: number | null;
  quoteLine: string; quoteBgMine: string; quoteBgOther: string; quoteNameMine: string; quoteTextMine: string;
  names: string[]; avatars: boolean;
  dayBg: string; dayText: string; dayBorder: string | null; dayDashed: boolean;
  accent: string; onAccent: string;
  playMine: [string, string]; playOther: [string, string];
  waveMine: [string, string]; waveOther: [string, string];
  pillBg: string; pillBorder: string | null; pillRadius: number; pillShadow: boolean; composerBg: string;
  barBg: string; barBorder: string | null;
};

const NAMES_LIGHT = ['#3B5A2B', '#9E4422', '#2E6B8A', '#7A5200', '#6B3F8A', '#1F6E62'];
const NAMES_DARK = ['#A9C78F', '#EE9C77', '#8EC3E0', '#E6C068', '#C9A6E6', '#7FD1C3'];

/** A sender's name color: the same person always gets the same one. */
export function nameColor(skin: ChatSkin, senderId: string) {
  let h = 0; for (let i = 0; i < senderId.length; i++) h = (h * 31 + senderId.charCodeAt(i)) >>> 0;
  return skin.names[h % skin.names.length];
}

export function chatSkin(style: ChatStyle, c: Colors, dark: boolean): ChatSkin {
  const base: ChatSkin = {
    bg: c.bg, pattern: c.primary, patternOpacity: dark ? 0.09 : 0.075, header: null, stitch: null,
    mineBg: c.primaryContainer, mineText: c.onPrimaryContainer, mineMeta: dark ? '#B4C8A3' : '#46593A', mineRead: dark ? c.primary : '#2F5A1F', mineBorder: null,
    otherBg: c.surface, otherText: c.text, otherMeta: c.muted, otherBorder: c.hairline, shadow: false,
    radius: 18, tail: 6,
    quoteLine: c.primary, quoteBgMine: dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)', quoteBgOther: c.bg, quoteNameMine: dark ? c.primary : '#2F5A1F', quoteTextMine: dark ? '#B4C8A3' : '#46593A',
    names: dark ? NAMES_DARK : NAMES_LIGHT, avatars: false,
    dayBg: c.surface, dayText: c.muted, dayBorder: c.hairline, dayDashed: false,
    accent: c.primary, onAccent: c.onPrimary,
    playMine: [c.primary, c.onPrimary], playOther: [c.primaryContainer, c.onPrimaryContainer],
    waveMine: [c.onPrimaryContainer, dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)'], waveOther: [c.text, c.border],
    pillBg: c.surface, pillBorder: c.hairline, pillRadius: 25, pillShadow: false, composerBg: c.bg,
    barBg: c.surface, barBorder: c.hairline,
  };
  if (style === 'paper') {
    return {
      ...base, bg: dark ? '#14160F' : '#F1EDE2', pattern: null,
      mineBg: c.primary, mineText: c.onPrimary, mineMeta: dark ? '#2B4019' : '#DCE8D0', mineRead: dark ? '#16260C' : '#FFFFFF',
      otherBorder: dark ? c.hairline : null, shadow: !dark, radius: 20, tail: null,
      quoteLine: dark ? '#16260C' : '#CFE0BD', quoteBgMine: dark ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)', quoteNameMine: dark ? '#16260C' : '#FFFFFF', quoteTextMine: dark ? '#2B4019' : '#DCE8D0',
      dayBg: dark ? 'rgba(255,255,255,0.07)' : 'rgba(31,33,25,0.07)', dayBorder: null,
      playMine: [c.onPrimary, c.primary], waveMine: [c.onPrimary, dark ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.4)'],
      pillBorder: dark ? c.hairline : null, pillShadow: !dark, composerBg: dark ? '#14160F' : '#F1EDE2', barBorder: dark ? c.hairline : null,
    };
  }
  if (style === 'majlis') {
    return {
      ...base, bg: dark ? '#13170F' : '#EEF2E8', pattern: null, avatars: true,
      header: dark ? { bg: c.primaryContainer, text: c.onPrimaryContainer, sub: '#B4C8A3', tint: c.onPrimaryContainer, lightStatus: true }
        : { bg: c.primary, text: '#FFFFFF', sub: '#DCE8D0', tint: '#FFFFFF', lightStatus: true },
      mineBg: dark ? '#2C3F20' : '#D6E5C6', mineMeta: dark ? '#B4C8A3' : '#3F5434',
      otherBorder: dark ? c.hairline : null, radius: 12, tail: null,
      dayBorder: null, pillRadius: 12, composerBg: c.surface, barBg: dark ? c.surface : c.primaryContainer, barBorder: null,
    };
  }
  if (style === 'heritage') {
    const clay = dark ? '#EE9C77' : '#9E4422';
    return {
      ...base, bg: dark ? '#15110D' : '#FBF6EE', pattern: clay, patternOpacity: dark ? 0.08 : 0.07, stitch: clay,
      mineBg: dark ? '#4A2617' : '#F5E2D5', mineText: dark ? '#F6DCCF' : '#3F1A0B', mineMeta: dark ? '#E0B8A5' : '#7A4A33', mineRead: dark ? '#F6DCCF' : '#9E4422',
      otherBg: dark ? '#1F1A15' : '#FFFFFF', otherBorder: dark ? '#3A2E25' : '#EAD9C9', radius: 16, tail: 4,
      quoteLine: clay, quoteBgMine: dark ? 'rgba(255,255,255,0.06)' : 'rgba(158,68,34,0.07)', quoteBgOther: dark ? '#15110D' : '#FBF6EE', quoteNameMine: dark ? '#F6DCCF' : '#9E4422', quoteTextMine: dark ? '#E0B8A5' : '#7A4A33',
      dayBg: dark ? '#1F1A15' : '#FFFFFF', dayText: dark ? '#E0B8A5' : '#7A3A1D', dayBorder: dark ? '#7A4A33' : '#C9896B', dayDashed: true,
      accent: clay, onAccent: dark ? '#2A1206' : '#FFFFFF',
      playMine: [clay, dark ? '#2A1206' : '#FFFFFF'], playOther: [dark ? '#4A2617' : '#F5E2D5', dark ? '#F6DCCF' : '#3F1A0B'],
      waveMine: [dark ? '#F6DCCF' : '#3F1A0B', dark ? 'rgba(255,255,255,0.22)' : 'rgba(63,26,11,0.2)'],
      pillBg: dark ? '#1F1A15' : '#FFFFFF', pillBorder: dark ? '#3A2E25' : '#EAD9C9', composerBg: dark ? '#15110D' : '#FBF6EE',
      barBg: dark ? '#1F1A15' : '#FFFFFF', barBorder: dark ? '#3A2E25' : '#EAD9C9',
    };
  }
  return base;
}
