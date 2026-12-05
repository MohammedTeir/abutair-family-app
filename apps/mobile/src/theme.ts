// Tokens from DESIGN.md §4. Contrast ratios measured (all text ≥ 4.5:1, UI borders ≥ 3:1).
export const palette = {
  light: { bg: '#FAF7F0', surface: '#FFFFFF', text: '#1F2119', muted: '#5A5A4E', primary: '#3B5A2B', onPrimary: '#FFFFFF', primaryContainer: '#E3ECD8', onPrimaryContainer: '#1E3313', accent: '#9E4422', danger: '#B3261E', warning: '#7A5200', border: '#8C8A7C', hairline: '#DDD9CC', skeleton: '#ECE8DD', overlay: 'rgba(31,33,25,0.45)' },
  dark: { bg: '#11130E', surface: '#1B1E17', text: '#ECEBE3', muted: '#A8A699', primary: '#A9C78F', onPrimary: '#16260C', primaryContainer: '#2C3F20', onPrimaryContainer: '#D6E7C6', accent: '#EE9C77', danger: '#F2B8B5', warning: '#E6C068', border: '#6F6D62', hairline: '#2E3229', skeleton: '#262A21', overlay: 'rgba(0,0,0,0.6)' },
} as const;
export type Colors = { [K in keyof typeof palette.light]: string };

export const font = { regular: 'IBMPlexSansArabic_400Regular', medium: 'IBMPlexSansArabic_500Medium', bold: 'IBMPlexSansArabic_700Bold' } as const;
export const type = {
  display: { fontSize: 28, lineHeight: 42, fontFamily: font.bold },
  title: { fontSize: 22, lineHeight: 33, fontFamily: font.bold },
  heading: { fontSize: 18, lineHeight: 27, fontFamily: font.medium },
  body: { fontSize: 16, lineHeight: 24, fontFamily: font.regular },
  label: { fontSize: 14, lineHeight: 21, fontFamily: font.medium },
  caption: { fontSize: 13, lineHeight: 20, fontFamily: font.regular },
} as const;
export type TypeVariant = keyof typeof type;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { card: 12, input: 10, pill: 999 } as const;
export const MIN_TOUCH = 48;
